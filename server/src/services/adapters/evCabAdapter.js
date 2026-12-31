const crypto = require('crypto');
const { EV_CAB_TIERS, DRIVER_POOL, computeEvCabLiveSnapshot, buildEvCabDeepLinks } = require('../transitCatalog');

function searchEvCab({ partner, origin, destination, railScheduledTime, railArrivalTime }) {
  const results = [];
  const upperOrigin = origin.toUpperCase();
  const upperDest = destination.toUpperCase();
  const nowMs = Date.now();
  const tiers = Object.values(EV_CAB_TIERS);

  if (partner.stationCodes.includes(upperOrigin)) {
    const pickupIso = new Date(new Date(railScheduledTime).getTime() - 40 * 60 * 1000).toISOString();
    const tierQuotes = tiers.map((t) => {
      const live = computeEvCabLiveSnapshot(upperOrigin, t.tier, pickupIso, nowMs);
      return {
        tier: t.tier,
        label: t.label,
        subtitle: t.subtitle,
        capacity: t.capacity,
        vehicleType: t.vehicleType,
        fareAmount: t.baseFare,
        etaMinutes: live.etaMinutes,
        nearbyDrivers: live.nearbyDrivers,
        batteryPercent: live.batteryPercent,
        surgeMultiplier: live.surgeMultiplier,
        surgeLabel: live.surgeLabel,
        driverPreview: live.driverPreview,
      };
    });
    const defaultTier = tierQuotes.find((t) => t.tier === 'ev_sedan') || tierQuotes[0];

    const firstLinks = buildEvCabDeepLinks(upperOrigin, 'first_mile');
    results.push({
      optionId: `ev_first_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'ev_cab',
      direction: 'first_mile',
      title: `First-Mile EV Cab → ${upperOrigin}`,
      stationCode: upperOrigin,
      commissionRate: partner.commissionRate,
      scheduledTime: pickupIso,
      fareAmount: defaultTier.fareAmount,
      metadata: {
        direction: 'first_mile',
        station: upperOrigin,
        vehicleType: defaultTier.vehicleType,
        tier: defaultTier.tier,
        tierLabel: defaultTier.label,
        etaMinutes: defaultTier.etaMinutes,
        nearbyDrivers: defaultTier.nearbyDrivers,
        batteryPercent: defaultTier.batteryPercent,
        surgeMultiplier: defaultTier.surgeMultiplier,
        surgeLabel: defaultTier.surgeLabel,
        driverPreview: defaultTier.driverPreview,
        tierQuotes,
        bookingModel: firstLinks.bookingModel,
        zoneSummary: firstLinks.zoneSummary,
        dataSource: 'partner_fleet_demo',
        deepLinks: {
          uberDeepLink: firstLinks.uberDeepLink,
          googleMapsUrl: firstLinks.googleMapsUrl,
        },
        liveUpdatedAt: new Date(nowMs).toISOString(),
      },
    });
  }

  if (partner.stationCodes.includes(upperDest)) {
    const dropPickupIso = new Date(new Date(railArrivalTime).getTime() + 15 * 60 * 1000).toISOString();
    const tierQuotes = tiers.map((t) => {
      const live = computeEvCabLiveSnapshot(upperDest, t.tier, dropPickupIso, nowMs);
      return {
        tier: t.tier,
        label: t.label,
        subtitle: t.subtitle,
        capacity: t.capacity,
        vehicleType: t.vehicleType,
        fareAmount: t.baseFare,
        etaMinutes: live.etaMinutes,
        nearbyDrivers: live.nearbyDrivers,
        batteryPercent: live.batteryPercent,
        surgeMultiplier: live.surgeMultiplier,
        surgeLabel: live.surgeLabel,
        driverPreview: live.driverPreview,
      };
    });
    const defaultTier = tierQuotes.find((t) => t.tier === 'ev_sedan') || tierQuotes[0];

    const lastLinks = buildEvCabDeepLinks(upperDest, 'last_mile');
    results.push({
      optionId: `ev_last_${partner._id}`,
      partnerId: partner._id.toString(),
      partnerName: partner.name,
      type: 'ev_cab',
      direction: 'last_mile',
      title: `Last-Mile EV Cab ← ${upperDest}`,
      stationCode: upperDest,
      commissionRate: partner.commissionRate,
      scheduledTime: dropPickupIso,
      fareAmount: defaultTier.fareAmount,
      metadata: {
        direction: 'last_mile',
        station: upperDest,
        vehicleType: defaultTier.vehicleType,
        tier: defaultTier.tier,
        tierLabel: defaultTier.label,
        etaMinutes: defaultTier.etaMinutes,
        nearbyDrivers: defaultTier.nearbyDrivers,
        batteryPercent: defaultTier.batteryPercent,
        surgeMultiplier: defaultTier.surgeMultiplier,
        surgeLabel: defaultTier.surgeLabel,
        driverPreview: defaultTier.driverPreview,
        tierQuotes,
        bookingModel: lastLinks.bookingModel,
        zoneSummary: lastLinks.zoneSummary,
        dataSource: 'partner_fleet_demo',
        deepLinks: {
          uberDeepLink: lastLinks.uberDeepLink,
          googleMapsUrl: lastLinks.googleMapsUrl,
        },
        liveUpdatedAt: new Date(nowMs).toISOString(),
      },
    });
  }

  return results;
}

function bookEvCab({ partner, station, direction = 'first_mile', scheduledTime, fareAmount, metadata = {} }) {
  const pickupPin = String(crypto.randomInt(1000, 10000));
  const rideRef = `EV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const driver = DRIVER_POOL[crypto.randomInt(0, DRIVER_POOL.length)];
  const tierKey = metadata.tier && EV_CAB_TIERS[metadata.tier] ? metadata.tier : 'ev_sedan';
  const tierMeta = EV_CAB_TIERS[tierKey];
  const platePrefix = station.toUpperCase() === 'MMCT' ? 'MH-01' : station.toUpperCase() === 'PUNE' ? 'MH-12' : station.toUpperCase() === 'SBC' ? 'KA-01' : station.toUpperCase() === 'MAS' ? 'TN-01' : station.toUpperCase() === 'HYB' ? 'TS-09' : station.toUpperCase() === 'HWH' ? 'WB-02' : station.toUpperCase() === 'JAI' ? 'RJ-14' : station.toUpperCase() === 'ADI' ? 'GJ-01' : station.toUpperCase() === 'AGC' ? 'UP-80' : station.toUpperCase() === 'LKO' ? 'UP-32' : 'DL-01';

  const links = buildEvCabDeepLinks(station, direction);
  return {
    title:
      direction === 'first_mile'
        ? `First-Mile ${tierMeta.label} (${station})`
        : `Last-Mile ${tierMeta.label} (${station})`,
    partnerId: partner._id,
    type: 'ev_cab',
    scheduledTime: new Date(scheduledTime),
    fareAmount,
    metadata: {
      ...metadata,
      direction,
      station: station.toUpperCase(),
      tier: tierMeta.tier,
      tierLabel: tierMeta.label,
      vehicleType: tierMeta.vehicleType,
      rideRef,
      pickupPin,
      driverName: driver.name,
      driverRating: driver.rating,
      driverTrips: driver.trips,
      batteryPercent: tierMeta.batteryMin + crypto.randomInt(0, 12),
      etaMinutes: tierMeta.baseEtaMin + crypto.randomInt(0, 3),
      vehicleNumber: `${platePrefix}-EV-${1000 + crypto.randomInt(0, 8999)}`,
      bookingModel: links.bookingModel,
      zoneSummary: links.zoneSummary,
      dataSource: 'partner_fleet_demo',
      deepLinks: {
        uberDeepLink: links.uberDeepLink,
        googleMapsUrl: links.googleMapsUrl,
      },
      legacyCode: `${rideRef}/PIN:${pickupPin}`,
    },
  };
}

module.exports = { searchEvCab, bookEvCab };
