const express = require('express');
const { z } = require('zod');
const tripController = require('../controllers/tripController');
const authMiddleware = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validate');

const router = express.Router();

const searchSchema = z.object({
  origin: z.string().trim().min(2).max(10),
  destination: z.string().trim().min(2).max(10),
  travelDate: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Valid travelDate is required',
  }),
});

router.get('/stations', authMiddleware, tripController.getAvailableStations);
router.get('/trains/live', tripController.getLiveTrains);
router.post('/search', authMiddleware, validate(searchSchema), tripController.searchTrips);

module.exports = router;
