const crypto = require('crypto');
const mongoose = require('mongoose');
const Partner = require('../models/Partner');
const Itinerary = require('../models/Itinerary');
const ItineraryLeg = require('../models/ItineraryLeg');
const QRToken = require('../models/QRToken');
const SettlementEntry = require('../models/SettlementEntry');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const { canUseTransactions } = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { calculateLegFinancials, summarizeTotals } = require('../services/settlementService');
const { createQRToken } = require('../services/qrService');
const { bookRail, getCorridorMeta } = require('../services/adapters/railAdapter');
const { bookEvCab } = require('../services/adapters/evCabAdapter');
const { bookMetro } = require('../services/adapters/metroAdapter');
const { bookLocker } = require('../services/adapters/lockerAdapter');
const {
  EV_CAB_TIERS,
  getCorridorTrains,
  getMetroLinesForStation,
  computeRailFare,
} = require('../services/transitCatalog');
const {
  isRazorpayConfigured,
  createOrder: createRazorpayOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
} = require('../services/paymentService');

async function generateUniqueBackupPin() {
  for (let i = 0; i < 15; i += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    const exists = await Itinerary.exists({ backupPin: candidate });
    if (!exists) return candidate;
  }
  throw new AppError(503, 'Could not generate a unique backup PIN. Retry shortly.', 'PIN_EXHAUSTED');
}

function buildSlotDate(travelDate, slot = '06:30') {
  const [h, m] = String(slot).split(':').map(Number);
  const dt = new Date(travelDate);
  dt.setHours(Number.isFinite(h) ? h : 6, Number.isFinite(m) ? m : 30, 0, 0);
  return dt;
}

async function getConfig(req, res) {
  return res.status(200).json({
    success: true,
    data: {
      enabled: isRazorpayConfigured(),
      provider: 'razorpay',
      keyId: isRazorpayConfigured() ? process.env.RAZORPAY_KEY_ID : null,
      currency: 'INR',
    },
  });
}

// Idempotent helper: marks pending Itinerary paid, writes SettlementEntries & issues 15m QR
async function finalizePaidOrder({ payment, paymentId, signature = null, actorId = null }) {
  if (payment.status === 'paid' || payment.status === 'partially_refunded' || payment.status === 'refunded') {
    const [itinerary, legs, qrToken] = await Promise.all([
      Itinerary.findById(payment.itineraryId),
      ItineraryLeg.find({ itineraryId: payment.itineraryId }),
      QRToken.findOne({ itineraryId: payment.itineraryId }),
    ]);
    return { itinerary, legs, qrToken, payment, alreadyConfirmed: true };
  }

  const runFinalize = async (session = null) => {
    const opts = session ? { session } : {};
    const itinerary = await Itinerary.findById(payment.itineraryId).session(session || null);
    if (!itinerary) {
      throw new AppError(404, "We couldn't find the requested booking or record.", 'NOT_FOUND');
    }

    const legs = await ItineraryLeg.find({ itineraryId: itinerary._id }).session(session || null);
    const partnerIds = [...new Set(legs.map((l) => l.partnerId.toString()))];
    const partners = await Partner.find({ _id: { $in: partnerIds } }).session(session || null);
    const partnerMap = new Map(partners.map((p) => [p._id.toString(), p]));

    payment.status = 'paid';
    payment.paymentId = paymentId;
    if (signature) payment.signature = signature;
    await payment.save(opts);

    itinerary.status = 'confirmed';
    await itinerary.save(opts);

    const existingSettlements = await SettlementEntry.countDocuments({
      itineraryId: itinerary._id,
    }).session(session || null);

    if (existingSettlements === 0) {
      const settlements = legs.map((leg) => {
        const partner = partnerMap.get(leg.partnerId.toString());
        const fin = calculateLegFinancials(
          leg.type,
          leg.fareAmount,
          partner ? partner.commissionRate : undefined
        );
        return {
          itineraryId: itinerary._id,
          legId: leg._id,
          partnerId: leg.partnerId,
          grossAmount: fin.grossAmount,
          gstAmount: fin.gstAmount,
          platformFee: fin.platformFee,
          netPayout: fin.netPayout,
          status: 'pending',
        };
      });
      await SettlementEntry.insertMany(settlements, opts);
    }

    let qrToken = await QRToken.findOne({ itineraryId: itinerary._id }).session(session || null);
    if (!qrToken) {
      qrToken = await createQRToken({
        itineraryId: itinerary._id,
        legIds: legs.map((l) => l._id),
        session,
      });
    }

    await AuditLog.create(
      [
        {
          actorId: actorId || payment.userId,
          action: 'PAYMENT_CAPTURED',
          targetId: itinerary._id.toString(),
          details: {
            provider: 'razorpay',
            orderId: payment.orderId,
            paymentId,
            amountPaise: payment.amountPaise,
          },
        },
      ],
      opts
    );

    return { itinerary, legs, qrToken, payment, alreadyConfirmed: false };
  };

  if (canUseTransactions()) {
    const session = await mongoose.startSession();
    try {
      let out;
      await session.withTransaction(async () => {
        out = await runFinalize(session);
      });
      return out;
    } finally {
      await session.endSession();
    }
  }
  return runFinalize(null);
}

