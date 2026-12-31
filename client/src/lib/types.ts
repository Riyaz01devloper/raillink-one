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

export interface AvailableCorridor {
  origin: string;
  destination: string;
  partners: string[];
}

export interface AvailableStationsResponse {
  stations: string[];
  corridors: AvailableCorridor[];
}

export interface TripSearchResponse {
  origin: string;
  destination: string;
  travelDate: string;
  railOptions: TripOption[];
  addons: {
    evCabOptions: TripOption[];
    metroOptions: TripOption[];
    lockerOptions: TripOption[];
  };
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
