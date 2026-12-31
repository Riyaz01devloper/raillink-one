const crypto = require('crypto');
const mongoose = require('mongoose');
const Partner = require('../models/Partner');
const Itinerary = require('../models/Itinerary');
const ItineraryLeg = require('../models/ItineraryLeg');
const QRToken = require('../models/QRToken');
const SettlementEntry = require('../models/SettlementEntry');
const Payment = require('../models/Payment');
const AuditLog = require('../models/AuditLog');
const { refundPayment } = require('../services/paymentService');
const { canUseTransactions } = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { calculateLegFinancials, summarizeTotals } = require('../services/settlementService');
const { createQRToken, refreshQRToken } = require('../services/qrService');
const { bookRail, getCorridorMeta } = require('../services/adapters/railAdapter');
const { bookEvCab } = require('../services/adapters/evCabAdapter');
const { bookMetro } = require('../services/adapters/metroAdapter');
const { bookLocker } = require('../services/adapters/lockerAdapter');
const {
  EV_CAB_TIERS,
  buildIstDate,
  getCorridorTrains,
  getMetroLinesForStation,
  buildMetroDeepLinks,
  buildEvCabDeepLinks,
  computeRailFare,
  computeMetroLiveSnapshot,
  computeEvCabLiveSnapshot,
  computeTrainLiveLocation,
} = require('../services/transitCatalog');
const { getRailApiConfig, fetchLiveTrainStatus } = require('../services/indianRailApiService');

async function generateUniqueBackupPin() {
  for (let i = 0; i < 15; i += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    const exists = await Itinerary.exists({ backupPin: candidate });
    if (!exists) return candidate;
  }
  throw new AppError(503, 'Could not generate a unique backup PIN. Retry shortly.', 'PIN_EXHAUSTED');
}

function buildAuthoritativeSlotDate(travelDate, slot = '06:30') {
  return buildIstDate(travelDate, slot);
}

