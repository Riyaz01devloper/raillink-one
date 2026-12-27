const mongoose = require('mongoose');

const partnerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    type: {
      type: String,
      enum: ['rail', 'ev_cab', 'metro', 'locker'],
      required: true,
    },
    stationCodes: {
      type: [String],
      default: [],
      set: (codes) =>
        Array.isArray(codes)
          ? [...new Set(codes.map((c) => String(c).trim().toUpperCase()).filter(Boolean))]
          : [],
    },
    commissionRate: {
      type: Number,
      default: 0.05,
      min: 0,
      max: 0.5,
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
  },
  {
    collection: 'partners',
    timestamps: true,
    versionKey: false,
  }
);

partnerSchema.index({ type: 1, status: 1 });

module.exports = mongoose.model('Partner', partnerSchema);