async function createOrder(req, res, next) {
  let createdItineraryId = null;

  try {
    const origin = req.body.origin.trim().toUpperCase();
    const destination = req.body.destination.trim().toUpperCase();
    const travelDate = new Date(req.body.travelDate);
    const legsInput = req.body.legs;

    if (!isRazorpayConfigured()) {
      throw new AppError(
        503,
        'Online payments are not configured yet. Please use standard checkout or configure Razorpay keys.',
        'PAYMENTS_NOT_CONFIGURED'
      );
    }

    if (!legsInput.some((l) => l.type === 'rail')) {
      throw new AppError(400, 'Every itinerary must include a core high-speed rail leg.', 'MISSING_RAIL_LEG');
    }

    const partnerIds = [...new Set(legsInput.map((l) => l.partnerId))];
    const partners = await Partner.find({ _id: { $in: partnerIds }, status: 'active' });
    const partnerMap = new Map(partners.map((p) => [p._id.toString(), p]));

    for (const reqLeg of legsInput) {
      const partner = partnerMap.get(String(reqLeg.partnerId));
      if (!partner || partner.type !== reqLeg.type) {
        throw new AppError(
          400,
          'One of the selected partners is unavailable right now. Please search again.',
          'PARTNER_UNAVAILABLE'
        );
      }
    }

    // Authoritative server-side pricing (never trust client amounts)
    const corridorTrains = getCorridorTrains(origin, destination);
    const railReq = legsInput.find((l) => l.type === 'rail');
    const selectedTrain =
      (railReq.departureSlot && corridorTrains.find((t) => t.departureSlot === railReq.departureSlot)) ||
      corridorTrains[0];
    const slot = selectedTrain.departureSlot;
    const corridor = getCorridorMeta(origin, destination, slot);
    const selectedSeatClass =
      railReq.seatClassCode && selectedTrain.classes.includes(railReq.seatClassCode)
        ? railReq.seatClassCode
        : selectedTrain.defaultClass;
    const authoritativeRailFare = computeRailFare(selectedTrain, selectedSeatClass);
    const railStart = buildSlotDate(travelDate, slot);
    const railArrival = new Date(railStart.getTime() + corridor.durationMinutes * 60 * 1000);
    const backupPin = await generateUniqueBackupPin();

    const itinerary = await Itinerary.create({
      userId: req.user._id,
      origin,
      destination,
      travelDate,
      baseTotal: 0,
      gstTotal: 0,
      grandTotal: 0,
      backupPin,
      status: 'pending',
    });
    createdItineraryId = itinerary._id;

    const legDocs = [];
    const financialsList = [];

    for (const reqLeg of legsInput) {
      const partner = partnerMap.get(String(reqLeg.partnerId));
      let booked;

      if (reqLeg.type === 'rail') {
        booked = bookRail({
          partner,
          origin,
          destination,
          scheduledTime: railStart,
          fareAmount: authoritativeRailFare,
          metadata: {
            trainNumber: selectedTrain.trainNumber,
            trainName: corridor.trainName,
            category: selectedTrain.category,
            departureSlot: slot,
            seatClassCode: selectedSeatClass,
            platform: selectedTrain.platform,
            punctuality: selectedTrain.punctuality,
            stops: selectedTrain.stops,
            arrivalTime: railArrival.toISOString(),
          },
        });
      } else if (reqLeg.type === 'ev_cab') {
        const direction = reqLeg.direction === 'last_mile' ? 'last_mile' : 'first_mile';
        const station = direction === 'first_mile' ? origin : destination;
        const evTierKey = reqLeg.evTier && EV_CAB_TIERS[reqLeg.evTier] ? reqLeg.evTier : 'ev_sedan';
        const evTierMeta = EV_CAB_TIERS[evTierKey];
        const scheduledTime =
          direction === 'first_mile'
            ? new Date(railStart.getTime() - 40 * 60 * 1000)
            : new Date(railArrival.getTime() + 15 * 60 * 1000);
        booked = bookEvCab({
          partner,
          station,
          direction,
          scheduledTime,
          fareAmount: evTierMeta.baseFare,
          metadata: {
            tier: evTierMeta.tier,
            pickupPoint: reqLeg.pickupPoint || (direction === 'first_mile' ? 'Home / Office Pickup' : `${station} Gate 1 EV Bay`),
          },
        });
      } else if (reqLeg.type === 'metro') {
        const stationLines = getMetroLinesForStation(destination);
        const metroLine =
          (reqLeg.metroLineCode && stationLines.find((m) => m.lineCode === reqLeg.metroLineCode)) ||
          stationLines[0];
        booked = bookMetro({
          partner,
          station: destination,
          scheduledTime: new Date(railArrival.getTime() + 10 * 60 * 1000),
          fareAmount: metroLine.fareAmount,
          metadata: {
            lineCode: metroLine.lineCode,
            lineName: metroLine.lineName,
            network: metroLine.network,
            color: metroLine.color,
            from: metroLine.from,
            to: metroLine.to,
            stops: metroLine.stops,
            travelMinutes: metroLine.travelMinutes,
            headwayMinutes: metroLine.headwayMinutes,
            gateLane: metroLine.gateLane,
          },
        });
      } else if (reqLeg.type === 'locker') {
        const station = partner.stationCodes.includes(destination) ? destination : origin;
        booked = bookLocker({
          partner,
          station,
          scheduledTime: new Date(railArrival.getTime() + 5 * 60 * 1000),
          fareAmount: 100,
        });
      }

      const fin = calculateLegFinancials(booked.type, booked.fareAmount, partner.commissionRate);
      financialsList.push(fin);
      legDocs.push({
        itineraryId: itinerary._id,
        partnerId: partner._id,
        type: booked.type,
        title: booked.title,
        scheduledTime: booked.scheduledTime,
        fareAmount: fin.fareAmount,
        gstAmount: fin.gstAmount,
        status: 'confirmed',
        validatedAt: null,
        metadata: booked.metadata,
      });
    }

    const totals = summarizeTotals(financialsList);
    itinerary.baseTotal = totals.baseTotal;
    itinerary.gstTotal = totals.gstTotal;
    itinerary.grandTotal = totals.grandTotal;
    await itinerary.save();
    await ItineraryLeg.insertMany(legDocs);

    const amountPaise = Math.round(totals.grandTotal * 100);
    const order = await createRazorpayOrder({
      amountPaise,
      receipt: `RLO-${itinerary._id.toString().slice(-10)}`,
      notes: {
        itineraryId: itinerary._id.toString(),
        origin,
        destination,
      },
    });

    await Payment.create({
      userId: req.user._id,
      itineraryId: itinerary._id,
      provider: 'razorpay',
      orderId: order.id,
      amountPaise,
      currency: 'INR',
      status: 'created',
    });

    return res.status(201).json({
      success: true,
      data: {
        itineraryId: itinerary._id.toString(),
        orderId: order.id,
        amountPaise,
        currency: 'INR',
        keyId: process.env.RAZORPAY_KEY_ID,
        totals,
      },
    });
  } catch (err) {
    if (createdItineraryId) {
      await Promise.allSettled([
        Payment.deleteMany({ itineraryId: createdItineraryId }),
        ItineraryLeg.deleteMany({ itineraryId: createdItineraryId }),
        Itinerary.deleteOne({ _id: createdItineraryId }),
      ]);
    }
    return next(err);
  }
}

