const express = require('express');
const { z } = require('zod');
const validatorController = require('../controllers/validatorController');
const authMiddleware = require('../middlewares/authMiddleware');
const roleMiddleware = require('../middlewares/roleMiddleware');
const validate = require('../middlewares/validate');
const {
  validatorLimiter,
  validatorPinLimiter,
} = require('../middlewares/rateLimiters');

const router = express.Router();

const verifySchema = z
  .object({
    checkpointType: z.enum(['rail', 'ev_cab', 'metro', 'locker']),
    qrToken: z.string().trim().min(10).nullable().optional(),
    backupPin: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'backupPin must be 6 digits')
      .nullable()
      .optional(),
  })
  .refine((d) => Boolean(d.qrToken || d.backupPin), {
    message: 'Provide either qrToken or backupPin',
  });

router.post(
  '/verify',
  authMiddleware,
  roleMiddleware('admin', 'partner'),
  validatorLimiter,
  validatorPinLimiter,
  validate(verifySchema),
  validatorController.verifyCheckpoint
);

module.exports = router;
