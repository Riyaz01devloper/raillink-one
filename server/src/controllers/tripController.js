const Partner = require('../models/Partner');
const { AppError } = require('../middlewares/errorHandler');
const { searchRail } = require('../services/adapters/railAdapter');
const { searchEvCab } = require('../services/adapters/evCabAdapter');
const { searchMetro } = require('../services/adapters/metroAdapter');
const { searchLocker } = require('../services/adapters/lockerAdapter');
const { calculateLegFinancials } = require('../services/settlementService');
const { getStationMeta, getLiveTrainFleet } = require('../services/transitCatalog');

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

    const railOptions = railPartners
      .flatMap((partner) => searchRail({ partner, origin, destination, travelDate }))
      .map((opt) => ({
        ...opt,
        ...calculateLegFinancials('rail', opt.fareAmount, opt.commissionRate),
      }));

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
          mode: 'simulated_realtime',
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
    return res.status(200).json({
      success: true,
      data: {
        mode: 'simulated_realtime',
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
