const Partner = require('../models/Partner');
const { AppError } = require('../middlewares/errorHandler');
const { searchRail } = require('../services/adapters/railAdapter');
const { searchEvCab } = require('../services/adapters/evCabAdapter');
const { searchMetro } = require('../services/adapters/metroAdapter');
const { searchLocker } = require('../services/adapters/lockerAdapter');
const { calculateLegFinancials } = require('../services/settlementService');
const { getStationMeta, getLiveTrainFleet } = require('../services/transitCatalog');
const {
  getRailApiConfig,
  fetchLiveTrainsBetweenStations,
  fetchLiveTrainStatus,
  fetchLiveTrainFare,
  fetchLiveSeatAvailability,
} = require('../services/indianRailApiService');

async function searchTrips(req, res, next) {
  try {
    const origin = req.body.origin.trim().toUpperCase();
    const destination = req.body.destination.trim().toUpperCase();
    const travelDate = req.body.travelDate;

    if (origin === destination) {
      throw new AppError(400, 'Origin and destination station codes must differ.', 'INVALID_ROUTE');
    }

    // Strictly query ONLY active partners (suspended partners are excluded immediately)
    const activePartners = await Partner.find({ status: 'active' }).lean();

    const railPartners = activePartners.filter(
      (p) => p.type === 'rail' && p.stationCodes.includes(origin) && p.stationCodes.includes(destination)
    );
    const evPartners = activePartners.filter((p) => p.type === 'ev_cab');
    const metroPartners = activePartners.filter((p) => p.type === 'metro');
    const lockerPartners = activePartners.filter((p) => p.type === 'locker');

    if (railPartners.length === 0) {
      throw new AppError(
        404,
        `No active high-speed rail partner serves ${origin} → ${destination}.`,
        'NO_RAIL_PARTNER'
      );
    }

    // Query live third-party Indian Railways API if configured; falls back gracefully
    const liveTrainResp = await fetchLiveTrainsBetweenStations({
      origin,
      destination,
      travelDate,
    });

    const railOptions = railPartners
      .flatMap((partner) =>
        searchRail({
          partner,
          origin,
          destination,
          travelDate,
          trainsOverride: liveTrainResp.trains,
        })
      )
      .map((opt) => ({
        ...opt,
        ...calculateLegFinancials('rail', opt.fareAmount, opt.commissionRate),
      }));

    // Attempt real live fare & seat availability for top 3 trains when RailRadar is configured
    let fareSeatsSource = 'simulated';
    let fareSeatsUpgradeRequired = false;
    if (liveTrainResp.source === 'live_api' && railOptions.length > 0) {
      const topOpt = railOptions[0];
      const topClass = topOpt.metadata?.classQuotes?.[0]?.code;
      if (topClass) {
        const [probeFare, probeSeats] = await Promise.all([
          fetchLiveTrainFare({
            trainNumber: topOpt.metadata.trainNumber,
            origin,
            destination,
            travelDate,
            classCode: topClass,
          }),
          fetchLiveSeatAvailability({
            trainNumber: topOpt.metadata.trainNumber,
            origin,
            destination,
            travelDate,
            classCode: topClass,
          }),
        ]);

        if (probeFare?.planUpgradeRequired || probeSeats?.planUpgradeRequired) {
          fareSeatsUpgradeRequired = true;
        } else if (probeFare?.source === 'live_api' || probeSeats?.source === 'live_api') {
          fareSeatsSource = 'live_api';
          if (probeFare?.source === 'live_api') {
            topOpt.metadata.classQuotes[0].fareAmount = probeFare.fareAmount;
            topOpt.metadata.classQuotes[0].fareSource = 'live_api';
          }
          if (probeSeats?.source === 'live_api') {
            Object.assign(topOpt.metadata.classQuotes[0], {
              status: probeSeats.status,
              label: probeSeats.label,
              seatsLeft: probeSeats.seatsLeft,
              confirmProbability: probeSeats.confirmProbability,
              tone: probeSeats.tone,
              seatSource: 'live_api',
            });
          }
        }
      }
    }

    const primaryRail = railOptions[0];

    const evCabOptions = evPartners
      .flatMap((partner) =>
        searchEvCab({
          partner,
          origin,
          destination,
          railScheduledTime: primaryRail.scheduledTime,
          railArrivalTime: primaryRail.arrivalTime,
        })
      )
      .map((opt) => ({
        ...opt,
        ...calculateLegFinancials('ev_cab', opt.fareAmount, opt.commissionRate),
      }));

    const metroOptions = metroPartners
      .flatMap((partner) =>
        searchMetro({
          partner,
          destination,
          railArrivalTime: primaryRail.arrivalTime,
        })
      )
      .map((opt) => ({
        ...opt,
        ...calculateLegFinancials('metro', opt.fareAmount, opt.commissionRate),
      }));

    const lockerOptions = lockerPartners
      .flatMap((partner) =>
        searchLocker({
          partner,
          origin,
          destination,
          railArrivalTime: primaryRail.arrivalTime,
        })
      )
      .map((opt) => ({
        ...opt,
        ...calculateLegFinancials('locker', opt.fareAmount, opt.commissionRate),
      }));

    return res.status(200).json({
      success: true,
      data: {
        origin,
        destination,
        originMeta: getStationMeta(origin),
        destinationMeta: getStationMeta(destination),
        travelDate,
        liveFeed: {
          mode: liveTrainResp.source === 'live_api' ? 'live_api' : 'simulated_realtime',
          source: liveTrainResp.source,
          providerLabel: liveTrainResp.providerLabel,
          fareSeatsSource,
          fareSeatsUpgradeRequired,
          refreshIntervalSec: 15,
          generatedAt: new Date().toISOString(),
        },
        railOptions,
        addons: {
          evCabOptions,
          metroOptions,
          lockerOptions,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getAvailableStations(req, res, next) {
  try {
    const activeRailPartners = await Partner.find({
      type: 'rail',
      status: 'active',
    }).lean();

    const stationSet = new Set();
    const corridorMap = new Map();

    for (const partner of activeRailPartners) {
      const codes = Array.isArray(partner.stationCodes) ? partner.stationCodes : [];
      for (const code of codes) {
        stationSet.add(code);
      }
      // Derive valid (origin -> destination) corridors dynamically from each rail partner's allotted stations
      for (const origin of codes) {
        for (const destination of codes) {
          if (origin === destination) continue;
          const key = `${origin}->${destination}`;
          if (!corridorMap.has(key)) {
            corridorMap.set(key, { origin, destination, partners: [] });
          }
          corridorMap.get(key).partners.push(partner.name);
        }
      }
    }

    const stations = [...stationSet].sort();
    const stationMeta = stations.map((code) => getStationMeta(code));
    const corridors = [...corridorMap.values()].sort((a, b) =>
      `${a.origin}-${a.destination}`.localeCompare(`${b.origin}-${b.destination}`)
    );

    return res.status(200).json({
      success: true,
      data: {
        stations,
        stationMeta,
        corridors,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getLiveTrains(req, res, next) {
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const trains = getLiveTrainFleet(query, Date.now());
    const cfg = getRailApiConfig();
    let mode = 'simulated_realtime';
    let providerLabel = cfg.label;

    // If user searched a specific 4-5 digit train number and live API is configured, enrich it
    if (cfg.configured && /^\d{4,5}$/.test(query.trim())) {
      const livePatch = await fetchLiveTrainStatus(query.trim());
      if (livePatch) {
        mode = 'live_api';
        providerLabel = livePatch.providerLabel;
        trains.forEach((t) => {
          if (t.trainNumber === query.trim()) {
            if (typeof livePatch.lat === 'number') t.lat = livePatch.lat;
            if (typeof livePatch.lng === 'number') t.lng = livePatch.lng;
            if (typeof livePatch.heading === 'number') t.heading = livePatch.heading;
            if (typeof livePatch.speedKmph === 'number') t.speedKmph = livePatch.speedKmph;
            if (typeof livePatch.distanceCoveredKm === 'number') t.distanceCoveredKm = livePatch.distanceCoveredKm;
            if (typeof livePatch.distanceKm === 'number') t.distanceKm = livePatch.distanceKm;
            if (typeof livePatch.progressPercent === 'number') t.progressPercent = livePatch.progressPercent;
            if (livePatch.currentStation) t.currentStation = livePatch.currentStation;
            if (livePatch.currentStationName) t.currentStationName = livePatch.currentStationName;
            if (livePatch.nextStation) t.nextStation = livePatch.nextStation;
            if (livePatch.nextStationName) t.nextStationName = livePatch.nextStationName;
            if (livePatch.platform) t.platform = livePatch.platform;
            if (Array.isArray(livePatch.stopTimeline) && livePatch.stopTimeline.length >= 2) {
              t.stopTimeline = livePatch.stopTimeline;
            }
            if (livePatch.liveMessage) t.liveMessage = livePatch.liveMessage;
            t.delayMinutes = livePatch.delayMinutes;
          }
        });
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        mode,
        providerLabel,
        refreshIntervalSec: 4,
        serverTime: new Date().toISOString(),
        count: trains.length,
        trains,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { searchTrips, getAvailableStations, getLiveTrains };
