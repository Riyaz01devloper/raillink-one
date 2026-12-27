const mongoose = require('mongoose');

const itineraryLegSchema = new mongoose.Schema(
  {
    itineraryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Itinerary',
      required: true,
    },
    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Partner',
      required: true,
    },
    type: {
      type: String,
      enum: ['rail', 'ev_cab', 'metro', 'locker'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    scheduledTime: {
      type: Date,
      required: true,
    },
    fareAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    gstAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['confirmed', 'validated', 'delayed', 'cancelled'],
      default: 'confirmed',
    },
    validatedAt: {
      type: Date,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    collection: 'itinerary_legs',
    timestamps: true,
    versionKey: false,
  }
);

itineraryLegSchema.index({ itineraryId: 1, type: 1 });

module.exports = mongoose.model('ItineraryLeg', itineraryLegSchema);
