const crypto = require('crypto');
const { getMetroLinesForStation, computeMetroLiveSnapshot, buildMetroDeepLinks } = require('../transitCatalog');

function searchMetro({ partner, destination, railArrivalTime }) {
  const dest = destination.toUpperCase();
  if (!partner.stationCodes.includes(dest)) {
    return [];
  }

  const lines = getMetroLinesForStation(dest);
  const nowMs = Date.now();

  return lines.map((line) => {
    const live = computeMetroLiveSnapshot(line, nowMs);
    const links = buildMetroDeepLinks(dest, line);
    return {
      optionId: `metro_${partner._id}_${line.lineCode}`,
      partnerId: partner._id.toString(),
      partnerName: `${line.network} · ${partner.name}`,
      type: 'metro',
      title: `${line.lineName} (${dest})`,
      stationCode: dest,
      commissionRate: partner.commissionRate,
      scheduledTime: new Date(new Date(railArrivalTime).getTime() + 10 * 60 * 1000).toISOString(),
      fareAmount: line.fareAmount,
      metadata: {
        station: dest,
        lineCode: line.lineCode,
        lineName: line.lineName,
        network: line.network,
        color: line.color,
        from: line.from,
        to: line.to,
        stops: line.stops,
        travelMinutes: line.travelMinutes,
        headwayMinutes: line.headwayMinutes,
        gateLane: line.gateLane,
        zones: `${line.stops.length} stops · Direct feeder`,
        validityHours: 24,
        passType: links.passType,
        fareSlab: links.fareSlab,
        dataSource: 'static_schedule',
        deepLinks: {
          googleMapsTransitUrl: links.googleMapsTransitUrl,
          officialPortalUrl: links.officialPortalUrl,
          osmStationUrl: links.osmStationUrl,
        },
        live,
      },
    };
  });
}

function bookMetro({ partner, station, scheduledTime, fareAmount, metadata = {} }) {
  const entryCode = `MTR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const lineName = metadata.lineName || `Feeder Metro Pass`;
  const links = buildMetroDeepLinks(station, metadata);

  return {
    title: `${lineName} (${station})`,
    partnerId: partner._id,
    type: 'metro',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      station: station.toUpperCase(),
      entryCode,
      gateLane: metadata.gateLane || 'Turnstile M1–M4',
      passType: metadata.passType || links.passType,
      fareSlab: metadata.fareSlab || links.fareSlab,
      dataSource: 'static_schedule',
      deepLinks: metadata.deepLinks || {
        googleMapsTransitUrl: links.googleMapsTransitUrl,
        officialPortalUrl: links.officialPortalUrl,
        osmStationUrl: links.osmStationUrl,
      },
      legacyCode: entryCode,
    },
  };
}

module.exports = { searchMetro, bookMetro };