async function createItinerary(req, res, next) {
  let createdItineraryId = null;

  try {
    const origin = req.body.origin.trim().toUpperCase();
    const destination = req.body.destination.trim().toUpperCase();
    const travelDate = new Date(req.body.travelDate);
    const legsInput = req.body.legs;

    if (!legsInput.some((l) => l.type === 'rail')) {
      throw new AppError(400, 'Every itinerary must include a core high-speed rail leg.', 'MISSING_RAIL_LEG');
    }

    // Failure simulation is strictly gated to automated QA test mode
    const simulatedFailType =
      process.env.NODE_ENV === 'test' &&
      process.env.ALLOW_FAILURE_SIMULATION === 'true' &&
      req.headers['x-simulate-adapter-failure']
        ? String(req.headers['x-simulate-adapter-failure']).trim().toLowerCase()
        : null;

    // Fetch authoritative partner documents strictly for status: 'active'
    const partnerIds = [...new Set(legsInput.map((l) => l.partnerId))];
    const partners = await Partner.find({ _id: { $in: partnerIds }, status: 'active' });
    const partnerMap = new Map(partners.map((p) => [p._id.toString(), p]));

    for (const reqLeg of legsInput) {
      const partner = partnerMap.get(String(reqLeg.partnerId));
      if (!partner || partner.type !== reqLeg.type) {
        throw new AppError(
          400,
          `Partner ${reqLeg.partnerId} is unavailable or suspended for mode "${reqLeg.type}".`,
          'PARTNER_UNAVAILABLE'
        );
      }
    }

    // Determine authoritative server base fare per leg (NEVER trust client amounts or totals)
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
    const railStart = buildAuthoritativeSlotDate(travelDate, slot);
    const railArrival = new Date(railStart.getTime() + corridor.durationMinutes * 60 * 1000);

    const backupPin = await generateUniqueBackupPin();

    // Persist atomically inside a MongoDB transaction (or compensating rollback on standalone)
    const executeAtomicCheckout = async (session = null) => {
      const opts = session ? { session } : {};

      // Placeholder totals updated immediately after authoritative adapter reservations
      const [itinerary] = await Itinerary.create(
        [
          {
            userId: req.user._id,
            origin,
            destination,
            travelDate,
            baseTotal: 0,
            gstTotal: 0,
            grandTotal: 0,
            backupPin,
            status: 'confirmed',
          },
        ],
        opts
      );

      createdItineraryId = itinerary._id;

      const legDocs = [];
      const settlementPayloads = [];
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
          const evTierKey =
            reqLeg.evTier && EV_CAB_TIERS[reqLeg.evTier] ? reqLeg.evTier : 'ev_sedan';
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
            simulateFailure: simulatedFailType === 'locker',
          });
        }

        if (simulatedFailType === reqLeg.type && reqLeg.type !== 'locker') {
          throw new AppError(
            500,
            "We couldn't complete your booking right now. Nothing was charged—please try again.",
            'ADAPTER_FAILURE'
          );
        }

        const fin = calculateLegFinancials(booked.type, booked.fareAmount, partner.commissionRate);
        financialsList.push(fin);

        const [legDoc] = await ItineraryLeg.create(
          [
            {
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
            },
          ],
          opts
        );
        legDocs.push(legDoc);

        settlementPayloads.push({
          itineraryId: itinerary._id,
          legId: legDoc._id,
          partnerId: partner._id,
          grossAmount: fin.grossAmount,
          gstAmount: fin.gstAmount,
          platformFee: fin.platformFee,
          netPayout: fin.netPayout,
          status: 'pending',
        });
      }

      const totals = summarizeTotals(financialsList);
      itinerary.baseTotal = totals.baseTotal;
      itinerary.gstTotal = totals.gstTotal;
      itinerary.grandTotal = totals.grandTotal;
      await itinerary.save(opts);

      const settlements = await SettlementEntry.insertMany(settlementPayloads, opts);
      const qrToken = await createQRToken({
        itineraryId: itinerary._id,
        legIds: legDocs.map((l) => l._id),
        session,
      });

      await AuditLog.insertMany(
        [
          {
            actorId: req.user._id,
            action: 'ITINERARY_BOOKED',
            targetId: itinerary._id.toString(),
            details: {
              origin,
              destination,
              legCount: legDocs.length,
              grandTotal: totals.grandTotal,
            },
          },
          ...legDocs
            .filter((l) => l.type === 'ev_cab')
            .map((cabLeg) => ({
              actorId: req.user._id,
              action: 'PARTNER_DISPATCH_ALERT',
              targetId: cabLeg._id.toString(),
              details: {
                itineraryId: itinerary._id.toString(),
                partnerId: cabLeg.partnerId.toString(),
                direction: cabLeg.metadata?.direction || 'first_mile',
                station: cabLeg.metadata?.station || origin,
                pickupTime: cabLeg.scheduledTime,
                rideRef: cabLeg.metadata?.rideRef,
                channel: 'webhook_ready',
              },
            })),
        ],
        opts
      );

      return { itinerary, legs: legDocs, settlements, qrToken };
    };

    let result;
    if (canUseTransactions()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          result = await executeAtomicCheckout(session);
        });
      } finally {
        await session.endSession();
      }
    } else {
      try {
        result = await executeAtomicCheckout(null);
      } catch (err) {
        if (createdItineraryId) {
          await Promise.allSettled([
            SettlementEntry.deleteMany({ itineraryId: createdItineraryId }),
            QRToken.deleteMany({ itineraryId: createdItineraryId }),
            ItineraryLeg.deleteMany({ itineraryId: createdItineraryId }),
            Itinerary.deleteOne({ _id: createdItineraryId }),
          ]);
        }
        throw err;
      }
    }

    return res.status(201).json({
      success: true,
      data: result,
    });
  } catch (err) {
    return next(err);
  }
}

async function getMyItineraries(req, res, next) {
  try {
    const itineraries = await Itinerary.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    const ids = itineraries.map((it) => it._id);
    const legs = await ItineraryLeg.find({ itineraryId: { $in: ids } })
      .populate('partnerId', 'name type stationCodes status commissionRate')
      .sort({ scheduledTime: 1 })
      .lean();

    const legMap = new Map();
    for (const leg of legs) {
      const k = leg.itineraryId.toString();
      if (!legMap.has(k)) legMap.set(k, []);
      legMap.get(k).push(leg);
    }

    const data = itineraries.map((it) => ({
      ...it,
      legs: legMap.get(it._id.toString()) || [],
    }));

    return res.status(200).json({
      success: true,
      data: { itineraries: data },
    });
  } catch (err) {
    return next(err);
  }
}

