const Itinerary = require('../models/Itinerary');
const ItineraryLeg = require('../models/ItineraryLeg');
const QRToken = require('../models/QRToken');
const AuditLog = require('../models/AuditLog');
const { verifyQRPayload } = require('../services/qrService');
const { AppError } = require('../middlewares/errorHandler');

const ACTION_BY_TYPE = {
  rail: 'BOARD_TRAIN',
  ev_cab: 'START_EV_CAB',
  metro: 'ALLOW_METRO_ENTRY',
  locker: 'UNLOCK_LOCKER',
};

async function verifyCheckpoint(req, res, next) {
  try {
    const { qrToken, backupPin, checkpointType } = req.body;
    const method = qrToken ? 'qr' : 'pin';
    let itinerary = null;

    if (qrToken) {
      let decoded;
      try {
        decoded = verifyQRPayload(qrToken);
      } catch (err) {
        await AuditLog.create({
          actorId: req.user._id,
          action: 'VALIDATION_FAILED',
          targetId: 'unknown',
          details: { checkpointType, method, reason: err.name },
        });
        throw new AppError(
          401,
          err.name === 'TokenExpiredError'
            ? "This QR code has expired. Tap 'Refresh QR' to get a new one."
            : "This QR code couldn't be verified. Tap 'Refresh QR' to get a new one.",
          err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
        );
      }

      const tokenDoc = await QRToken.findOne({ itineraryId: decoded.itineraryId }).lean();
      if (!tokenDoc || tokenDoc.isRevoked) {
        await AuditLog.create({
          actorId: req.user._id,
          action: 'VALIDATION_FAILED',
          targetId: String(decoded.itineraryId),
          details: { checkpointType, method, reason: 'TOKEN_REVOKED' },
        });
        throw new AppError(401, "This QR code is no longer active. Tap 'Refresh QR' to get a new one.", 'TOKEN_REVOKED');
      }

      if (tokenDoc.expiresAt < new Date()) {
        await AuditLog.create({
          actorId: req.user._id,
          action: 'VALIDATION_FAILED',
          targetId: String(decoded.itineraryId),
          details: { checkpointType, method, reason: 'TOKEN_EXPIRED' },
        });
        throw new AppError(401, "This QR code has expired. Tap 'Refresh QR' to get a new one.", 'TOKEN_EXPIRED');
      }

      itinerary = await Itinerary.findById(decoded.itineraryId).lean();
    } else {
      itinerary = await Itinerary.findOne({ backupPin }).lean();
    }

    if (!itinerary) {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_FAILED',
        targetId: backupPin || 'unknown',
        details: { checkpointType, method, reason: 'ITINERARY_NOT_FOUND' },
      });
      throw new AppError(401, "We couldn't find an active pass matching this code or PIN.", 'INVALID_CREDENTIAL');
    }

    if (itinerary.status === 'cancelled') {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_FAILED',
        targetId: itinerary._id.toString(),
        details: { checkpointType, method, reason: 'ITINERARY_CANCELLED' },
      });
      throw new AppError(400, 'Itinerary has been cancelled.', 'ITINERARY_CANCELLED');
    }

    const matchingLegs = await ItineraryLeg.find({
      itineraryId: itinerary._id,
      type: checkpointType,
    }).sort({ scheduledTime: 1 });

    if (matchingLegs.length === 0) {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_FAILED',
        targetId: itinerary._id.toString(),
        details: { checkpointType, method, reason: 'LEG_NOT_FOUND' },
      });
      throw new AppError(400, `Pass does not include a "${checkpointType}" leg.`, 'LEG_NOT_FOUND');
    }

    // Prefer an unvalidated active leg, else inspect already-validated/cancelled leg
    const availableLeg = matchingLegs.find(
      (l) => l.status !== 'cancelled' && l.validatedAt === null
    );
    const alreadyValidatedLeg = matchingLegs.find(
      (l) => l.status !== 'cancelled' && l.validatedAt !== null
    );
    const cancelledOnlyLeg = matchingLegs.every((l) => l.status === 'cancelled');

    if (cancelledOnlyLeg) {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_FAILED',
        targetId: matchingLegs[0]._id.toString(),
        details: { checkpointType, method, reason: 'LEG_CANCELLED' },
      });
      throw new AppError(400, 'This add-on was cancelled and can no longer be used.', 'LEG_CANCELLED');
    }

    if (!availableLeg && alreadyValidatedLeg) {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_DUPLICATE',
        targetId: alreadyValidatedLeg._id.toString(),
        details: {
          itineraryId: itinerary._id.toString(),
          checkpointType,
          method,
          previousValidatedAt: alreadyValidatedLeg.validatedAt,
        },
      });
      throw new AppError(
        409,
        'This leg has already been scanned and validated.',
        'ALREADY_VALIDATED'
      );
    }

    const now = new Date();

    // Strict partnerId scoping: operator accounts assigned to a specific partner
    // can validate ONLY legs belonging to that partner.
    if (
      req.user.role === 'partner' &&
      req.user.partnerId &&
      availableLeg.partnerId.toString() !== req.user.partnerId.toString()
    ) {
      await AuditLog.create({
        actorId: req.user._id,
        action: 'VALIDATION_SCOPE_DENIED',
        targetId: availableLeg._id.toString(),
        details: {
          itineraryId: itinerary._id.toString(),
          checkpointType,
          userPartnerId: req.user.partnerId.toString(),
          legPartnerId: availableLeg.partnerId.toString(),
        },
      });
      throw new AppError(
        403,
        "You don't have permission to validate legs for this partner.",
        'PARTNER_SCOPE_FORBIDDEN'
      );
    }

    availableLeg.status = 'validated';
    availableLeg.validatedAt = now;
    await availableLeg.save();

    await AuditLog.create({
      actorId: req.user._id,
      action: 'VALIDATION_SUCCESS',
      targetId: availableLeg._id.toString(),
      details: {
        itineraryId: itinerary._id.toString(),
        checkpointType,
        method,
        actionCode: ACTION_BY_TYPE[checkpointType],
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        valid: true,
        itineraryId: itinerary._id.toString(),
        legId: availableLeg._id.toString(),
        action: ACTION_BY_TYPE[checkpointType],
        metadata: availableLeg.metadata,
        validatedAt: now.toISOString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { verifyCheckpoint };
