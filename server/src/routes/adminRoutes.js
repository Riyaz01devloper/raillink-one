const express = require('express');
const { z } = require('zod');
const adminController = require('../controllers/adminController');
const authMiddleware = require('../middlewares/authMiddleware');
const roleMiddleware = require('../middlewares/roleMiddleware');
const validate = require('../middlewares/validate');

const router = express.Router();

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createPartnerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(['rail', 'ev_cab', 'metro', 'locker']),
  stationCodes: z.array(z.string().trim().min(2).max(10)).min(1),
  commissionRate: z.number().min(0).max(0.5).default(0.05),
});

const statusParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Invalid partner ID'),
});

const statusBodySchema = z.object({
  status: z.enum(['active', 'suspended']),
});

const ledgerQuerySchema = z.object({
  partnerId: z.string().optional(),
  legType: z.enum(['rail', 'ev_cab', 'metro', 'locker']).optional(),
  status: z.enum(['pending', 'settled', 'refunded']).optional(),
});

router.use(authMiddleware, roleMiddleware('admin'));

router.get('/partners', adminController.listPartners);
router.post('/partners', validate(createPartnerSchema), adminController.createPartner);
router.patch(
  '/partners/:id/status',
  validate(statusParamSchema, 'params'),
  validate(statusBodySchema),
  adminController.updatePartnerStatus
);
router.get('/ledger', validate(ledgerQuerySchema, 'query'), adminController.getLedger);
router.get('/analytics', adminController.getAnalytics);

module.exports = router;
