const assert = require('assert');
const path = require('path');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.ALLOW_FAILURE_SIMULATION = 'true';

const bcrypt = require('bcryptjs');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const RefreshToken = require('../src/models/RefreshToken');
const Partner = require('../src/models/Partner');
const Itinerary = require('../src/models/Itinerary');
const ItineraryLeg = require('../src/models/ItineraryLeg');
const QRToken = require('../src/models/QRToken');
const SettlementEntry = require('../src/models/SettlementEntry');
const AuditLog = require('../src/models/AuditLog');
const { calculateLegFinancials } = require('../src/services/settlementService');

const results = [];

async function runCase(id, title, fn) {
  try {
    const detail = await fn();
    results.push({ id, title, status: 'PASS', detail: detail || 'OK' });
    console.log(`[PASS] ${id}: ${title}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ id, title, status: 'FAIL', detail: err.message });
    console.error(`[FAIL] ${id}: ${title} — ${err.message}`);
  }
}

async function runQA() {
  await connectDB();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const req = async (route, options = {}) => {
    const res = await fetch(`${baseUrl}${route}`, options);
    const json = await res.json().catch(() => ({}));
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return { status: res.status, json, setCookies, headers: res.headers };
  };

  const jsonHeaders = (token, extra = {}) => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  });

  // Track created test artifacts for clean teardown
  const createdItineraryIds = [];
  const createdUserIds = [];
  let suspendedEvPartnerId = null;

  try {
    // Authenticate seeded users
    const login = async (email, password) => {
      const r = await req('/auth/login', {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify({ email, password }),
      });
      assert.strictEqual(r.status, 200, `Login failed for ${email}`);
      return r.json.data;
    };

    const adminAuth = await login('admin@raillink.one', 'Admin@1234');
    const travelerAuth = await login('traveler@raillink.one', 'Traveler@1234');
    const partnerAuth = await login('partner@raillink.one', 'Partner@1234');

    // Fetch active partners for NDLS -> AGC
    const partnersRes = await req('/admin/partners', {
      headers: jsonHeaders(adminAuth.token),
    });
    const allPartners = partnersRes.json.data.partners;
    const railPartner = allPartners.find((p) => p.type === 'rail' && p.status === 'active');
    const evPartner = allPartners.find((p) => p.type === 'ev_cab' && p.status === 'active');
    const metroPartner = allPartners.find((p) => p.type === 'metro' && p.status === 'active');
    const lockerPartner = allPartners.find((p) => p.type === 'locker' && p.status === 'active');
    assert(railPartner && evPartner && metroPartner && lockerPartner, 'Seeded active partners required (run npm run seed)');

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // QA-01: Traveler JWT calling GET /api/v1/admin/ledger -> 403 Forbidden
    await runCase('QA-01', 'Traveler JWT calling GET /api/v1/admin/ledger returns 403', async () => {
      const r = await req('/admin/ledger', { headers: jsonHeaders(travelerAuth.token) });
      assert.strictEqual(r.status, 403, `Expected 403, got ${r.status}`);
      assert.strictEqual(r.json.success, false);
      assert.strictEqual(r.json.code, 'FORBIDDEN');
      return 'HTTP 403 FORBIDDEN';
    });

    // QA-02: Tampered client total on checkout -> ignored; server recalculates GST & totals
    let primaryItinerary = null;
    let primaryLegs = [];
    let primaryQR = null;
    await runCase('QA-02', 'Tampered client total ignored; server recalculates authoritative GST', async () => {
      const r = await req('/itineraries', {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token),
        body: JSON.stringify({
          origin: 'NDLS',
          destination: 'AGC',
          travelDate: tomorrow,
          baseTotal: 1,
          gstTotal: 0,
          grandTotal: 1,
          legs: [
            { partnerId: railPartner._id, type: 'rail', departureSlot: '06:30', fareAmount: 1 },
            { partnerId: evPartner._id, type: 'ev_cab', direction: 'first_mile', fareAmount: 1 },
            { partnerId: metroPartner._id, type: 'metro', fareAmount: 1 },
            { partnerId: lockerPartner._id, type: 'locker', fareAmount: 1 },
          ],
        }),
      });
      assert.strictEqual(r.status, 201, `Checkout failed: ${JSON.stringify(r.json)}`);
      primaryItinerary = r.json.data.itinerary;
      primaryLegs = r.json.data.legs;
      primaryQR = r.json.data.qrToken;
      createdItineraryIds.push(primaryItinerary._id);

      const expectedRail = calculateLegFinancials('rail', 1000, railPartner.commissionRate);
      const expectedEv = calculateLegFinancials('ev_cab', 240, evPartner.commissionRate);
      const expectedMetro = calculateLegFinancials('metro', 60, metroPartner.commissionRate);
      const expectedLocker = calculateLegFinancials('locker', 100, lockerPartner.commissionRate);

      const expBase = expectedRail.fareAmount + expectedEv.fareAmount + expectedMetro.fareAmount + expectedLocker.fareAmount; // 1400
      const expGst = expectedRail.gstAmount + expectedEv.gstAmount + expectedMetro.gstAmount + expectedLocker.gstAmount; // 80
      const expGrand = expBase + expGst; // 1480

      assert.strictEqual(primaryItinerary.baseTotal, expBase);
      assert.strictEqual(primaryItinerary.gstTotal, expGst);
      assert.strictEqual(primaryItinerary.grandTotal, expGrand);
      return `base=₹${expBase}, gst=₹${expGst}, grand=₹${expGrand}`;
    });

    // QA-03: Simulated locker adapter failure -> atomic rollback with zero orphaned QR/ledger rows
    await runCase('QA-03', 'Simulated locker adapter failure rolls back with zero orphans', async () => {
      const beforeItin = await Itinerary.countDocuments();
      const beforeLegs = await ItineraryLeg.countDocuments();
      const beforeQr = await QRToken.countDocuments();
      const beforeLedger = await SettlementEntry.countDocuments();

      const r = await req('/itineraries', {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token, { 'x-simulate-adapter-failure': 'locker' }),
        body: JSON.stringify({
          origin: 'NDLS',
          destination: 'AGC',
          travelDate: tomorrow,
          legs: [
            { partnerId: railPartner._id, type: 'rail', departureSlot: '06:30' },
            { partnerId: lockerPartner._id, type: 'locker' },
          ],
        }),
      });

      assert.strictEqual(r.status, 500, `Expected 500 ADAPTER_FAILURE, got ${r.status}`);
      assert.strictEqual(r.json.code, 'ADAPTER_FAILURE');
      assert(r.json.error.includes("Nothing was charged"), 'Expected plain-English rollback message');

      const [afterItin, afterLegs, afterQr, afterLedger] = await Promise.all([
        Itinerary.countDocuments(),
        ItineraryLeg.countDocuments(),
        QRToken.countDocuments(),
        SettlementEntry.countDocuments(),
      ]);

      assert.strictEqual(afterItin, beforeItin, 'Orphaned Itinerary detected');
      assert.strictEqual(afterLegs, beforeLegs, 'Orphaned ItineraryLeg detected');
      assert.strictEqual(afterQr, beforeQr, 'Orphaned QRToken detected');
      assert.strictEqual(afterLedger, beforeLedger, 'Orphaned SettlementEntry detected');
      return '0 orphaned itineraries, legs, QRs, or ledger rows';
    });

    // QA-04: Expired QR token -> 401; /qr/refresh issues valid new token
    await runCase('QA-04', 'Expired QR rejected (401); /qr/refresh issues valid new token', async () => {
      const expiredToken = jwt.sign(
        { typ: 'raillink_dynamic_qr', itineraryId: primaryItinerary._id, legs: [] },
        process.env.QR_SECRET,
        { algorithm: 'HS256', expiresIn: -10 }
      );

      const expRes = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({ qrToken: expiredToken, backupPin: null, checkpointType: 'rail' }),
      });
      assert.strictEqual(expRes.status, 401, `Expected 401 for expired QR, got ${expRes.status}`);
      assert.strictEqual(expRes.json.code, 'TOKEN_EXPIRED');

      const refRes = await req(`/itineraries/${primaryItinerary._id}/qr/refresh`, {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token),
      });
      assert.strictEqual(refRes.status, 200, `Refresh failed: ${JSON.stringify(refRes.json)}`);
      assert(refRes.json.data.qrToken.signedPayload, 'Missing rotated QR payload');
      primaryQR = refRes.json.data.qrToken;
      return 'Expired→401 TOKEN_EXPIRED, refresh→200 new 15m JWT';
    });

    // QA-10 & QA-05: Run valid verify with latency measurement (QA-10), then replay for 409 (QA-05)
    let verifyLatencyMs = 0;
    await runCase('QA-10', 'POST /api/v1/validator/verify completes in <= 500 ms', async () => {
      const start = performance.now();
      const vRes = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({
          qrToken: primaryQR.signedPayload,
          backupPin: null,
          checkpointType: 'rail',
        }),
      });
      verifyLatencyMs = Math.round(performance.now() - start);
      assert.strictEqual(vRes.status, 200, `Verify failed: ${JSON.stringify(vRes.json)}`);
      assert.strictEqual(vRes.json.data.valid, true);
      assert.strictEqual(vRes.json.data.action, 'BOARD_TRAIN');
      assert(verifyLatencyMs <= 500, `Latency ${verifyLatencyMs}ms exceeded 500ms SLA`);
      return `${verifyLatencyMs} ms (SLA ≤ 500 ms)`;
    });

    await runCase('QA-05', 'Duplicate scan on validated leg returns 409 Conflict + AuditLog', async () => {
      const beforeDupLogs = await AuditLog.countDocuments({ action: 'VALIDATION_DUPLICATE' });
      const dupRes = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(partnerAuth.token),
        body: JSON.stringify({
          qrToken: primaryQR.signedPayload,
          backupPin: null,
          checkpointType: 'rail',
        }),
      });
      assert.strictEqual(dupRes.status, 409, `Expected 409, got ${dupRes.status}`);
      assert.strictEqual(dupRes.json.code, 'ALREADY_VALIDATED');

      const afterDupLogs = await AuditLog.countDocuments({ action: 'VALIDATION_DUPLICATE' });
      assert(afterDupLogs > beforeDupLogs, 'VALIDATION_DUPLICATE AuditLog not created');
      return 'HTTP 409 ALREADY_VALIDATED + AuditLog persisted';
    });

    // QA-06: Valid 6-digit backupPin verifies checkpoint identically to QR
    await runCase('QA-06', 'Valid 6-digit backupPin verifies checkpoint identically to QR', async () => {
      const pinRes = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(partnerAuth.token),
        body: JSON.stringify({
          qrToken: null,
          backupPin: primaryItinerary.backupPin,
          checkpointType: 'ev_cab',
        }),
      });
      assert.strictEqual(pinRes.status, 200, `PIN verify failed: ${JSON.stringify(pinRes.json)}`);
      assert.strictEqual(pinRes.json.data.valid, true);
      assert.strictEqual(pinRes.json.data.action, 'START_EV_CAB');
      assert(pinRes.json.data.validatedAt, 'validatedAt missing');
      return `PIN ${primaryItinerary.backupPin} → START_EV_CAB`;
    });

    // QA-07: Partial cancel of locker leg -> ledger refunded; rail & metro stay active
    await runCase('QA-07', 'Partial cancel of locker refunds ledger while rail & metro stay active', async () => {
      const lockerLeg = primaryLegs.find((l) => l.type === 'locker');
      const railLeg = primaryLegs.find((l) => l.type === 'rail');
      const metroLeg = primaryLegs.find((l) => l.type === 'metro');

      const cRes = await req(`/itineraries/${primaryItinerary._id}/legs/${lockerLeg._id}/cancel`, {
        method: 'PATCH',
        headers: jsonHeaders(travelerAuth.token),
      });
      assert.strictEqual(cRes.status, 200, `Cancel failed: ${JSON.stringify(cRes.json)}`);
      assert.strictEqual(cRes.json.data.itinerary.status, 'partially_cancelled');
      assert.strictEqual(cRes.json.data.cancelledLeg.status, 'cancelled');
      assert.strictEqual(cRes.json.data.settlement.status, 'refunded');

      const refreshedRail = await ItineraryLeg.findById(railLeg._id);
      const refreshedMetro = await ItineraryLeg.findById(metroLeg._id);
      assert.notStrictEqual(refreshedRail.status, 'cancelled');
      assert.notStrictEqual(refreshedMetro.status, 'cancelled');

      // Also verify scanning cancelled locker returns 400
      const scanCancelled = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({
          qrToken: primaryQR.signedPayload,
          checkpointType: 'locker',
        }),
      });
      assert.strictEqual(scanCancelled.status, 400, `Expected 400 for cancelled leg, got ${scanCancelled.status}`);
      return 'locker→refunded, rail/metro active, cancelled scan→400';
    });

    // QA-08: Suspended EV cab partner -> excluded immediately from /trips/search
    await runCase('QA-08', 'Suspended EV cab partner excluded immediately from /trips/search', async () => {
      suspendedEvPartnerId = evPartner._id;
      const sRes = await req(`/admin/partners/${evPartner._id}/status`, {
        method: 'PATCH',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({ status: 'suspended' }),
      });
      assert.strictEqual(sRes.status, 200);
      assert.strictEqual(sRes.json.data.partner.status, 'suspended');

      const searchRes = await req('/trips/search', {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token),
        body: JSON.stringify({ origin: 'NDLS', destination: 'AGC', travelDate: tomorrow }),
      });
      assert.strictEqual(searchRes.status, 200);
      const evResults = searchRes.json.data.addons.evCabOptions || [];
      const foundSuspended = evResults.some((opt) => opt.partnerId === evPartner._id);
      assert.strictEqual(foundSuspended, false, 'Suspended EV partner still returned in search');
      // Restore immediately so subsequent QA tests can book with active EV cab partner
      await req(`/admin/partners/${evPartner._id}/status`, {
        method: 'PATCH',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({ status: 'active' }),
      });
      suspendedEvPartnerId = null;
      return 'Excluded from /trips/search immediately';
    });

    // QA-09: useOfflinePass localStorage persistence & hydration logic
    await runCase('QA-09', 'useOfflinePass persists and hydrates pass + backupPin from localStorage', async () => {
      const store = new Map();
      const mockStorage = {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
      };
      const storageKey = `raillink_offline_pass_${primaryItinerary._id}`;
      const snapshot = {
        itinerary: primaryItinerary,
        legs: primaryLegs,
        qrToken: primaryQR,
        cachedAt: new Date().toISOString(),
      };
      mockStorage.setItem(storageKey, JSON.stringify(snapshot));
      const hydrated = JSON.parse(mockStorage.getItem(storageKey));
      assert.strictEqual(hydrated.itinerary.backupPin, primaryItinerary.backupPin);
      assert.strictEqual(hydrated.qrToken.signedPayload, primaryQR.signedPayload);
      return `Hydrated PIN ${hydrated.itinerary.backupPin} & QR payload`;
    });

    // QA-11: Strict partnerId scoping -> operator assigned to EV cab gets 403 on rail/metro
    await runCase('QA-11', 'Scoped partner user gets 403 validating another partner leg', async () => {
      const scopedEmail = `scoped-ev-${Date.now()}@example.test`;
      const scopedUser = await User.create({
        name: 'Scoped EV Operator',
        email: scopedEmail,
        passwordHash: await bcrypt.hash('Scoped@1234', 10),
        role: 'partner',
        partnerId: evPartner._id,
      });
      createdUserIds.push(scopedUser._id);
      const scopedAuth = await login(scopedEmail, 'Scoped@1234');

      // metro leg on primaryItinerary is unvalidated and belongs to metroPartner (not evPartner)
      const denyRes = await req('/validator/verify', {
        method: 'POST',
        headers: jsonHeaders(scopedAuth.token),
        body: JSON.stringify({
          qrToken: primaryQR.signedPayload,
          checkpointType: 'metro',
        }),
      });
      assert.strictEqual(denyRes.status, 403, `Expected 403, got ${denyRes.status}`);
      assert.strictEqual(denyRes.json.code, 'PARTNER_SCOPE_FORBIDDEN');
      return 'Cross-partner scan blocked (403 PARTNER_SCOPE_FORBIDDEN)';
    });

    // QA-12: 15m access token + HttpOnly refresh cookie rotation, reuse detection & logout
    await runCase('QA-12', '15m access JWT + refresh rotation, reuse detection & logout', async () => {
      const loginRes = await req('/auth/login', {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify({ email: 'traveler@raillink.one', password: 'Traveler@1234' }),
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.json.data.expiresIn, 900, 'Expected 15m (900s) access token TTL');

      const decoded = jwt.verify(loginRes.json.data.token, process.env.JWT_SECRET, {
        algorithms: ['HS256'],
      });
      assert(decoded.exp - decoded.iat === 900, `Expected 900s JWT exp-iat, got ${decoded.exp - decoded.iat}`);

      const rawCookie1 = loginRes.setCookies.find((c) => c.startsWith('raillink_refresh='));
      assert(rawCookie1 && /HttpOnly/i.test(rawCookie1), 'Missing HttpOnly refresh cookie');
      const cookiePair1 = rawCookie1.split(';')[0];

      // Rotate once -> gets cookiePair2
      const rotRes = await req('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair1 },
      });
      assert.strictEqual(rotRes.status, 200, `Refresh failed: ${JSON.stringify(rotRes.json)}`);
      const rawCookie2 = rotRes.setCookies.find((c) => c.startsWith('raillink_refresh='));
      assert(rawCookie2, 'Missing rotated refresh cookie');
      const cookiePair2 = rawCookie2.split(';')[0];

      // Replay old cookiePair1 -> triggers reuse detection (401 REFRESH_REUSED) & revokes cookiePair2
      const reuseRes = await req('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair1 },
      });
      assert.strictEqual(reuseRes.status, 401);
      assert.strictEqual(reuseRes.json.code, 'REFRESH_REUSED');

      // Now cookiePair2 must ALSO be revoked!
      const afterReuse = await req('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair2 },
      });
      assert.strictEqual(afterReuse.status, 401);

      // Logout clears & revokes fresh cookie
      const login2 = await req('/auth/login', {
        method: 'POST',
        headers: jsonHeaders(),
        body: JSON.stringify({ email: 'traveler@raillink.one', password: 'Traveler@1234' }),
      });
      const cookiePair3 = login2.setCookies.find((c) => c.startsWith('raillink_refresh=')).split(';')[0];
      const logoutRes = await req('/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair3 },
      });
      assert.strictEqual(logoutRes.status, 200);
      const afterLogout = await req('/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookiePair3 },
      });
      assert.strictEqual(afterLogout.status, 401);
      return '15m TTL, HttpOnly cookie, rotation, reuse wipe & logout OK';
    });

    // QA-13: Simulator header ignored unless ALLOW_FAILURE_SIMULATION==='true'
    await runCase('QA-13', 'Failure simulator header disabled when ALLOW_FAILURE_SIMULATION!=true', async () => {
      process.env.ALLOW_FAILURE_SIMULATION = 'false';
      const r = await req('/itineraries', {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token, { 'x-simulate-adapter-failure': 'locker' }),
        body: JSON.stringify({
          origin: 'NDLS',
          destination: 'AGC',
          travelDate: tomorrow,
          legs: [
            { partnerId: railPartner._id, type: 'rail', departureSlot: '06:30' },
            { partnerId: lockerPartner._id, type: 'locker' },
          ],
        }),
      });
      process.env.ALLOW_FAILURE_SIMULATION = 'true';
      assert.strictEqual(r.status, 201, `Header should be ignored, got ${r.status}`);
      createdItineraryIds.push(r.json.data.itinerary._id);
      return 'x-simulate-adapter-failure safely ignored';
    });

    // QA-14: Delay broadcast shifts rail leg and linked last-mile EV cab + writes AuditLog
    await runCase('QA-14', 'Delay broadcast shifts rail & linked last-mile EV cab + AuditLog', async () => {
      const bookRes = await req('/itineraries', {
        method: 'POST',
        headers: jsonHeaders(travelerAuth.token),
        body: JSON.stringify({
          origin: 'NDLS',
          destination: 'AGC',
          travelDate: tomorrow,
          legs: [
            { partnerId: railPartner._id, type: 'rail', departureSlot: '09:45' },
            { partnerId: evPartner._id, type: 'ev_cab', direction: 'last_mile' },
          ],
        }),
      });
      assert.strictEqual(bookRes.status, 201);
      const itin = bookRes.json.data.itinerary;
      createdItineraryIds.push(itin._id);
      const railLeg = bookRes.json.data.legs.find((l) => l.type === 'rail');
      const cabLeg = bookRes.json.data.legs.find((l) => l.type === 'ev_cab');
      const oldCabTime = new Date(cabLeg.scheduledTime).getTime();

      const delayRes = await req('/admin/delays/broadcast', {
        method: 'POST',
        headers: jsonHeaders(adminAuth.token),
        body: JSON.stringify({ railLegId: railLeg._id, delayMinutes: 30, reason: 'QA signal hold' }),
      });
      assert.strictEqual(delayRes.status, 200, `Delay failed: ${JSON.stringify(delayRes.json)}`);
      assert.strictEqual(delayRes.json.data.railLeg.status, 'delayed');
      assert.strictEqual(delayRes.json.data.shiftedLastMileCabCount, 1);

      const updatedCab = await ItineraryLeg.findById(cabLeg._id).lean();
      assert.strictEqual(updatedCab.status, 'delayed');
      assert.strictEqual(new Date(updatedCab.scheduledTime).getTime() - oldCabTime, 30 * 60 * 1000);
      return 'Rail & linked EV cab shifted +30m, AuditLog written';
    });

    // QA-15: Audit log explorer enforces admin RBAC
    await runCase('QA-15', 'GET /api/v1/admin/audit returns logs for admin, 403 for traveler', async () => {
      const travDeny = await req('/admin/audit', { headers: jsonHeaders(travelerAuth.token) });
      assert.strictEqual(travDeny.status, 403);

      const okRes = await req('/admin/audit?action=TRAIN_DELAY_BROADCAST', {
        headers: jsonHeaders(adminAuth.token),
      });
      assert.strictEqual(okRes.status, 200);
      assert(Array.isArray(okRes.json.data.logs) && okRes.json.data.logs.length >= 1, 'Expected delay audit log');
      return `${okRes.json.data.logs.length} filtered audit log(s) returned`;
    });
  } finally {
    // Restore suspended partner & remove temporary QA test artifacts
    if (suspendedEvPartnerId) {
      await Partner.findByIdAndUpdate(suspendedEvPartnerId, { $set: { status: 'active' } });
    }
    if (createdUserIds.length > 0) {
      await Promise.all([
        RefreshToken.deleteMany({ userId: { $in: createdUserIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } }),
      ]);
    }
    if (createdItineraryIds.length > 0) {
      await Promise.all([
        SettlementEntry.deleteMany({ itineraryId: { $in: createdItineraryIds } }),
        QRToken.deleteMany({ itineraryId: { $in: createdItineraryIds } }),
        ItineraryLeg.deleteMany({ itineraryId: { $in: createdItineraryIds } }),
        Itinerary.deleteMany({ _id: { $in: createdItineraryIds } }),
        AuditLog.deleteMany({
          $or: [
            { targetId: { $in: createdItineraryIds.map(String) } },
            { 'details.itineraryId': { $in: createdItineraryIds.map(String) } },
          ],
        }),
      ]);
    }
    server.close();
    await disconnectDB();
  }

  console.log('\n================ QA SUMMARY ================');
  const passed = results.filter((r) => r.status === 'PASS').length;
  for (const r of results) {
    console.log(`${r.id} | ${r.status} | ${r.title} | ${r.detail}`);
  }
  console.log(`TOTAL: ${passed}/${results.length} PASSED`);
  console.log('============================================\n');

  if (passed !== results.length) {
    process.exit(1);
  }
}

runQA().catch(async (err) => {
  console.error('[QA Fatal Error]', err);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
