const express = require('express');
const { z } = require('zod');
const itineraryController = require('../controllers/itineraryController');
const authMiddleware = require('../middlewares/authMiddleware');
const roleMiddleware = require('../middlewares/roleMiddleware');
const validate = require('../middlewares/validate');

const router = express.Router();

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createItinerarySchema = z.object({
  origin: z.string().trim().min(2).max(10),
  destination: z.string().trim().min(2).max(10),
  travelDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid travelDate is required',
  }),
  legs: z
    .array(
      z.object({
        partnerId: z.string().regex(objectIdRegex, 'Invalid partnerId'),
        type: z.enum(['rail', 'ev_cab', 'metro', 'locker']),
        departureSlot: z.string().optional(),
        seatClassCode: z.enum(['SL', 'CC', 'EC', '3A', '2A', '1A']).optional(),
        direction: z.enum(['first_mile', 'last_mile']).optional(),
        evTier: z.enum(['ev_auto', 'ev_mini', 'ev_sedan', 'ev_xl']).optional(),
        metroLineCode: z.string().trim().max(40).optional(),
        pickupPoint: z.string().trim().max(80).optional(),
      })
    )
    .min(1, 'At least one rail leg is required')
    .max(6),
});

const idParamSchema = z.object({
  id: z.string().regex(objectIdRegex, "We couldn't find the requested booking or record."),
});

const cancelParamSchema = z.object({
  id: z.string().regex(objectIdRegex, "We couldn't find the requested booking or record."),
  legId: z.string().regex(objectIdRegex, "We couldn't find the requested booking or record."),
});

const { AppError } = require('../middlewares/errorHandler');

function ensureValidObjectId(...paramNames) {
  return (req, res, next) => {
    for (const key of paramNames) {
      if (!objectIdRegex.test(String(req.params[key] || ''))) {
        return next(new AppError(404, "We couldn't find the requested booking or record.", 'NOT_FOUND'));
      }
    }
    return next();
  };
}

router.post(
  '/',
  authMiddleware,
  roleMiddleware('traveler'),
  validate(createItinerarySchema),
  itineraryController.createItinerary
);

router.get(
  '/my',
  authMiddleware,
  roleMiddleware('traveler'),
  itineraryController.getMyItineraries
);

router.get(
  '/:id/live',
  authMiddleware,
  roleMiddleware('traveler', 'admin'),
  ensureValidObjectId('id'),
  itineraryController.getLiveTracking
);

router.get(
  '/:id',
  authMiddleware,
  roleMiddleware('traveler', 'admin'),
  ensureValidObjectId('id'),
  itineraryController.getItineraryById
);

router.post(
  '/:id/qr/refresh',
  authMiddleware,
  roleMiddleware('traveler'),
  ensureValidObjectId('id'),
  itineraryController.refreshQR
);

router.patch(
  '/:id/legs/:legId/cancel',
  authMiddleware,
  roleMiddleware('traveler'),
  ensureValidObjectId('id', 'legId'),
  itineraryController.cancelOptionalLeg
);

module.exports = router;