async function verifyPayment(req, res, next) {
  try {
    const {
      itineraryId,
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = req.body;

    const payment = await Payment.findOne({ orderId, itineraryId });
    if (!payment) {
      throw new AppError(404, "We couldn't find this payment order.", 'NOT_FOUND');
    }

    if (payment.userId.toString() !== req.user._id.toString()) {
      throw new AppError(403, "You don't have permission to access this section.", 'FORBIDDEN');
    }

    const valid = verifyPaymentSignature({ orderId, paymentId, signature });
    if (!valid) {
      payment.status = 'failed';
      await payment.save();
      await AuditLog.create({
        actorId: req.user._id,
        action: 'PAYMENT_VERIFICATION_FAILED',
        targetId: payment.itineraryId.toString(),
        details: { orderId, paymentId },
      });
      throw new AppError(
        400,
        "We couldn't verify your payment signature. If money was deducted, it will be refunded automatically.",
        'PAYMENT_SIGNATURE_INVALID'
      );
    }

    const result = await finalizePaidOrder({
      payment,
      paymentId,
      signature,
      actorId: req.user._id,
    });

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function handleWebhook(req, res, next) {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';

    if (!verifyWebhookSignature({ rawBody, signature })) {
      throw new AppError(400, 'Invalid webhook signature.', 'WEBHOOK_SIGNATURE_INVALID');
    }

    const event = JSON.parse(rawBody);
    const eventType = event.event;

    if (eventType === 'payment.captured') {
      const entity = event.payload?.payment?.entity;
      if (entity?.order_id && entity?.id) {
        const payment = await Payment.findOne({ orderId: entity.order_id });
        if (payment) {
          await finalizePaidOrder({ payment, paymentId: entity.id });
        }
      }
    } else if (eventType === 'refund.processed') {
      const entity = event.payload?.refund?.entity;
      if (entity?.payment_id && entity?.id) {
        await Payment.updateOne(
          { paymentId: entity.payment_id, 'refunds.refundId': entity.id },
          { $set: { 'refunds.$.status': 'processed' } }
        );
      }
    }

    return res.status(200).json({ success: true, data: { received: true } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getConfig,
  createOrder,
  verifyPayment,
  handleWebhook,
  finalizePaidOrder,
};
