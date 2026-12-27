const mongoose = require('mongoose');

const settlementEntrySchema = new mongoose.Schema(
  {
    itineraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Itinerary',
      required: true,
      index: true,
    },
    legId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ItineraryLeg',
      required: true,
      unique: true,
    },
    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Partner',
      required: true,
      index: true,
    },
    grossAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    gstAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    platformFee: {
      type: Number,
      required: true,
      min: 0,
    },
    netPayout: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'settled', 'refunded'],
      default: 'pending',
    },
  },
  {
    collection: 'settlement_entries',
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('SettlementEntry', settlementEntrySchema);
