/**
 * Real Third-Party Indian Railways API Integration Service
 *
 * Supports two popular drop-in providers via environment variables:
 *   1. RapidAPI IRCTC (`RAIL_API_PROVIDER=rapidapi`)
 *      - RAPIDAPI_KEY=<your key>
 *      - RAPIDAPI_RAIL_HOST=irctc1.p.rapidapi.com (optional default)
 *   2. RailRadar Direct (`RAIL_API_PROVIDER=railradar`)
 *      - RAILRADAR_API_KEY=<your key>
 *      - RAILRADAR_BASE_URL=https://api.railradar.in (optional default)
 *
 * Includes short-TTL in-memory caching and 5.5s timeout so free API quotas are preserved
 * and the app gracefully falls back to the local catalog when keys are unset or rate-limited.
 */

const { getStationCoords, haversineRailKm } = require('./transitCatalog');

const CACHE_TTL_SEARCH_MS = 2 * 60 * 1000;
const CACHE_TTL_LIVE_MS = 20 * 1000;
const CACHE_TTL_FARE_MS = 10 * 60 * 1000;
const CACHE_TTL_SEATS_MS = 60 * 1000;
const CACHE_TTL_UPGRADE_BLOCK_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5500;

const cache = new Map();
let railRadarPlanLockedUntil = 0;

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs) {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getRailApiConfig() {
  const explicit = String(process.env.RAIL_API_PROVIDER || '').trim().toLowerCase();
  const rapidKey = String(process.env.RAPIDAPI_KEY || '').trim();
  const radarKey = String(process.env.RAILRADAR_API_KEY || '').trim();

  if (explicit === 'rapidapi' && rapidKey) {
    return {
      configured: true,
      provider: 'rapidapi',
      label: 'RapidAPI IRCTC',
      apiKey: rapidKey,
      host: String(process.env.RAPIDAPI_RAIL_HOST || 'irctc1.p.rapidapi.com').trim(),
    };
  }
  if (explicit === 'railradar' && radarKey) {
    return {
      configured: true,
      provider: 'railradar',
      label: 'RailRadar Live',
      apiKey: radarKey,
      baseUrl: String(process.env.RAILRADAR_BASE_URL || 'https://api.railradar.in').trim().replace(/\/+$/, ''),
    };
  }
  if (!explicit && rapidKey) {
    return {
      configured: true,
      provider: 'rapidapi',
      label: 'RapidAPI IRCTC',
      apiKey: rapidKey,
      host: String(process.env.RAPIDAPI_RAIL_HOST || 'irctc1.p.rapidapi.com').trim(),
    };
  }
  if (!explicit && radarKey) {
    return {
      configured: true,
      provider: 'railradar',
      label: 'RailRadar Live',
      apiKey: radarKey,
      baseUrl: String(process.env.RAILRADAR_BASE_URL || 'https://api.railradar.in').trim().replace(/\/+$/, ''),
    };
  }

  return {
    configured: false,
    provider: 'simulated',
    label: 'Simulated Rail Feed',
  };
}

async function fetchJsonWithTimeout(url, headers = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Upstream rail API responded HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function parseDurationMinutes(raw, fallbackMin = 180) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  const str = String(raw || '').trim();
  const hhmm = str.match(/(\d+)\s*[:h]\s*(\d+)/i);
  if (hhmm) return Number(hhmm[1]) * 60 + Number(hhmm[2]);
  const mins = Number(str);
  return Number.isFinite(mins) && mins > 0 ? Math.round(mins) : fallbackMin;
}

function normalizeSlot(raw) {
  const str = String(raw || '').trim();
  const m = str.match(/(\d{1,2}):(\d{2})/);
  if (!m) return '06:30';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function normalizeDays(runDays) {
  if (!runDays) return 'Daily';
  if (typeof runDays === 'string') return runDays;
  if (Array.isArray(runDays)) return runDays.join(', ');
  if (typeof runDays === 'object') {
    const days = Object.entries(runDays)
      .filter(([, active]) => Boolean(active))
      .map(([d]) => d.slice(0, 3));
    return days.length === 7 ? 'Daily' : days.join(', ') || 'Check schedule';
  }
  return 'Daily';
}

function inferCategory(trainName = '', trainType = '') {
  const hay = `${trainName} ${trainType}`.toLowerCase();
  if (hay.includes('vande')) return 'Vande Bharat';
  if (hay.includes('rajdhani')) return 'Rajdhani';
  if (hay.includes('shatabdi')) return 'Shatabdi';
  if (hay.includes('tejas')) return 'Tejas';
  if (hay.includes('duronto')) return 'Duronto';
  if (hay.includes('sf') || hay.includes('superfast')) return 'Superfast';
  return 'Express';
}

function normalizeTrainRecord(item, origin, destination) {
  // Support both flat RapidAPI objects and nested RailRadar objects ({ train, from, to, distance, duration })
  const t = item.train || item;
  const fromObj = item.from || {};
  const toObj = item.to || {};

  const trainNumber = String(
    t.number || t.train_number || t.trainNo || item.train_number || item.trainNo || item.number || item.train_no || ''
  ).trim();
  const trainName = String(
    t.name || t.train_name || t.trainName || item.train_name || item.trainName || item.name || ''
  ).trim();
  if (!trainNumber || !trainName) return null;

  const distanceKm =
    Number(item.distance || item.distanceKm || item.dist || t.distance) ||
    haversineRailKm(origin, destination);
  const departureSlot = normalizeSlot(
    fromObj.departure || item.from_std || item.departureTime || item.departure || item.std || '06:30'
  );
  const durationMinutes = parseDurationMinutes(
    item.duration || item.travelTime || item.durationMinutes || t.duration,
    Math.max(90, Math.round((distanceKm / 68) * 60))
  );

  const rawClasses = item.class_type || item.classes || item.availableClasses || t.classes;
  const supported = ['CC', 'EC', '3A', '2A', '1A'];
  let classes = Array.isArray(rawClasses)
    ? rawClasses
        .map((c) => (typeof c === 'string' ? c.toUpperCase() : String(c.code || '').toUpperCase()))
        .filter((c) => supported.includes(c))
    : [];
  const trainTypeStr = String(t.type || item.train_type || item.type || '').toLowerCase();
  const category = inferCategory(trainName, t.type || item.train_type || item.type);

  if (classes.length === 0) {
    if (category === 'Vande Bharat' || category === 'Shatabdi' || category === 'Tejas') {
      classes = ['CC', 'EC'];
    } else if (category === 'Rajdhani' || category === 'Duronto') {
      classes = ['3A', '2A', '1A'];
    } else if (trainTypeStr.includes('emu') || trainTypeStr.includes('memu')) {
      classes = ['CC'];
    } else if (distanceKm > 450) {
      classes = ['SL', '3A', '2A', '1A'];
    } else {
      classes = ['CC', 'SL', '3A'];
    }
  }

  // Category-aware fare estimate (used ONLY when live /fare endpoint is plan-locked/unavailable)
  // Aligns closely with real Indian Railways tariffs (Rajdhani/Duronto include dynamic fare + catering)
  const defaultClass = classes[0];
  let ratePerKm = 1.18;
  let cateringExtra = 0;
  if (category === 'Rajdhani' || category === 'Duronto') {
    ratePerKm = 1.88;
    cateringExtra = 340;
  } else if (category === 'Vande Bharat' || category === 'Tejas') {
    ratePerKm = 2.05;
    cateringExtra = 260;
  } else if (category === 'Shatabdi') {
    ratePerKm = 1.95;
    cateringExtra = 220;
  } else if (trainTypeStr.includes('emu') || trainTypeStr.includes('memu')) {
    ratePerKm = 0.45;
  }

  const baseFare =
    defaultClass === 'SL'
      ? Math.max(180, Math.round((distanceKm * 0.47) / 5) * 5)
      : Math.max(
          trainTypeStr.includes('emu') ? 80 : 380,
          Math.round((distanceKm * ratePerKm + cateringExtra) / 10) * 10
        );

  const stops = [origin.toUpperCase(), destination.toUpperCase()];

  return {
    trainNumber,
    trainName,
    category,
    departureSlot,
    durationMinutes,
    distanceKm: Math.round(distanceKm),
    baseFare,
    defaultClass,
    classes: [...new Set(classes)].slice(0, 4),
    daysOfWeek: normalizeDays(t.runDays || item.run_days || item.daysOfWeek || item.days),
    platform: String(fromObj.platform || item.platform || item.from_platform || '1'),
    punctuality: category === 'Shatabdi' || category === 'Vande Bharat' ? 96 : 91,
    stops,
    totalHaltsBetween: typeof item.totalHaltsBetween === 'number' ? item.totalHaltsBetween : undefined,
    fromLiveApi: true,
  };
}

/**
 * Fetch real trains between two stations from RapidAPI IRCTC or RailRadar.
 * Returns { trains, source, providerLabel, error? } — returns trains: null on fallback.
 */
async function fetchLiveTrainsBetweenStations({ origin, destination, travelDate }) {
  const cfg = getRailApiConfig();
  if (!cfg.configured) {
    return { trains: null, source: 'simulated', providerLabel: cfg.label };
  }

  const upperFrom = String(origin).toUpperCase();
  const upperTo = String(destination).toUpperCase();
  const isoDate = String(travelDate).slice(0, 10);
  const cacheKey = `search:${cfg.provider}:${upperFrom}:${upperTo}:${isoDate}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  try {
    let rawList = [];
    if (cfg.provider === 'rapidapi') {
      const url = `https://${cfg.host}/api/v3/trainsBetweenStations?fromStationCode=${encodeURIComponent(
        upperFrom
      )}&toStationCode=${encodeURIComponent(upperTo)}&dateOfJourney=${encodeURIComponent(isoDate)}`;
      const json = await fetchJsonWithTimeout(url, {
        'x-rapidapi-key': cfg.apiKey,
        'x-rapidapi-host': cfg.host,
      });
      rawList = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.data?.trainList)
        ? json.data.trainList
        : Array.isArray(json?.trains)
        ? json.trains
        : [];
    } else if (cfg.provider === 'railradar') {
      const url = `${cfg.baseUrl}/v1/trains/between/${encodeURIComponent(
        upperFrom
      )}/${encodeURIComponent(upperTo)}?date=${encodeURIComponent(isoDate)}`;
      const json = await fetchJsonWithTimeout(url, {
        'x-api-key': cfg.apiKey,
        Authorization: `Bearer ${cfg.apiKey}`,
      });
      rawList = Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json?.data?.trains)
        ? json.data.trains
        : Array.isArray(json?.trains)
        ? json.trains
        : [];
    }

    // Prefer premium/express trains first and avoid flooding with slow local EMUs when express trains exist
    const allNormalized = rawList
      .map((item) => normalizeTrainRecord(item, upperFrom, upperTo))
      .filter(Boolean);
    const expressFirst = [
      ...allNormalized.filter((t) => !['EMU', 'MEMU'].some((k) => t.trainName.toUpperCase().includes(k))),
      ...allNormalized.filter((t) => ['EMU', 'MEMU'].some((k) => t.trainName.toUpperCase().includes(k))),
    ];
    const normalized = expressFirst.slice(0, 12);

    if (normalized.length === 0) {
      throw new Error('Upstream provider returned 0 trains for this corridor');
    }

    const result = {
      trains: normalized,
      source: 'live_api',
      providerLabel: cfg.label,
    };
    setCached(cacheKey, result, CACHE_TTL_SEARCH_MS);
    return result;
  } catch (err) {
    return {
      trains: null,
      source: 'simulated_fallback',
      providerLabel: `${cfg.label} unavailable — using fallback`,
      error: err.message,
    };
  }
}

/**
 * Fetch real-time running status / live position for a specific train number.
 * Returns normalized live patch or null when unconfigured / upstream fails.
 */
async function fetchLiveTrainStatus(trainNumber) {
  const cfg = getRailApiConfig();
  if (!cfg.configured || !/^\d{4,5}$/.test(String(trainNumber || ''))) {
    return null;
  }

  const cacheKey = `live:${cfg.provider}:${trainNumber}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  try {
    let payload = null;
    if (cfg.provider === 'rapidapi') {
      const url = `https://${cfg.host}/api/v1/getTrainLiveStatus?trainNo=${encodeURIComponent(
        trainNumber
      )}&startDay=0`;
      const json = await fetchJsonWithTimeout(url, {
        'x-rapidapi-key': cfg.apiKey,
        'x-rapidapi-host': cfg.host,
      });
      payload = json?.data || json;
    } else if (cfg.provider === 'railradar') {
      const url = `${cfg.baseUrl}/v1/trains/${encodeURIComponent(trainNumber)}/live`;
      const json = await fetchJsonWithTimeout(url, {
        'x-api-key': cfg.apiKey,
        Authorization: `Bearer ${cfg.apiKey}`,
      });
      payload = json?.data || json;
    }

    if (!payload) return null;

    // RailRadar rich schema: payload.currentLocation, payload.previousHalt, payload.nextHalt, payload.route, payload.train
    const curLoc = payload.currentLocation || {};
    const trainMeta = payload.train || {};
    const prevHalt = payload.previousHalt || {};
    const nextHalt = payload.nextHalt || {};

    const currentCode = String(
      curLoc.stationCode ||
        payload.current_station_code ||
        payload.currentStationCode ||
        payload.current_station?.code ||
        prevHalt.stationCode ||
        ''
    ).toUpperCase();

    const coords = currentCode
      ? getStationCoords(currentCode)
      : prevHalt.stationCode
      ? getStationCoords(prevHalt.stationCode)
      : null;

    // Interpolate GPS coordinates between previousHalt and nextHalt when RailRadar gives segmentProgress
    let lat = Number(curLoc.lat || payload.lat || payload.latitude) || null;
    let lng = Number(curLoc.lng || payload.lng || payload.longitude) || null;
    if ((!lat || !lng) && prevHalt.stationCode && nextHalt.stationCode) {
      const p1 = getStationCoords(prevHalt.stationCode);
      const p2 = getStationCoords(nextHalt.stationCode);
      const totalSegDist = Math.max(1, Number(nextHalt.distance || 0) - Number(prevHalt.distance || 0));
      const curDist = Number(curLoc.distanceFromOriginKm || prevHalt.distance || 0);
      const frac = Math.min(1, Math.max(0, (curDist - Number(prevHalt.distance || 0)) / totalSegDist));
      if (p1 && p2) {
        lat = Number((p1.lat + (p2.lat - p1.lat) * frac).toFixed(5));
        lng = Number((p1.lng + (p2.lng - p1.lng) * frac).toFixed(5));
      }
    }
    if ((!lat || !lng) && coords && coords.lat !== 22.9734) {
      lat = coords.lat;
      lng = coords.lng;
    }

    const delayMinutes = Math.max(
      0,
      Number(payload.delayMinutes ?? curLoc.delayMinutes ?? payload.delay ?? payload.late_mins ?? 0) || 0
    );

    const routeHalts = Array.isArray(payload.route)
      ? payload.route
          .filter((r) => r.isHalt)
          .map((r) => ({
            code: String(r.stationCode || '').toUpperCase(),
            name: r.stationName || r.stationCode,
            lat: getStationCoords(r.stationCode).lat,
            lng: getStationCoords(r.stationCode).lng,
            eta: r.actualArrival || r.actualDeparture || r.scheduledArrival || r.scheduledDeparture || payload.lastUpdatedAt || new Date().toISOString(),
            status: r.status === 'departed' ? 'PASSED' : r.stationCode === curLoc.stationCode ? 'CURRENT' : 'UPCOMING',
            distanceKm: Math.round(Number(r.distance || 0)),
            platform: String(r.platform || '1'),
          }))
      : null;

    const currentName = curLoc.stationName || payload.current_station_name || coords?.name || null;
    const distanceCoveredKm =
      curLoc.distanceFromOriginKm !== undefined ? Math.round(Number(curLoc.distanceFromOriginKm)) : null;
    const totalDistKm = trainMeta.distance ? Math.round(Number(trainMeta.distance)) : null;

    let liveMessage = String(
      payload.new_message ||
        payload.status_note ||
        payload.statusMessage ||
        payload.current_location_info?.[0]?.label ||
        ''
    ).trim();

    if (!liveMessage && currentName) {
      const delayTxt = delayMinutes > 0 ? `Running ${delayMinutes} min late` : 'Running on time';
      const nextTxt = nextHalt.stationName ? ` · Next halt: ${nextHalt.stationName} (${nextHalt.stationCode})` : '';
      const distTxt = distanceCoveredKm && totalDistKm ? ` · ${distanceCoveredKm}/${totalDistKm} km` : '';
      liveMessage = `LIVE: ${curLoc.status === 'departed' ? 'Crossed' : 'At'} ${currentName} (${currentCode}) · ${delayTxt}${nextTxt}${distTxt}`;
    }

    const activeRouteStop = Array.isArray(payload.route)
      ? payload.route.find((r) => r.stationCode === (nextHalt.stationCode || currentCode))
      : null;

    const parsed = {
      source: 'live_api',
      providerLabel: cfg.label,
      isLive: Boolean(payload.isLive ?? true),
      status: payload.status || 'running',
      delayMinutes,
      currentStation: currentCode || null,
      currentStationName: currentName,
      nextStation: nextHalt.stationCode || null,
      nextStationName: nextHalt.stationName || null,
      heading: typeof curLoc.bearingDegrees === 'number' ? Math.round(curLoc.bearingDegrees) : null,
      speedKmph: typeof trainMeta.avgSpeed === 'number' ? Math.round(trainMeta.avgSpeed) : null,
      distanceCoveredKm,
      distanceKm: totalDistKm,
      progressPercent:
        distanceCoveredKm !== null && totalDistKm && totalDistKm > 0
          ? Math.min(100, Math.round((distanceCoveredKm / totalDistKm) * 100))
          : null,
      lat,
      lng,
      platform: activeRouteStop?.platform ? String(activeRouteStop.platform) : payload.platform ? String(payload.platform) : null,
      coachPosition: trainMeta.coachPosition || null,
      stopTimeline: routeHalts && routeHalts.length >= 2 ? routeHalts : null,
      lastUpdatedAt: payload.lastUpdatedAt || new Date().toISOString(),
      liveMessage: liveMessage || null,
    };

    setCached(cacheKey, parsed, CACHE_TTL_LIVE_MS);
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Fetch real itemized ticket fare from RailRadar `/v1/trains/{number}/fare`.
 * Automatically activates when the account has a Developer/Growth/Scale subscription;
 * gracefully returns { planUpgradeRequired: true } on Free tier HTTP 403.
 */
async function fetchLiveTrainFare({ trainNumber, origin, destination, travelDate, classCode, quotaCode = 'GN' }) {
  const cfg = getRailApiConfig();
  if (!cfg.configured || cfg.provider !== 'railradar') return null;
  if (Date.now() < railRadarPlanLockedUntil) {
    return { planUpgradeRequired: true };
  }

  const isoDate = String(travelDate).slice(0, 10);
  const key = `fare:${trainNumber}:${origin}:${destination}:${isoDate}:${classCode}:${quotaCode}`;
  const hit = getCached(key);
  if (hit) return hit;

  try {
    const url = `${cfg.baseUrl}/v1/trains/${encodeURIComponent(
      trainNumber
    )}/fare?source=${encodeURIComponent(origin)}&destination=${encodeURIComponent(
      destination
    )}&journeyDate=${encodeURIComponent(isoDate)}&classCode=${encodeURIComponent(
      classCode
    )}&quotaCode=${encodeURIComponent(quotaCode)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(url, {
      headers: { 'x-api-key': cfg.apiKey, Authorization: `Bearer ${cfg.apiKey}` },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 403) {
      const errJson = await res.json().catch(() => null);
      if (errJson?.error?.code === 'PLAN_UPGRADE_REQUIRED') {
        railRadarPlanLockedUntil = Date.now() + CACHE_TTL_UPGRADE_BLOCK_MS;
        return { planUpgradeRequired: true };
      }
      return null;
    }
    if (!res.ok) return null;

    const json = await res.json();
    const d = json?.data || json;
    const totalFare = Number(d?.totalFare || d?.fare?.total || d?.netFare || d?.total || 0);
    if (!Number.isFinite(totalFare) || totalFare <= 0) return null;

    const result = { source: 'live_api', fareAmount: Math.round(totalFare), breakdown: d };
    setCached(key, result, CACHE_TTL_FARE_MS);
    return result;
  } catch {
    return null;
  }
}

/**
 * Fetch real seat availability (`AVL`/`RAC`/`WL`) from RailRadar `/v1/trains/{number}/seats`.
 * Automatically activates when the account has a Developer/Growth/Scale subscription;
 * gracefully returns { planUpgradeRequired: true } on Free tier HTTP 403.
 */
async function fetchLiveSeatAvailability({ trainNumber, origin, destination, travelDate, classCode, quotaCode = 'GN' }) {
  const cfg = getRailApiConfig();
  if (!cfg.configured || cfg.provider !== 'railradar') return null;
  if (Date.now() < railRadarPlanLockedUntil) {
    return { planUpgradeRequired: true };
  }

  const isoDate = String(travelDate).slice(0, 10);
  const key = `seats:${trainNumber}:${origin}:${destination}:${isoDate}:${classCode}:${quotaCode}`;
  const hit = getCached(key);
  if (hit) return hit;

  try {
    const url = `${cfg.baseUrl}/v1/trains/${encodeURIComponent(
      trainNumber
    )}/seats?source=${encodeURIComponent(origin)}&destination=${encodeURIComponent(
      destination
    )}&journeyDate=${encodeURIComponent(isoDate)}&classCode=${encodeURIComponent(
      classCode
    )}&quotaCode=${encodeURIComponent(quotaCode)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const res = await fetch(url, {
      headers: { 'x-api-key': cfg.apiKey, Authorization: `Bearer ${cfg.apiKey}` },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 403) {
      const errJson = await res.json().catch(() => null);
      if (errJson?.error?.code === 'PLAN_UPGRADE_REQUIRED') {
        railRadarPlanLockedUntil = Date.now() + CACHE_TTL_UPGRADE_BLOCK_MS;
        return { planUpgradeRequired: true };
      }
      return null;
    }
    if (!res.ok) return null;

    const json = await res.json();
    const d = json?.data || json;
    const rawStatus = String(d?.availability || d?.status || d?.currentStatus || '').trim();
    if (!rawStatus) return null;

    const upper = rawStatus.toUpperCase();
    const status = upper.includes('AVL') || upper.includes('AVAILABLE')
      ? 'AVL'
      : upper.includes('RAC')
      ? 'RAC'
      : 'WL';
    const numMatch = rawStatus.match(/(\d+)/);
    const seatsLeft = status === 'AVL' && numMatch ? Number(numMatch[1]) : 0;
    const tone = status === 'AVL' ? 'available' : status === 'RAC' ? 'rac' : 'waitlist';

    const result = {
      source: 'live_api',
      status,
      label: rawStatus,
      seatsLeft,
      confirmProbability: Number(d?.confirmProbability || (status === 'AVL' ? 99 : status === 'RAC' ? 88 : 65)),
      tone,
    };
    setCached(key, result, CACHE_TTL_SEATS_MS);
    return result;
  } catch {
    return null;
  }
}

module.exports = {
  getRailApiConfig,
  fetchLiveTrainsBetweenStations,
  fetchLiveTrainStatus,
  fetchLiveTrainFare,
  fetchLiveSeatAvailability,
};
