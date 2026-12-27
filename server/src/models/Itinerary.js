const mongoose = require('mongoose');

const itinerarySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    origin: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    destination: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    travelDate: {
      type: Date,
      required: true,
    },
    baseTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    gstTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    grandTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    backupPin: {
      type: String,
      required: true,
      match: /^\d{6}$/,
      unique: true,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'partially_cancelled', 'cancelled'],
      default: 'confirmed',
    },
  },
  {
    collection: 'itineraries',
    timestamps: true,
    versionKey: false,
  }
);

module.exports = mongoose.model('Itinerary', itinerarySchema);
