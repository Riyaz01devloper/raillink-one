const mongoose = require('mongoose');

const qrTokenSchema = new mongoose.Schema(
  {
    itineraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Itinerary',
      required: true,
      unique: true,
    },
    signedPayload: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    isRevoked: {
      type: Boolean,
      default: false,
    },
  },
  {
    collection: 'qr_tokens',
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('QRToken', qrTokenSchema);
