export type UserRole = 'traveler' | 'partner' | 'admin';
export type LegType = 'rail' | 'ev_cab' | 'metro' | 'locker';
export type PartnerStatus = 'active' | 'suspended';
export type ItineraryStatus = 'pending' | 'confirmed' | 'partially_cancelled' | 'cancelled';
export type LegStatus = 'confirmed' | 'validated' | 'delayed' | 'cancelled';
export type SettlementStatus = 'pending' | 'settled' | 'refunded';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  partnerId?: string | null;
  createdAt?: string;
}

export interface Partner {
  _id: string;
  name: string;
  type: LegType;
  stationCodes: string[];
  commissionRate: number;
  status: PartnerStatus;
  createdAt?: string;
}

export interface TripOption {
  optionId: string;
  partnerId: string;
  partnerName: string;
  type: LegType;
  title: string;
  origin?: string;
  destination?: string;
  stationCode?: string;
  direction?: 'first_mile' | 'last_mile';
  departureSlot?: string;
  scheduledTime: string;
  arrivalTime?: string;
  durationMinutes?: number;
  distanceKm?: number;
  fareAmount: number;
  gstRate: number;
  gstAmount: number;
  grossAmount: number;
  commissionRate: number;
  platformFee: number;
  netPayout: number;
  metadata: Record<string, any>;
}

export interface StationMeta {
  code: string;
  name: string;
  city: string;
  state: string;
  metroNetwork: string;
}

export interface AvailableCorridor {
  origin: string;
  destination: string;
  partners: string[];
}

export interface AvailableStationsResponse {
  stations: string[];
  stationMeta?: StationMeta[];
  corridors: AvailableCorridor[];
}

export interface RailClassQuote {
  code: 'SL' | 'CC' | 'EC' | '3A' | '2A' | '1A';
  label: string;
  fareAmount: number;
  fareSource?: 'live_api' | 'estimated';
  seatSource?: 'live_api' | 'simulated';
  status: 'AVL' | 'RAC' | 'WL';
  seatsLeft: number;
  confirmProbability: number;
  tone: 'available' | 'rac' | 'waitlist';
}

export interface EvTierQuote {
  tier: 'ev_auto' | 'ev_mini' | 'ev_sedan' | 'ev_xl';
  label: string;
  subtitle: string;
  capacity: number;
  vehicleType: string;
  fareAmount: number;
  etaMinutes: number;
  nearbyDrivers: number;
  batteryPercent: number;
  surgeMultiplier: number;
  surgeLabel: string;
  driverPreview: { name: string; rating: number; trips: number };
}

export interface LiveFeedMeta {
  mode: 'live_api' | 'simulated_realtime';
  source?: string;
  providerLabel?: string;
  fareSeatsSource?: 'live_api' | 'simulated';
  fareSeatsUpgradeRequired?: boolean;
  refreshIntervalSec: number;
  generatedAt: string;
}

export interface TripSearchResponse {
  origin: string;
  destination: string;
  originMeta?: StationMeta;
  destinationMeta?: StationMeta;
  travelDate: string;
  liveFeed?: LiveFeedMeta;
  railOptions: TripOption[];
  addons: {
    evCabOptions: TripOption[];
    metroOptions: TripOption[];
    lockerOptions: TripOption[];
  };
}

export interface TrainStopPoint {
  code: string;
  name: string;
  lat: number;
  lng: number;
  eta: string;
  status: 'PASSED' | 'CURRENT' | 'UPCOMING';
  distanceKm: number;
  platform: string;
}

export interface LiveTrainFleetItem {
  corridor: string;
  origin: string;
  originName: string;
  destination: string;
  destinationName: string;
  category: string;
  departureSlot: string;
  durationMinutes: number;
  punctuality: number;
  trainNumber: string;
  trainName: string;
  stage: string;
  lat: number;
  lng: number;
  heading: number;
  speedKmph: number;
  progressPercent: number;
  distanceKm: number;
  distanceCoveredKm: number;
  distanceRemainingKm: number;
  currentStation: string;
  currentStationName: string;
  nextStation: string;
  nextStationName: string;
  stops: string[];
  stopTimeline: TrainStopPoint[];
  platform: string;
  delayMinutes: number;
  liveMessage: string;
  etaArrival: string;
}

export interface LiveTrainFleetResponse {
  mode: 'live_api' | 'simulated_realtime';
  providerLabel?: string;
  refreshIntervalSec: number;
  serverTime: string;
  count: number;
  trains: LiveTrainFleetItem[];
}