async function getItineraryById(req, res, next) {
  try {
    const itinerary = await Itinerary.findById(req.params.id).lean();
    if (!itinerary) {
      throw new AppError(404, "We couldn't find the requested booking or record.", 'NOT_FOUND');
    }

    const isOwner = itinerary.userId.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError(403, "You don't have permission to access this section.", 'FORBIDDEN');
    }

    const [legs, qrToken] = await Promise.all([
      ItineraryLeg.find({ itineraryId: itinerary._id })
        .populate('partnerId', 'name type stationCodes status commissionRate')
        .sort({ scheduledTime: 1 })
        .lean(),
      QRToken.findOne({ itineraryId: itinerary._id }).lean(),
    ]);

    return res.status(200).json({
      success: true,
      data: {
        itinerary,
        legs,
        qrToken: qrToken
          ? {
              itineraryId: qrToken.itineraryId,
              signedPayload: qrToken.signedPayload,
              expiresAt: qrToken.expiresAt,
              isRevoked: qrToken.isRevoked,
            }
          : null,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function refreshQR(req, res, next) {
  try {
    const itinerary = await Itinerary.findById(req.params.id);
    if (!itinerary) {
      throw new AppError(404, 'Itinerary not found.', 'NOT_FOUND');
    }

    if (itinerary.userId.toString() !== req.user._id.toString()) {
      throw new AppError(403, 'Forbidden. Only the booking owner can refresh this QR pass.', 'FORBIDDEN');
    }

    if (itinerary.status === 'cancelled') {
      throw new AppError(400, 'Cannot refresh QR pass for a cancelled itinerary.', 'ITINERARY_CANCELLED');
    }

    const existingToken = await QRToken.findOne({ itineraryId: itinerary._id });
    if (existingToken && existingToken.isRevoked) {
      throw new AppError(401, 'QR pass has been revoked and cannot be refreshed.', 'TOKEN_REVOKED');
    }

    const activeLegs = await ItineraryLeg.find({
      itineraryId: itinerary._id,
      status: { $ne: 'cancelled' },
    }).select('_id');

    const qrToken = await refreshQRToken({
      itineraryId: itinerary._id,
      legIds: activeLegs.map((l) => l._id),
    });

    await AuditLog.create({
      actorId: req.user._id,
      action: 'QR_REFRESHED',
      targetId: itinerary._id.toString(),
      details: { expiresAt: qrToken.expiresAt },
    });

    return res.status(200).json({
      success: true,
      data: { qrToken },
    });
  } catch (err) {
    return next(err);
  }
}

async function cancelOptionalLeg(req, res, next) {
  try {
    const { id, legId } = req.params;
    const itinerary = await Itinerary.findById(id);
    if (!itinerary) {
      throw new AppError(404, 'Itinerary not found.', 'NOT_FOUND');
    }

    if (itinerary.userId.toString() !== req.user._id.toString()) {
      throw new AppError(403, 'Forbidden. You do not own this itinerary.', 'FORBIDDEN');
    }

    const leg = await ItineraryLeg.findOne({ _id: legId, itineraryId: itinerary._id });
    if (!leg) {
      throw new AppError(404, 'Itinerary leg not found.', 'NOT_FOUND');
    }

    if (!['ev_cab', 'locker'].includes(leg.type)) {
      throw new AppError(
        400,
        'Partial cancellation is permitted only for optional EV cab or locker legs.',
        'LEG_NOT_CANCELLABLE'
      );
    }

    if (leg.status === 'cancelled') {
      throw new AppError(400, 'This leg is already cancelled.', 'ALREADY_CANCELLED');
    }

    if (leg.status === 'validated') {
      throw new AppError(400, 'Cannot cancel a leg that has already been validated.', 'ALREADY_VALIDATED');
    }

    leg.status = 'cancelled';
    await leg.save();

    itinerary.status = 'partially_cancelled';
    await itinerary.save();

    const settlement = await SettlementEntry.findOneAndUpdate(
      { legId: leg._id },
      { $set: { status: 'refunded' } },
      { returnDocument: 'after' }
    );

    // If this itinerary was paid through Razorpay, initiate a partial leg refund
    let refundInfo = null;
    const payment = await Payment.findOne({ itineraryId: itinerary._id });
    if (payment && payment.paymentId && ['paid', 'partially_refunded'].includes(payment.status)) {
      const refundAmountPaise = Math.round((leg.fareAmount + leg.gstAmount) * 100);
      try {
        const rzpRefund = await refundPayment({
          paymentId: payment.paymentId,
          amountPaise: refundAmountPaise,
          notes: { itineraryId: itinerary._id.toString(), legId: leg._id.toString(), legType: leg.type },
        });
        if (rzpRefund && rzpRefund.id) {
          payment.refunds.push({
            legId: leg._id,
            refundId: rzpRefund.id,
            amountPaise: refundAmountPaise,
            status: 'initiated',
          });
          const totalRefunded = payment.refunds.reduce((sum, r) => sum + r.amountPaise, 0);
          payment.status = totalRefunded >= payment.amountPaise ? 'refunded' : 'partially_refunded';
          await payment.save();
          refundInfo = { refundId: rzpRefund.id, amountPaise: refundAmountPaise, status: 'initiated' };
        }
      } catch (refundErr) {
        await AuditLog.create({
          actorId: req.user._id,
          action: 'PAYMENT_REFUND_FAILED',
          targetId: leg._id.toString(),
          details: { paymentId: payment.paymentId, message: refundErr.message },
        });
      }
    }

    await AuditLog.create({
      actorId: req.user._id,
      action: 'LEG_PARTIALLY_CANCELLED',
      targetId: leg._id.toString(),
      details: {
        itineraryId: itinerary._id.toString(),
        legType: leg.type,
        settlementStatus: settlement ? settlement.status : 'refunded',
        ...(refundInfo ? { refundId: refundInfo.refundId } : {}),
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        itinerary,
        cancelledLeg: leg,
        settlement,
        ...(refundInfo ? { refund: refundInfo } : {}),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getLiveTracking(req, res, next) {
  try {
    const itinerary = await Itinerary.findById(req.params.id).lean();
    if (!itinerary) {
      throw new AppError(404, "We couldn't find the requested booking or record.", 'NOT_FOUND');
    }

    const isOwner = itinerary.userId.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== 'admin') {
      throw new AppError(403, "You don't have permission to access this section.", 'FORBIDDEN');
    }

    const legs = await ItineraryLeg.find({ itineraryId: itinerary._id })
      .sort({ scheduledTime: 1 })
      .lean();

    const nowMs = Date.now();
    const cfg = getRailApiConfig();
    let liveMode = 'simulated_realtime';
    let providerLabel = cfg.label;

    const legTelemetry = await Promise.all(
      legs.map(async (leg) => {
        const meta = leg.metadata || {};
        if (leg.type === 'rail') {
          const stops = Array.isArray(meta.stops) && meta.stops.length >= 2
            ? meta.stops
            : [itinerary.origin, itinerary.destination];
          const scheduledMs = new Date(leg.scheduledTime).getTime();
          const arrivalMs = meta.arrivalTime
            ? new Date(meta.arrivalTime).getTime()
            : scheduledMs + 100 * 60 * 1000;
          let delayMinutes = Number(meta.delayMinutes || 0);
          const loc = computeTrainLiveLocation({
            trainNumber: meta.trainNumber || 'HSR',
            trainName: meta.trainName || leg.title,
            stops,
            scheduledTimeMs: scheduledMs,
            arrivalTimeMs: arrivalMs,
            durationMinutes: Math.max(1, Math.round((arrivalMs - scheduledMs) / 60000)),
            distanceKm: meta.distanceKm || 195,
            delayMinutes,
            status: leg.status,
            platform: meta.platform || '1',
            simulateContinuous: false,
            nowMs,
          });

          const livePatch = cfg.configured ? await fetchLiveTrainStatus(meta.trainNumber) : null;
          if (livePatch) {
            liveMode = 'live_api';
            providerLabel = livePatch.providerLabel;
            if (typeof livePatch.lat === 'number') loc.lat = livePatch.lat;
            if (typeof livePatch.lng === 'number') loc.lng = livePatch.lng;
            if (typeof livePatch.heading === 'number') loc.heading = livePatch.heading;
            if (typeof livePatch.speedKmph === 'number') loc.speedKmph = livePatch.speedKmph;
            if (typeof livePatch.distanceCoveredKm === 'number') loc.distanceCoveredKm = livePatch.distanceCoveredKm;
            if (typeof livePatch.distanceKm === 'number') loc.distanceKm = livePatch.distanceKm;
            if (typeof livePatch.progressPercent === 'number') loc.progressPercent = livePatch.progressPercent;
            if (livePatch.currentStation) loc.currentStation = livePatch.currentStation;
            if (livePatch.currentStationName) loc.currentStationName = livePatch.currentStationName;
            if (livePatch.nextStation) loc.nextStation = livePatch.nextStation;
            if (livePatch.nextStationName) loc.nextStationName = livePatch.nextStationName;
            if (livePatch.platform) loc.platform = livePatch.platform;
            if (Array.isArray(livePatch.stopTimeline) && livePatch.stopTimeline.length >= 2) {
              loc.stopTimeline = livePatch.stopTimeline;
            }
            if (livePatch.liveMessage) loc.liveMessage = livePatch.liveMessage;
            loc.delayMinutes = livePatch.delayMinutes;
          }

          return {
            legId: leg._id.toString(),
            type: 'rail',
            status: leg.status,
            ...loc,
          };
        }

      if (leg.type === 'ev_cab') {
        const live = computeEvCabLiveSnapshot(
          meta.station || itinerary.origin,
          meta.tier || 'ev_sedan',
          leg.scheduledTime,
          nowMs
        );
        const cycle = Math.floor(nowMs / 5000) % 12;
        let rideStage = 'DRIVER_ASSIGNED';
        let progressPercent = 25;
        let etaMin = live.etaMinutes;

        if (leg.status === 'cancelled') {
          rideStage = 'CANCELLED';
          progressPercent = 0;
          etaMin = 0;
        } else if (leg.status === 'validated') {
          rideStage = 'ON_TRIP';
          progressPercent = Math.min(92, 40 + cycle * 4);
          etaMin = Math.max(2, 14 - cycle);
        } else if (cycle >= 8) {
          rideStage = 'ARRIVING';
          progressPercent = 85;
          etaMin = 1;
        } else {
          rideStage = 'EN_ROUTE_TO_PICKUP';
          progressPercent = 20 + cycle * 8;
          etaMin = Math.max(1, live.etaMinutes - Math.floor(cycle / 3));
        }

        const evStation = meta.station || itinerary.origin;
        const evDirection = meta.direction || 'first_mile';
        const cabLinks = buildEvCabDeepLinks(evStation, evDirection);
        return {
          legId: leg._id.toString(),
          type: 'ev_cab',
          direction: evDirection,
          status: leg.status,
          rideStage,
          etaMinutes: etaMin,
          progressPercent,
          driverName: meta.driverName || live.driverPreview.name,
          driverRating: meta.driverRating || live.driverPreview.rating,
          vehicleNumber: meta.vehicleNumber || 'DL-01-EV-4821',
          vehicleType: meta.vehicleType || 'EV Sedan',
          batteryPercent: meta.batteryPercent || live.batteryPercent,
          pickupPin: meta.pickupPin || null,
          pickupPoint: meta.pickupPoint || `${evStation} Pickup Bay`,
          bookingModel: meta.bookingModel || cabLinks.bookingModel,
          zoneSummary: meta.zoneSummary || cabLinks.zoneSummary,
          dataSource: 'partner_fleet_demo',
          deepLinks: {
            uberDeepLink: cabLinks.uberDeepLink,
            googleMapsUrl: cabLinks.googleMapsUrl,
          },
        };
      }

      if (leg.type === 'metro') {
        const stationCode = meta.station || itinerary.destination;
        const lines = getMetroLinesForStation(stationCode);
        const line = lines.find((l) => l.lineCode === meta.lineCode) || lines[0];
        const snap = computeMetroLiveSnapshot(line, nowMs);
        const links = buildMetroDeepLinks(stationCode, line);
        return {
          legId: leg._id.toString(),
          type: 'metro',
          status: leg.status,
          lineName: line.lineName,
          network: line.network,
          color: line.color,
          gateLane: meta.gateLane || line.gateLane,
          stops: line.stops,
          passType: meta.passType || links.passType,
          fareSlab: meta.fareSlab || links.fareSlab,
          dataSource: 'static_schedule',
          deepLinks: {
            googleMapsTransitUrl: links.googleMapsTransitUrl,
            officialPortalUrl: links.officialPortalUrl,
            osmStationUrl: links.osmStationUrl,
          },
          ...snap,
        };
      }

      return {
        legId: leg._id.toString(),
        type: 'locker',
        status: leg.status,
        lockerUnit: meta.lockerUnit || null,
        availability: leg.status === 'cancelled' ? 'RELEASED' : leg.status === 'validated' ? 'UNLOCKED' : 'RESERVED',
      };
      })
    );

    return res.status(200).json({
      success: true,
      data: {
        itineraryId: itinerary._id.toString(),
        mode: liveMode,
        providerLabel,
        serverTime: new Date(nowMs).toISOString(),
        refreshIntervalSec: 5,
        legs: legTelemetry,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createItinerary,
  getMyItineraries,
  getItineraryById,
  getLiveTracking,
  refreshQR,
  cancelOptionalLeg,
};
