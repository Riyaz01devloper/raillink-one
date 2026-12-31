const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('./config/db');
const User = require('./models/User');
const Partner = require('./models/Partner');
const Itinerary = require('./models/Itinerary');
const ItineraryLeg = require('./models/ItineraryLeg');
const QRToken = require('./models/QRToken');
const SettlementEntry = require('./models/SettlementEntry');
const AuditLog = require('./models/AuditLog');
const { calculateLegFinancials, summarizeTotals } = require('./services/settlementService');
const { createQRToken } = require('./services/qrService');
const { bookRail } = require('./services/adapters/railAdapter');
const { bookEvCab } = require('./services/adapters/evCabAdapter');
const { bookMetro } = require('./services/adapters/metroAdapter');
const { bookLocker } = require('./services/adapters/lockerAdapter');

async function upsertUser({ name, email, password, role }) {
  const passwordHash = await bcrypt.hash(password, 10);
  return User.findOneAndUpdate(
    { email: email.toLowerCase() },
    { $set: { name, passwordHash, role } },
    { upsert: true, returnDocument: 'after' }
  );
}

async function upsertPartner({ name, type, stationCodes, commissionRate, status = 'active' }) {
  return Partner.findOneAndUpdate(
    { name, type },
    { $set: { stationCodes, commissionRate, status } },
    { upsert: true, returnDocument: 'after' }
  );
}

async function seed() {
  const info = await connectDB();
  console.log(`[Seed] Connected to MongoDB (${info.name})`);

  // Ensure users exist idempotently
  const [admin, traveler, partnerUser] = await Promise.all([
    upsertUser({
      name: 'Transit Authority Admin',
      email: 'admin@raillink.one',
      password: 'Admin@1234',
      role: 'admin',
    }),
    upsertUser({
      name: 'Aarav Sharma',
      email: 'traveler@raillink.one',
      password: 'Traveler@1234',
      role: 'traveler',
    }),
    upsertUser({
      name: 'Station Partner Validator',
      email: 'partner@raillink.one',
      password: 'Partner@1234',
      role: 'partner',
    }),
  ]);

  // Ensure active partners exist across all 4 modes for major real-world Indian rail & metro hubs
  const allHubs = ['NDLS', 'AGC', 'JAI', 'BPL', 'LKO', 'CNB', 'VNS', 'MMCT', 'PUNE', 'ADI', 'SBC', 'MAS', 'HYB', 'HWH'];
  const [railPartner, evPartner, metroPartner, lockerPartner] = await Promise.all([
    upsertPartner({
      name: 'Gatimaan Rapid Rail',
      type: 'rail',
      stationCodes: allHubs,
      commissionRate: 0.02,
      status: 'active',
    }),
    upsertPartner({
      name: 'VoltGo EV Mobility',
      type: 'ev_cab',
      stationCodes: allHubs,
      commissionRate: 0.05,
      status: 'active',
    }),
    upsertPartner({
      name: 'Agra-Delhi Feeder Metro',
      type: 'metro',
      stationCodes: allHubs,
      commissionRate: 0.02,
      status: 'active',
    }),
    upsertPartner({
      name: 'SafeVault Smart Lockers',
      type: 'locker',
      stationCodes: allHubs,
      commissionRate: 0.05,
      status: 'active',
    }),
  ]);

  // Seed one baseline bundled itinerary idempotently if traveler has none yet
  const existingCount = await Itinerary.countDocuments({ userId: traveler._id });
  let sampleItinerary = null;

  if (existingCount === 0) {
    const travelDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const railTime = new Date(travelDate);
    railTime.setHours(6, 30, 0, 0);
    const railArrival = new Date(railTime.getTime() + 100 * 60 * 1000);

    const bookedLegs = [
      {
        partner: railPartner,
        ...bookRail({
          partner: railPartner,
          origin: 'NDLS',
          destination: 'AGC',
          scheduledTime: railTime,
          fareAmount: 1000,
          metadata: { trainName: 'Gatimaan HSR 12050', departureSlot: '06:30' },
        }),
      },
      {
        partner: evPartner,
        ...bookEvCab({
          partner: evPartner,
          station: 'NDLS',
          direction: 'first_mile',
          scheduledTime: new Date(railTime.getTime() - 40 * 60 * 1000),
          fareAmount: 240,
        }),
      },
      {
        partner: metroPartner,
        ...bookMetro({
          partner: metroPartner,
          station: 'AGC',
          scheduledTime: new Date(railArrival.getTime() + 10 * 60 * 1000),
          fareAmount: 60,
        }),
      },
      {
        partner: lockerPartner,
        ...bookLocker({
          partner: lockerPartner,
          station: 'AGC',
          scheduledTime: new Date(railArrival.getTime() + 5 * 60 * 1000),
          fareAmount: 100,
        }),
      },
    ];

    const financials = bookedLegs.map((l) =>
      calculateLegFinancials(l.type, l.fareAmount, l.partner.commissionRate)
    );
    const totals = summarizeTotals(financials);

    sampleItinerary = await Itinerary.create({
      userId: traveler._id,
      origin: 'NDLS',
      destination: 'AGC',
      travelDate,
      baseTotal: totals.baseTotal,
      gstTotal: totals.gstTotal,
      grandTotal: totals.grandTotal,
      backupPin: '482910',
      status: 'confirmed',
    });

    const legDocs = await ItineraryLeg.insertMany(
      bookedLegs.map((l, idx) => ({
        itineraryId: sampleItinerary._id,
        partnerId: l.partner._id,
        type: l.type,
        title: l.title,
        scheduledTime: l.scheduledTime,
        fareAmount: financials[idx].fareAmount,
        gstAmount: financials[idx].gstAmount,
        status: 'confirmed',
        validatedAt: null,
        metadata: l.metadata,
      }))
    );

    await SettlementEntry.insertMany(
      legDocs.map((doc, idx) => ({
        itineraryId: sampleItinerary._id,
        legId: doc._id,
        partnerId: doc.partnerId,
        grossAmount: financials[idx].grossAmount,
        gstAmount: financials[idx].gstAmount,
        platformFee: financials[idx].platformFee,
        netPayout: financials[idx].netPayout,
        status: 'pending',
      }))
    );

    await createQRToken({
      itineraryId: sampleItinerary._id,
      legIds: legDocs.map((d) => d._id),
    });

    await AuditLog.create({
      actorId: traveler._id,
      action: 'SEED_ITINERARY_CREATED',
      targetId: sampleItinerary._id.toString(),
      details: { origin: 'NDLS', destination: 'AGC', backupPin: '482910' },
    });
  } else {
    sampleItinerary = await Itinerary.findOne({ userId: traveler._id }).sort({ createdAt: 1 });
  }

  console.log('\n================================================');
  console.log('  RailLink One MVP v1.0 Seed Complete');
  console.log('================================================');
  console.log(`Admin    : ${admin.email} / Admin@1234`);
  console.log(`Traveler : ${traveler.email} / Traveler@1234`);
  console.log(`Partner  : ${partnerUser.email} / Partner@1234`);
  console.log(`Partners : 4 active (rail, ev_cab, metro, locker) @ ${allHubs.length} Indian hubs`);
  if (sampleItinerary) {
    console.log(`Sample Pass ID : ${sampleItinerary._id} | Backup PIN: ${sampleItinerary.backupPin}`);
  }
  console.log('================================================\n');

  await disconnectDB();
}

seed().catch(async (err) => {
  console.error('[Seed Error]', err);
  await disconnectDB();
  process.exit(1);
});
