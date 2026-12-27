const crypto = require('crypto');
const { AppError } = require('../../middlewares/errorHandler');

function searchLocker({ partner, origin, destination, railArrivalTime }) {
  const station = partner.stationCodes.includes(destination.toUpperCase())
    ? destination.toUpperCase()
    : partner.stationCodes.includes(origin.toUpperCase())
    ? origin.toUpperCase()
    : null;

  if (!station) return [];

  return [
    {
      optionId: `locker_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'locker',
      title: `Smart Luggage Locker (${station})`,
      stationCode: station,
      commissionRate: partner.commissionRate,
      scheduledTime: new Date(new Date(railArrivalTime).getTime() + 5 * 60 * 1000).toISOString(),
      fareAmount: 100,
      metadata: {
        station,
        size: 'Large (8 hrs)',
        location: `${station} Concourse B`,
      },
    },
  ];
}

function bookLocker({ partner, station, scheduledTime, fareAmount, metadata = {}, simulateFailure = false }) {
  if (simulateFailure) {
    throw new AppError(
      500,
      "We couldn't complete your booking right now. Nothing was charged—please try again.",
      'ADAPTER_FAILURE'
    );
  }

  const lockerUnit = `B-${10 + crypto.randomInt(0, 89)}`;
  const lockerPin = String(crypto.randomInt(100000, 1000000));

  return {
    title: `Smart Luggage Locker (${station})`,
    partnerId: partner._id,
    type: 'locker',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      station: station.toUpperCase(),
      lockerUnit,
      lockerPin,
      legacyCode: `${lockerUnit}/PIN:${lockerPin}`,
    },
  };
}

module.exports = { searchLocker, bookLocker };
