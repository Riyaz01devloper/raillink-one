const express = require('express');
const { z } = require('zod');
const paymentController = require('../controllers/paymentController');
const authMiddleware = require('../middlewares/authMiddleware');
const roleMiddleware = require('../middlewares/roleMiddleware');
const validate = require('../middlewares/validate');

const router = express.Router();
const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createOrderSchema = z.object({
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
    .min(1)
    .max(6),
});

const verifyPaymentSchema = z.object({
  itineraryId: z.string().regex(objectIdRegex, 'Invalid itineraryId'),
  razorpay_order_id: z.string().trim().min(5),
  razorpay_payment_id: z.string().trim().min(5),
  razorpay_signature: z.string().trim().min(10),
});

router.get('/config', authMiddleware, paymentController.getConfig);
router.post(
  '/create-order',
  authMiddleware,
  roleMiddleware('traveler'),
  validate(createOrderSchema),
  paymentController.createOrder
);
router.post(
  '/verify',
  authMiddleware,
  roleMiddleware('traveler'),
  validate(verifyPaymentSchema),
  paymentController.verifyPayment
);

module.exports = router;
