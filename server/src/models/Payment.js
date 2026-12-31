const mongoose = require('mongoose');

const refundSubSchema = new mongoose.Schema(
  {
    legId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItineraryLeg',
      required: true,
    },
    refundId: {
      type: String,
      required: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['initiated', 'processed', 'failed'],
      default: 'initiated',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    itineraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Itinerary',
      required: true,
      unique: true,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      default: 'razorpay',
    },
    orderId: {
      type: String,
      required: true,
      unique: true,
    },
    paymentId: {
      type: String,
      default: null,
    },
    signature: {
      type: String,
      default: null,
      select: false,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
    },
    currency: {
      type: String,
      default: 'INR',
    },
    status: {
      type: String,
      enum: ['created', 'paid', 'failed', 'partially_refunded', 'refunded'],
      default: 'created',
    },
    refunds: {
      type: [refundSubSchema],
      default: [],
    },
  },
  {
    collection: 'payments',
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('Payment', paymentSchema);
