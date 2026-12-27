const crypto = require('crypto');

const CORRIDOR_BASE_FARES = {
  'NDLS-AGC': { trainName: 'Gatimaan HSR 12050', durationMinutes: 100, baseFare: 1000, distanceKm: 195 },
  'AGC-NDLS': { trainName: 'Gatimaan HSR 12049', durationMinutes: 100, baseFare: 1000, distanceKm: 195 },
  'NDLS-JAI': { trainName: 'Aravalli Rapid 20102', durationMinutes: 155, baseFare: 1180, distanceKm: 280 },
  'MMCT-PUNE': { trainName: 'Deccan Express HSR', durationMinutes: 110, baseFare: 890, distanceKm: 192 },
};

function getCorridorMeta(origin, destination) {
  const key = `${origin.toUpperCase()}-${destination.toUpperCase()}`;
  return (
    CORRIDOR_BASE_FARES[key] || {
      trainName: `RailLink Express ${origin.toUpperCase()}-${destination.toUpperCase()}`,
      durationMinutes: 120,
      baseFare: 950,
      distanceKm: 210,
    }
  );
}

function searchRail({ partner, origin, destination, travelDate }) {
  const meta = getCorridorMeta(origin, destination);
  const baseDate = new Date(travelDate);
  const slots = ['06:30', '09:45', '15:10', '18:30'];

  return slots.map((slot, idx) => {
    const [h, m] = slot.split(':').map(Number);
    const scheduledTime = new Date(baseDate);
    scheduledTime.setHours(h, m, 0, 0);
    const arrivalTime = new Date(scheduledTime.getTime() + meta.durationMinutes * 60 * 1000);
    const fareAmount = meta.baseFare + idx * 50;

    return {
      optionId: `rail_${partner._id}_${slot.replace(':', '')}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'rail',
      title: `${meta.trainName} (${slot})`,
      origin: origin.toUpperCase(),
      destination: destination.toUpperCase(),
      stationCodes: partner.stationCodes,
      commissionRate: partner.commissionRate,
      scheduledTime: scheduledTime.toISOString(),
      arrivalTime: arrivalTime.toISOString(),
      durationMinutes: meta.durationMinutes,
      distanceKm: meta.distanceKm,
      fareAmount,
      metadata: {
        trainName: meta.trainName,
        departureSlot: slot,
        seatClass: 'Executive Chair Car',
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
      },
    };
  });
}

function bookRail({ partner, origin, destination, scheduledTime, fareAmount, metadata = {} }) {
  const pnr = `PNR${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const coach = `E${1 + crypto.randomInt(0, 4)}`;
  const seat = `${10 + crypto.randomInt(0, 45)}${['A', 'B', 'C', 'D'][crypto.randomInt(0, 4)]}`;

  return {
    title: metadata.trainName ? `${metadata.trainName} · ${origin}→${destination}` : `High-Speed Rail · ${origin}→${destination}`,
    partnerId: partner._id,
    type: 'rail',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      pnr,
      coach,
      seat,
      platform: String(1 + crypto.randomInt(0, 8)),
      station: origin.toUpperCase(),
      legacyCode: `${pnr}-${coach}-${seat}`,
    },
  };
}

module.exports = { searchRail, bookRail, getCorridorMeta };
