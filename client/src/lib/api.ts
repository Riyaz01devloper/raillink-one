import { clearAuth, getToken } from './auth';
import type {
  AdminAnalytics,
  LedgerResponse,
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

async function request<T>(
  endpoint: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect = false, headers, ...rest } = options;
  const token = getToken();

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, {
      ...rest,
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

  if (res.status === 401 && !skipAuthRedirect && typeof window !== 'undefined') {
    const isAuthRoute = endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');
    if (!isAuthRoute) {
      clearAuth();
      window.location.href = '/login';
    }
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

  // Trip Search & Checkout
  getAvailableStations: () =>
    request<AvailableStationsResponse>('/trips/stations'),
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
      direction?: 'first_mile' | 'last_mile';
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
};
