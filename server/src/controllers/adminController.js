const mongoose = require('mongoose');
const Partner = require('../models/Partner');
const Itinerary = require('../models/Itinerary');
const ItineraryLeg = require('../models/ItineraryLeg');
const SettlementEntry = require('../models/SettlementEntry');
const AuditLog = require('../models/AuditLog');
const { AppError } = require('../middlewares/errorHandler');
const { round2 } = require('../services/settlementService');

async function listPartners(req, res, next) {
  try {
    const partners = await Partner.find().sort({ createdAt: -1 }).lean();
    return res.status(200).json({
      success: true,
      data: { partners },
    });
  } catch (err) {
    return next(err);
  }
}

async function createPartner(req, res, next) {
  try {
    const partner = await Partner.create({
      name: req.body.name,
      type: req.body.type,
      stationCodes: req.body.stationCodes,
      commissionRate: req.body.commissionRate,
      status: 'active',
    });

    await AuditLog.create({
      actorId: req.user._id,
      action: 'PARTNER_CREATED',
      targetId: partner._id.toString(),
      details: { name: partner.name, type: partner.type, commissionRate: partner.commissionRate },
    });

    return res.status(201).json({
      success: true,
      data: { partner },
    });
  } catch (err) {
    return next(err);
  }
}

async function updatePartnerStatus(req, res, next) {
  try {
    const partner = await Partner.findByIdAndUpdate(
      req.params.id,
      { $set: { status: req.body.status } },
      { new: true, runValidators: true }
    );

    if (!partner) {
      throw new AppError(404, 'Partner not found.', 'NOT_FOUND');
    }

    await AuditLog.create({
      actorId: req.user._id,
      action: 'PARTNER_STATUS_UPDATED',
      targetId: partner._id.toString(),
      details: { name: partner.name, type: partner.type, status: partner.status },
    });

    return res.status(200).json({
      success: true,
      data: { partner },
    });
  } catch (err) {
    return next(err);
  }
}

async function getLedger(req, res, next) {
  try {
    const { partnerId, legType, status } = req.query;
    const match = {};

    if (partnerId) {
      if (!mongoose.Types.ObjectId.isValid(partnerId)) {
        throw new AppError(400, 'Invalid partnerId filter.', 'INVALID_ID');
      }
      match.partnerId = partnerId;
    }
    if (status) {
      match.status = status;
    }

    let entries = await SettlementEntry.find(match)
      .sort({ createdAt: -1 })
      .populate('partnerId', 'name type commissionRate status')
      .populate('legId', 'type title status validatedAt')
      .populate('itineraryId', 'origin destination travelDate status backupPin')
      .lean();

    if (legType) {
      entries = entries.filter((e) => e.legId && e.legId.type === legType);
    }

    const summary = entries.reduce(
      (acc, entry) => {
        acc.grossAmount += entry.grossAmount;
        acc.gstAmount += entry.gstAmount;
        acc.platformFee += entry.platformFee;
        acc.netPayout += entry.netPayout;
        return acc;
      },
      { grossAmount: 0, gstAmount: 0, platformFee: 0, netPayout: 0 }
    );

    return res.status(200).json({
      success: true,
      data: {
        entries,
        summary: {
          count: entries.length,
          grossAmount: round2(summary.grossAmount),
          gstAmount: round2(summary.gstAmount),
          platformFee: round2(summary.platformFee),
          netPayout: round2(summary.netPayout),
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getAnalytics(req, res, next) {
  try {
    const [bundleAgg, legStatsAgg, gbvAgg] = await Promise.all([
      Itinerary.aggregate([
        {
          $lookup: {
            from: 'itinerary_legs',
            localField: '_id',
            foreignField: 'itineraryId',
            as: 'legs',
          },
        },
        {
          $project: {
            status: 1,
            hasAddon: {
              $gt: [
                {
                  $size: {
                    $filter: {
                      input: '$legs',
                      as: 'leg',
                      cond: { $ne: ['$$leg.type', 'rail'] },
                    },
                  },
                },
                0,
              ],
            },
          },
        },
        {
          $group: {
            _id: null,
            totalItineraries: { $sum: 1 },
            totalBundledTrips: {
              $sum: { $cond: ['$hasAddon', 1, 0] },
            },
            cancelledItineraries: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['partially_cancelled', 'cancelled']] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]),
      ItineraryLeg.aggregate([
        {
          $group: {
            _id: null,
            validatedScans: {
              $sum: { $cond: [{ $ne: ['$validatedAt', null] }, 1, 0] },
            },
            cancelledLegs: {
              $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] },
            },
          },
        },
      ]),
      SettlementEntry.aggregate([
        { $match: { status: { $ne: 'refunded' } } },
        {
          $group: {
            _id: null,
            grossBookingVolume: { $sum: '$grossAmount' },
          },
        },
      ]),
    ]);

    const b = bundleAgg[0] || { totalItineraries: 0, totalBundledTrips: 0, cancelledItineraries: 0 };
    const l = legStatsAgg[0] || { validatedScans: 0, cancelledLegs: 0 };
    const g = gbvAgg[0] || { grossBookingVolume: 0 };

    const bundleAttachmentRate =
      b.totalItineraries > 0
        ? round2((b.totalBundledTrips / b.totalItineraries) * 100)
        : 0;

    return res.status(200).json({
      success: true,
      data: {
        totalItineraries: b.totalItineraries,
        totalBundledTrips: b.totalBundledTrips,
        bundleAttachmentRate,
        validatedScans: l.validatedScans,
        cancellations: l.cancelledLegs,
        grossBookingVolume: round2(g.grossBookingVolume),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listPartners,
  createPartner,
  updatePartnerStatus,
  getLedger,
  getAnalytics,
};
