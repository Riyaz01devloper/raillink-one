import { clearAuth, getToken, saveAuth } from './auth';
import type {
  AdminAnalytics,
  AuditLogEntry,
  DelayRailLegItem,
  LedgerResponse,
  LiveTrackingResponse,
  LiveTrainFleetResponse,
  Partner,
  PassDetailResponse,
  QRToken,
  AvailableStationsResponse,
  TripSearchResponse,
  User,
  ValidationResponse,
  Itinerary,
  LegType,
  PartnerStatus,
} from './types';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const NETWORK_ERROR_MSG =
  'Unable to connect to the server. Check your internet connection and try again.';

let refreshInFlight: Promise<string | null> | null = null;

async function attemptTokenRefresh(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      if (!json?.success || !json?.data?.token || !json?.data?.user) return null;
      saveAuth(json.data.token, json.data.user);
      return json.data.token as string;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { skipAuthRedirect?: boolean; _retried?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect = false, _retried = false, headers, ...rest } = options;
  const token = getToken();

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, {
      ...rest,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
  } catch {
    throw new ApiError(NETWORK_ERROR_MSG, 0, 'NETWORK_ERROR');
  }

  const payload = await res.json().catch(() => ({
    success: false,
    error: 'Something went wrong on our end. Please try again in a moment.',
    code: 'PARSE_ERROR',
  }));

  const isAuthEndpoint =
    endpoint.startsWith('/auth/login') ||
    endpoint.startsWith('/auth/register') ||
    endpoint.startsWith('/auth/refresh') ||
    endpoint.startsWith('/auth/logout');

  // Silently rotate the 15m access token via HttpOnly refresh cookie once on 401
  if (res.status === 401 && !isAuthEndpoint && !_retried && typeof window !== 'undefined') {
    const newToken = await attemptTokenRefresh();
    if (newToken) {
      return request<T>(endpoint, { ...options, _retried: true });
    }
  }

  if (res.status === 401 && !skipAuthRedirect && typeof window !== 'undefined' && !isAuthEndpoint) {
    clearAuth();
    window.location.href = '/login';
  }

  if (!res.ok || payload.success === false) {
    throw new ApiError(
      payload.error || 'Something went wrong on our end. Please try again in a moment.',
      res.status,
      payload.code || 'API_ERROR',
      payload.fieldErrors
    );
  }

  return payload.data as T;
}

export const api = {
  // Auth
  register: (body: { name: string; email: string; password: string }) =>
    request<{ token: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),
  me: () => request<{ user: User }>('/auth/me', { skipAuthRedirect: true }),
  logout: () =>
    request<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
      skipAuthRedirect: true,
    }),

  // Trip Search & Checkout
  getAvailableStations: () =>
    request<AvailableStationsResponse>('/trips/stations'),
  getLiveTrains: (q?: string) => {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return request<LiveTrainFleetResponse>(`/trips/trains/live${qs}`, {
      skipAuthRedirect: true,
    });
  },
  searchTrips: (body: { origin: string; destination: string; travelDate: string }) =>
    request<TripSearchResponse>('/trips/search', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  createItinerary: (body: {
    origin: string;
    destination: string;
    travelDate: string;
    legs: Array<{
      partnerId: string;
      type: LegType;
      departureSlot?: string;
      seatClassCode?: 'SL' | 'CC' | 'EC' | '3A' | '2A' | '1A';
      direction?: 'first_mile' | 'last_mile';
      evTier?: 'ev_auto' | 'ev_mini' | 'ev_sedan' | 'ev_xl';
      metroLineCode?: string;
      pickupPoint?: string;
    }>;
  }) =>
    request<{ itinerary: Itinerary; legs: any[]; qrToken: QRToken; settlements: any[] }>(
      '/itineraries',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  // Traveler Passes & Trips
  getMyItineraries: () => request<{ itineraries: Itinerary[] }>('/itineraries/my'),
  getItinerary: (id: string) =>
    request<PassDetailResponse>(`/itineraries/${id}`, { skipAuthRedirect: false }),
  getLiveTracking: (id: string) =>
    request<LiveTrackingResponse>(`/itineraries/${id}/live`, { skipAuthRedirect: true }),
  refreshQR: (id: string) =>
    request<{ qrToken: QRToken }>(`/itineraries/${id}/qr/refresh`, {
      method: 'POST',
    }),
  cancelLeg: (itineraryId: string, legId: string) =>
    request<{ itinerary: Itinerary; cancelledLeg: any; settlement: any }>(
      `/itineraries/${itineraryId}/legs/${legId}/cancel`,
      { method: 'PATCH' }
    ),

  // Validator
  verifyCheckpoint: (body: {
    qrToken: string | null;
    backupPin: string | null;
    checkpointType: LegType;
  }) =>
    request<ValidationResponse>('/validator/verify', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),

  // Admin
  getPartners: () => request<{ partners: Partner[] }>('/admin/partners'),
  createPartner: (body: {
    name: string;
    type: LegType;
    stationCodes: string[];
    commissionRate: number;
  }) =>
    request<{ partner: Partner }>('/admin/partners', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updatePartnerStatus: (id: string, status: PartnerStatus) =>
    request<{ partner: Partner }>(`/admin/partners/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getLedger: (filters?: { partnerId?: string; legType?: string; status?: string }) => {
    const params = new URLSearchParams();
    if (filters?.partnerId) params.set('partnerId', filters.partnerId);
    if (filters?.legType) params.set('legType', filters.legType);
    if (filters?.status) params.set('status', filters.status);
    const qs = params.toString();
    return request<LedgerResponse>(`/admin/ledger${qs ? `?${qs}` : ''}`);
  },
  getAnalytics: () => request<AdminAnalytics>('/admin/analytics'),
  getAuditLogs: (filters?: { action?: string; search?: string; limit?: number }) => {
    const params = new URLSearchParams();
    if (filters?.action) params.set('action', filters.action);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit) params.set('limit', String(filters.limit));
    const qs = params.toString();
    return request<{ logs: AuditLogEntry[]; actions: string[] }>(
      `/admin/audit${qs ? `?${qs}` : ''}`
    );
  },
  getDelayRailLegs: () =>
    request<{ railLegs: DelayRailLegItem[] }>('/admin/delays/legs'),
  broadcastDelay: (body: { railLegId: string; delayMinutes: number; reason?: string }) =>
    request<{ railLeg: any; shiftedLastMileCabCount: number; shiftedCabIds: string[] }>(
      '/admin/delays/broadcast',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  // Razorpay Payments
  getPaymentConfig: () =>
    request<{ enabled: boolean; provider: string; keyId: string | null; currency: string }>(
      '/payments/config'
    ),
  createPaymentOrder: (body: {
    origin: string;
    destination: string;
    travelDate: string;
    legs: Array<{
      partnerId: string;
      type: LegType;
      departureSlot?: string;
      seatClassCode?: 'SL' | 'CC' | 'EC' | '3A' | '2A' | '1A';
      direction?: 'first_mile' | 'last_mile';
      evTier?: 'ev_auto' | 'ev_mini' | 'ev_sedan' | 'ev_xl';
      metroLineCode?: string;
      pickupPoint?: string;
    }>;
  }) =>
    request<{
      itineraryId: string;
      orderId: string;
      amountPaise: number;
      currency: string;
      keyId: string;
      totals: { baseTotal: number; gstTotal: number; grandTotal: number };
    }>('/payments/create-order', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  verifyPayment: (body: {
    itineraryId: string;
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) =>
    request<{ itinerary: Itinerary; legs: any[]; qrToken: QRToken; payment: any }>(
      '/payments/verify',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),
};