export interface LiveTrackingLeg {
  legId: string;
  type: LegType;
  status: LegStatus;
  // rail
  trainNumber?: string;
  trainName?: string;
  stage?: string;
  delayMinutes?: number;
  platform?: string;
  currentStation?: string;
  currentStationName?: string;
  nextStation?: string;
  nextStationName?: string;
  stops?: string[];
  stopTimeline?: TrainStopPoint[];
  lat?: number;
  lng?: number;
  heading?: number;
  distanceKm?: number;
  distanceCoveredKm?: number;
  distanceRemainingKm?: number;
  progressPercent?: number;
  speedKmph?: number;
  liveMessage?: string;
  etaArrival?: string;
  // ev_cab
  direction?: 'first_mile' | 'last_mile';
  rideStage?: string;
  etaMinutes?: number;
  driverName?: string;
  driverRating?: number;
  vehicleNumber?: string;
  vehicleType?: string;
  batteryPercent?: number;
  pickupPin?: string | null;
  pickupPoint?: string;
  // metro
  lineName?: string;
  network?: string;
  color?: string;
  gateLane?: string;
  nextTrainMinutes?: number;
  nextTrainSeconds?: number;
  headwayMinutes?: number;
  crowdLevel?: string;
  lineStatus?: string;
  passType?: string;
  fareSlab?: string;
  dataSource?: string;
  bookingModel?: string;
  zoneSummary?: string;
  deepLinks?: {
    googleMapsTransitUrl?: string;
    officialPortalUrl?: string;
    osmStationUrl?: string;
    uberDeepLink?: string;
    googleMapsUrl?: string;
  };
  // locker
  lockerUnit?: string | null;
  availability?: string;
}

export interface LiveTrackingResponse {
  itineraryId: string;
  mode: 'live_api' | 'simulated_realtime';
  providerLabel?: string;
  serverTime: string;
  refreshIntervalSec: number;
  legs: LiveTrackingLeg[];
}

export interface ItineraryLeg {
  _id: string;
  itineraryId: string;
  partnerId: Partner | string;
  type: LegType;
  title: string;
  scheduledTime: string;
  fareAmount: number;
  gstAmount: number;
  status: LegStatus;
  validatedAt: string | null;
  metadata: Record<string, any>;
}

export interface Itinerary {
  _id: string;
  userId: string;
  origin: string;
  destination: string;
  travelDate: string;
  baseTotal: number;
  gstTotal: number;
  grandTotal: number;
  backupPin: string;
  status: ItineraryStatus;
  createdAt: string;
  legs?: ItineraryLeg[];
}

export interface QRToken {
  itineraryId: string;
  signedPayload: string;
  expiresAt: string;
  isRevoked: boolean;
  ttlSeconds?: number;
}

export interface PassDetailResponse {
  itinerary: Itinerary;
  legs: ItineraryLeg[];
  qrToken: QRToken | null;
}

export interface SettlementEntry {
  _id: string;
  itineraryId: Itinerary | string;
  legId: ItineraryLeg | string;
  partnerId: Partner | string;
  grossAmount: number;
  gstAmount: number;
  platformFee: number;
  netPayout: number;
  status: SettlementStatus;
  createdAt: string;
}

export interface LedgerResponse {
  entries: SettlementEntry[];
  summary: {
    count: number;
    grossAmount: number;
    gstAmount: number;
    platformFee: number;
    netPayout: number;
  };
}

export interface AdminAnalytics {
  totalItineraries: number;
  totalBundledTrips: number;
  bundleAttachmentRate: number;
  validatedScans: number;
  cancellations: number;
  grossBookingVolume: number;
}

export interface ValidationResponse {
  valid: boolean;
  itineraryId: string;
  legId: string;
  action: 'BOARD_TRAIN' | 'START_EV_CAB' | 'ALLOW_METRO_ENTRY' | 'UNLOCK_LOCKER';
  metadata: Record<string, any>;
  validatedAt: string;
}

export interface AuditLogEntry {
  _id: string;
  actorId?: { _id: string; name: string; email: string; role: UserRole } | null;
  action: string;
  targetId: string;
  details: Record<string, any>;
  createdAt: string;
}

export interface DelayRailLegItem {
  _id: string;
  title: string;
  scheduledTime: string;
  status: LegStatus;
  metadata: Record<string, any>;
  itineraryId?: {
    _id: string;
    origin: string;
    destination: string;
    travelDate: string;
    status: ItineraryStatus;
    backupPin: string;
  } | null;
  partnerId?: { _id: string; name: string } | null;
  linkedLastMileCabs: Array<{
    _id: string;
    title: string;
    scheduledTime: string;
    status: LegStatus;
  }>;
}
