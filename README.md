# RailLink One — Multi-Modal Rail Connector (MVP v1.0)

White-label B2B Mobility-as-a-Service (MaaS) platform unifying **High-Speed Rail**, **First/Last-Mile EV Cabs**, **Metro Passes**, and **Station Smart Luggage Lockers** into one atomic checkout and one dynamic JWT QR pass.

## Monorepo Layout
```text
raillink-one/
├── client/   # Next.js (App Router) + TypeScript + Tailwind CSS (mobile-first PWA)
└── server/   # Node.js + Express.js + MongoDB (Mongoose ODM) REST API (/api/v1)
```

## Quick Start

### 1. Backend Setup (`/server`)
```bash
cd server
cp .env.example .env
# Configure PORT, MONGODB_URI, JWT_SECRET, QR_SECRET, CLIENT_URL
npm install
npm run seed      # Idempotently seeds users, active NDLS/AGC partners & sample pass
npm run test:qa   # Runs automated QA-01 through QA-10 suite
npm run dev       # Starts API on http://localhost:5000/api/v1
```

### 2. Frontend Setup (`/client`)
```bash
cd client
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:5000/api/v1
npm install
npm run dev       # Starts PWA on http://localhost:3000
```

## Seeded Accounts (`node server/src/seed.js`)
| Role | Email | Password | Landing Portal |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@raillink.one` | `Admin@1234` | `/admin` |
| **Traveler** | `traveler@raillink.one` | `Traveler@1234` | `/planner` |
| **Partner** | `partner@raillink.one` | `Partner@1234` | `/admin/validator` |

Active partners are seeded across `rail`, `ev_cab`, `metro`, and `locker` for stations **`NDLS`** and **`AGC`**.

## MongoDB Replica Set / Atlas Note
`POST /api/v1/itineraries` detects MongoDB topology automatically (`config/db.js`):
- **MongoDB Atlas / Local Replica Set**: Executes full multi-document ACID transactions via `session.withTransaction(...)`.
- **Standalone Local MongoDB**: Automatically falls back to compensating rollback cleanup so zero orphaned `Itinerary`, `ItineraryLeg`, `QRToken`, or `SettlementEntry` rows persist when any leg adapter fails.

## Deterministic GST & Commission Defaults (`settlementService.js`)
| Mode | GST Rate | Default Commission |
| :--- | :--- | :--- |
| `rail` | 5% | 2% |
| `ev_cab` | 5% | 5% |
| `metro` | 0% | 2% |
| `locker` | 18% | 5% |

## Automated QA Suite (`QA-01` to `QA-10`)
Run `npm run test:qa` inside `/server` (requires MongoDB + seeded data) to execute all 10 PRD verification scenarios including RBAC `403`, tampered price recalculation, atomic rollback on simulated locker failure, expired QR `401` + refresh, duplicate scan `409` + `AuditLog`, backup PIN fallback, partial cancellation refund, suspended partner exclusion, `useOfflinePass` localStorage hydration, and validator latency `<= 500 ms`.
