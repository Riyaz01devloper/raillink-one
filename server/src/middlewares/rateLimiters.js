const rateLimit = require('express-rate-limit');

const isTest = () => process.env.NODE_ENV === 'test';

function createLimiter({ windowMs, max, message, skip }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => isTest() || (typeof skip === 'function' ? skip(req) : false),
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: message,
      });
    },
  });
}

// Note: For multi-instance production deployments, attach a Redis store (rate-limit-redis) via `store`.
const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
});

const registerLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many registration attempts from this device. Please try again later.',
});

const refreshLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many session refresh requests. Please sign in again.',
});

const validatorLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Too many checkpoint scans right now. Please wait a moment.',
});

const validatorPinLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 30,
  skip: (req) => Boolean(req.body?.qrToken),
  message: 'Too many backup PIN verification attempts. Please wait 1 minute.',
});

module.exports = {
  loginLimiter,
  registerLimiter,
  refreshLimiter,
  validatorLimiter,
  validatorPinLimiter,
};
