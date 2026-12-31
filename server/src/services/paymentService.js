const crypto = require('crypto');
const Razorpay = require('razorpay');
const { AppError } = require('../middlewares/errorHandler');

function isRazorpayConfigured() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function getRazorpayClient() {
  if (!isRazorpayConfigured()) {
    throw new AppError(
      503,
      'Online payments are temporarily unavailable. Please try again later.',
      'PAYMENTS_NOT_CONFIGURED'
    );
  }
  return new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
  });
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function createOrder({ amountPaise, receipt, notes = {} }) {
  const client = getRazorpayClient();
  return client.orders.create({
    amount: Math.round(amountPaise),
    currency: 'INR',
    receipt,
    notes,
  });
}

function verifyPaymentSignature({ orderId, paymentId, signature }) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

function verifyWebhookSignature({ rawBody, signature }) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !rawBody || !signature) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
  return timingSafeEqualHex(expected, signature);
}

async function refundPayment({ paymentId, amountPaise, notes = {} }) {
  if (!isRazorpayConfigured() || !paymentId) {
    return { id: null, status: 'skipped' };
  }
  const client = getRazorpayClient();
  return client.payments.refund(paymentId, {
    amount: Math.round(amountPaise),
    notes,
  });
}

module.exports = {
  isRazorpayConfigured,
  createOrder,
  verifyPaymentSignature,
  verifyWebhookSignature,
  refundPayment,
};
