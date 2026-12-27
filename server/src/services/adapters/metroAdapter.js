const crypto = require('crypto');

function searchMetro({ partner, destination, railArrivalTime }) {
  const dest = destination.toUpperCase();
  if (!partner.stationCodes.includes(dest)) {
    return [];
  }

  return [
    {
      optionId: `metro_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'metro',
      title: `Feeder Metro Pass (${dest})`,
      stationCode: dest,
      commissionRate: partner.commissionRate,
      scheduledTime: new Date(new Date(railArrivalTime).getTime() + 10 * 60 * 1000).toISOString(),
      fareAmount: 60,
      metadata: {
        station: dest,
        zones: 'Zone 1–2',
        validityHours: 24,
      },
    },
  ];
}

function bookMetro({ partner, station, scheduledTime, fareAmount, metadata = {} }) {
  const entryCode = `MTR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  return {
    title: `Feeder Metro Pass (${station})`,
    partnerId: partner._id,
    type: 'metro',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      station: station.toUpperCase(),
      entryCode,
      gateLane: 'Turnstile M1–M4',
      legacyCode: entryCode,
    },
  };
}

module.exports = { searchMetro, bookMetro };
