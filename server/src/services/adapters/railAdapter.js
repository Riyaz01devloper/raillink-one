const crypto = require('crypto');
const {
  TRAIN_CLASSES,
  buildIstDate,
  getCorridorTrains,
  computeRailFare,
  computeSeatAvailability,
  getStationMeta,
} = require('../transitCatalog');

function getCorridorMeta(origin, destination, departureSlot = null) {
  const trains = getCorridorTrains(origin, destination);
  const selected =
    (departureSlot && trains.find((t) => t.departureSlot === departureSlot)) || trains[0];
  return {
    trainNumber: selected.trainNumber,
    trainName: `${selected.trainNumber} ${selected.trainName}`,
    shortName: selected.trainName,
    category: selected.category,
    durationMinutes: selected.durationMinutes,
    baseFare: selected.baseFare,
    distanceKm: selected.distanceKm,
    departureSlot: selected.departureSlot,
    defaultClass: selected.defaultClass,
    classes: selected.classes,
    daysOfWeek: selected.daysOfWeek,
    platform: selected.platform,
    punctuality: selected.punctuality,
    stops: selected.stops,
  };
}

function searchRail({ partner, origin, destination, travelDate, trainsOverride = null }) {
  const upperOrigin = origin.toUpperCase();
  const upperDest = destination.toUpperCase();
  const originMeta = getStationMeta(upperOrigin);
  const destMeta = getStationMeta(upperDest);
  const trains = Array.isArray(trainsOverride) && trainsOverride.length > 0
    ? trainsOverride
    : getCorridorTrains(upperOrigin, upperDest);
  const nowMs = Date.now();

  return trains.map((train) => {
    const scheduledTime = buildIstDate(travelDate, train.departureSlot);
    const arrivalTime = new Date(scheduledTime.getTime() + train.durationMinutes * 60 * 1000);

    const classQuotes = train.classes.map((clsCode) => {
      const clsMeta = TRAIN_CLASSES[clsCode] || TRAIN_CLASSES.CC;
      const fare = computeRailFare(train, clsCode);
      const availability = computeSeatAvailability(train.trainNumber, clsCode, travelDate, nowMs);
      return {
        code: clsMeta.code,
        label: clsMeta.label,
        fareAmount: fare,
        fareSource: 'estimated',
        seatSource: 'simulated',
        ...availability,
      };
    });

    const defaultQuote =
      classQuotes.find((c) => c.code === train.defaultClass) || classQuotes[0];

    return {
      optionId: `rail_${partner._id}_${train.trainNumber}_${train.departureSlot.replace(':', '')}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'rail',
      title: `${train.trainNumber} ${train.trainName}`,
      origin: upperOrigin,
      destination: upperDest,
      stationCodes: partner.stationCodes,
      commissionRate: partner.commissionRate,
      scheduledTime: scheduledTime.toISOString(),
      arrivalTime: arrivalTime.toISOString(),
      durationMinutes: train.durationMinutes,
      distanceKm: train.distanceKm,
      fareAmount: defaultQuote.fareAmount,
      metadata: {
        trainNumber: train.trainNumber,
        trainName: `${train.trainNumber} ${train.trainName}`,
        category: train.category,
        departureSlot: train.departureSlot,
        seatClass: defaultQuote.label,
        seatClassCode: defaultQuote.code,
        classQuotes,
        daysOfWeek: train.daysOfWeek,
        platform: train.platform,
        punctuality: train.punctuality,
        stops: train.stops,
        origin: upperOrigin,
        originName: originMeta.name,
        destination: upperDest,
        destinationName: destMeta.name,
        availability: {
          status: defaultQuote.status,
          label: defaultQuote.label,
          seatsLeft: defaultQuote.seatsLeft,
          confirmProbability: defaultQuote.confirmProbability,
          tone: defaultQuote.tone,
        },
        liveUpdatedAt: new Date(nowMs).toISOString(),
      },
    };
  });
}

function bookRail({ partner, origin, destination, scheduledTime, fareAmount, metadata = {} }) {
  const pnr = `PNR${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const seatClassCode = metadata.seatClassCode || 'CC';
  const coachPrefix = seatClassCode === 'EC' ? 'E' : seatClassCode === '1A' ? 'H' : seatClassCode === '2A' ? 'A' : seatClassCode === '3A' ? 'B' : 'C';
  const coach = `${coachPrefix}${1 + crypto.randomInt(0, 6)}`;
  const seat = `${10 + crypto.randomInt(0, 48)}${['A', 'B', 'C', 'D'][crypto.randomInt(0, 4)]}`;
  const platform = metadata.platform || String(1 + crypto.randomInt(0, 12));

  return {
    title: metadata.trainName
      ? `${metadata.trainName} · ${origin}→${destination}`
      : `High-Speed Rail · ${origin}→${destination}`,
    partnerId: partner._id,
    type: 'rail',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      pnr,
      coach,
      seat,
      platform,
      seatClassCode,
      seatClass: (TRAIN_CLASSES[seatClassCode] || TRAIN_CLASSES.CC).label,
      station: origin.toUpperCase(),
      legacyCode: `${pnr}-${coach}-${seat}`,
    },
  };
}

module.exports = { searchRail, bookRail, getCorridorMeta };
