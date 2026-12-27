const crypto = require('crypto');

function searchEvCab({ partner, origin, destination, railScheduledTime, railArrivalTime }) {
  const results = [];

  if (partner.stationCodes.includes(origin.toUpperCase())) {
    results.push({
      optionId: `ev_first_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'ev_cab',
      direction: 'first_mile',
      title: `First-Mile EV Cab → ${origin.toUpperCase()}`,
      stationCode: origin.toUpperCase(),
      commissionRate: partner.commissionRate,
      scheduledTime: new Date(new Date(railScheduledTime).getTime() - 40 * 60 * 1000).toISOString(),
      fareAmount: 240,
      metadata: {
        direction: 'first_mile',
        station: origin.toUpperCase(),
        vehicleType: 'EV Sedan',
      },
    });
  }

  if (partner.stationCodes.includes(destination.toUpperCase())) {
    results.push({
      optionId: `ev_last_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'ev_cab',
      direction: 'last_mile',
      title: `Last-Mile EV Cab ← ${destination.toUpperCase()}`,
      stationCode: destination.toUpperCase(),
      commissionRate: partner.commissionRate,
      scheduledTime: new Date(new Date(railArrivalTime).getTime() + 15 * 60 * 1000).toISOString(),
      fareAmount: 240,
      metadata: {
        direction: 'last_mile',
        station: destination.toUpperCase(),
        vehicleType: 'EV Sedan',
      },
    });
  }

  return results;
}

function bookEvCab({ partner, station, direction = 'first_mile', scheduledTime, fareAmount, metadata = {} }) {
  const pickupPin = String(crypto.randomInt(1000, 10000));
  const rideRef = `EV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const drivers = ['Vikram Rao', 'Anita Desai', 'Karan Gill', 'Neha Kapoor'];

  return {
    title: direction === 'first_mile' ? `First-Mile EV Cab (${station})` : `Last-Mile EV Cab (${station})`,
    partnerId: partner._id,
    type: 'ev_cab',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      direction,
      station: station.toUpperCase(),
      rideRef,
      pickupPin,
      driverName: drivers[crypto.randomInt(0, drivers.length)],
      vehicleNumber: `DL-01-EV-${1000 + crypto.randomInt(0, 8999)}`,
      legacyCode: `${rideRef}/PIN:${pickupPin}`,
    },
  };
}

module.exports = { searchEvCab, bookEvCab };
