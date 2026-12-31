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

const auditQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

const delayBroadcastSchema = z.object({
  railLegId: z.string().regex(objectIdRegex, 'Invalid rail leg ID'),
  delayMinutes: z.coerce.number().int().min(15, 'Minimum delay is 15 minutes').max(360, 'Maximum delay is 360 minutes'),
  reason: z.string().trim().max(200).optional(),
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
router.get('/audit', validate(auditQuerySchema, 'query'), adminController.getAuditLogs);
router.get('/delays/legs', adminController.listRailLegsForDelays);
router.post('/delays/broadcast', validate(delayBroadcastSchema), adminController.broadcastDelay);

module.exports = router;
