'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  TrainFront,
  CarFront,
  TramFront,
  LockKeyhole,
  Check,
  Plus,
  ShieldCheck,
  AlertCircle,
  ArrowLeftRight,
  RefreshCw,
  Clock,
  BatteryCharging,
  Star,
  MapPin,
  Users,
  Zap,
  ExternalLink,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/auth';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import type {
  AvailableCorridor,
  EvTierQuote,
  RailClassQuote,
  StationMeta,
  TripOption,
  TripSearchResponse,
} from '@/lib/types';

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatTimeOnly(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

function formatDuration(mins?: number): string {
  if (!mins) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const GST_RATES: Record<string, number> = {
  rail: 0.05,
  ev_cab: 0.05,
  metro: 0.0,
  locker: 0.18,
};

const AVAILABILITY_STYLES = {
  available: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  rac: 'border-amber-300 bg-amber-50 text-amber-800',
  waitlist: 'border-rose-300 bg-rose-50 text-rose-800',
};

function PlannerContent() {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [razorpayEnabled, setRazorpayEnabled] = useState(false);

  useEffect(() => {
    api
      .getPaymentConfig()
      .then((cfg) => setRazorpayEnabled(Boolean(cfg.enabled)))
      .catch(() => setRazorpayEnabled(false));
  }, []);

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [corridors, setCorridors] = useState<AvailableCorridor[]>([]);
  const [stationMetaMap, setStationMetaMap] = useState<Record<string, StationMeta>>({});
  const [loadingStations, setLoadingStations] = useState(true);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [travelDate, setTravelDate] = useState(tomorrow);

  const loadStations = useCallback(async () => {
    setLoadingStations(true);
    try {
      const data = await api.getAvailableStations();
      setCorridors(data.corridors);
      const map: Record<string, StationMeta> = {};
      (data.stationMeta || []).forEach((s) => {
        map[s.code] = s;
      });
      setStationMetaMap(map);

      if (data.corridors.length > 0) {
        const origins = Array.from(new Set(data.corridors.map((c) => c.origin))).sort();
        const firstOrigin = origins.includes('NDLS') ? 'NDLS' : origins[0];
        const destCandidates = data.corridors
          .filter((c) => c.origin === firstOrigin)
          .map((c) => c.destination);
        const firstDest = destCandidates.includes('AGC') ? 'AGC' : destCandidates[0] || '';
        setOrigin((prev) => (origins.includes(prev) ? prev : firstOrigin));
        setDestination((prev) => {
          const validDests = data.corridors
            .filter((c) => c.origin === (origins.includes(origin) ? origin : firstOrigin))
            .map((c) => c.destination);
          return validDests.includes(prev) ? prev : firstDest;
        });
      } else {
        setOrigin('');
        setDestination('');
      }
    } catch (err: any) {
      if (err.code === 'NETWORK_ERROR') {
        showToast(err.message, 'error', { label: 'Retry', onClick: loadStations });
      }
    } finally {
      setLoadingStations(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast]);

  useEffect(() => {
    loadStations();
  }, [loadStations]);

  const originOptions = useMemo(
    () => Array.from(new Set(corridors.map((c) => c.origin))).sort(),
    [corridors]
  );

  const destinationOptions = useMemo(
    () =>
      corridors
        .filter((c) => c.origin === origin)
        .map((c) => c.destination)
        .sort(),
    [corridors, origin]
  );

  const [results, setResults] = useState<TripSearchResponse | null>(null);
  const [selectedRailId, setSelectedRailId] = useState<string | null>(null);
  const [selectedRailClass, setSelectedRailClass] = useState<Record<string, RailClassQuote['code']>>({});
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [selectedEvTier, setSelectedEvTier] = useState<Record<string, EvTierQuote['tier']>>({});
  const [pickupPoints, setPickupPoints] = useState<Record<string, string>>({});

  const [searching, setSearching] = useState(false);
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastSearchRef = useRef<{ origin: string; destination: string; travelDate: string } | null>(null);

  const executeSearch = useCallback(
    async (params: { origin: string; destination: string; travelDate: string }, silent = false) => {
      if (!silent) {
        setError(null);
        setFieldErrors({});
        setSearching(true);
      } else {
        setLiveRefreshing(true);
      }
      try {
        const data = await api.searchTrips(params);
        setResults(data);
        lastSearchRef.current = params;
        setLastUpdated(new Date().toLocaleTimeString('en-IN', { hour12: false }));

        if (!silent) {
          setSelectedRailId(data.railOptions[0]?.optionId || null);
          setSelectedAddonIds([]);
          const clsDefaults: Record<string, RailClassQuote['code']> = {};
          data.railOptions.forEach((r) => {
            clsDefaults[r.optionId] = r.metadata?.seatClassCode || 'CC';
          });
          setSelectedRailClass(clsDefaults);
          const tierDefaults: Record<string, EvTierQuote['tier']> = {};
          data.addons.evCabOptions.forEach((c) => {
            tierDefaults[c.optionId] = c.metadata?.tier || 'ev_sedan';
          });
          setSelectedEvTier(tierDefaults);
        }
      } catch (err: any) {
        if (!silent) {
          if (err.fieldErrors) setFieldErrors(err.fieldErrors);
          setError(err.message || 'Unable to search corridors right now. Please try again.');
          setResults(null);
          setSelectedRailId(null);
          if (err.code === 'NETWORK_ERROR') {
            showToast(err.message, 'error', {
              label: 'Retry',
              onClick: () => executeSearch(params, false),
            });
          }
        }
      } finally {
        if (!silent) setSearching(false);
        else setLiveRefreshing(false);
      }
    },
    [showToast]
  );

  // Auto-refresh live seats, metro countdown, and EV cab ETAs every 15 seconds
  useEffect(() => {
    if (!results) return;
    const timer = window.setInterval(() => {
      if (lastSearchRef.current && !booking && !document.hidden) {
        executeSearch(lastSearchRef.current, true);
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [results, booking, executeSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin || !destination) return;
    await executeSearch(
      {
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        travelDate,
      },
      false
    );
  };

  const handleSwapStations = () => {
    const canSwap = corridors.some((c) => c.origin === destination && c.destination === origin);
    if (!canSwap) {
      showToast(`Reverse corridor ${destination} → ${origin} is not active yet.`, 'info');
      return;
    }
    setOrigin(destination);
    setDestination(origin);
    setResults(null);
  };

  const toggleAddon = (optionId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
    );
  };

  const selectRailWithClass = (rail: TripOption, clsCode: RailClassQuote['code']) => {
    setSelectedRailId(rail.optionId);
    setSelectedRailClass((prev) => ({ ...prev, [rail.optionId]: clsCode }));
  };

  const selectEvWithTier = (cab: TripOption, tier: EvTierQuote['tier']) => {
    setSelectedEvTier((prev) => ({ ...prev, [cab.optionId]: tier }));
    setSelectedAddonIds((prev) => (prev.includes(cab.optionId) ? prev : [...prev, cab.optionId]));
  };

  const selectedRail = useMemo(
    () => results?.railOptions.find((r) => r.optionId === selectedRailId) || null,
    [results, selectedRailId]
  );

  // Build effective line items with selected train class & EV cab tier
  const bundleItems = useMemo(() => {
    if (!results || !selectedRail) return [];
    const items: Array<{
      key: string;
      option: TripOption;
      title: string;
      fareAmount: number;
      gstAmount: number;
      grossAmount: number;
      seatClassCode?: RailClassQuote['code'];
      evTier?: EvTierQuote['tier'];
      metroLineCode?: string;
      pickupPoint?: string;
    }> = [];

    const clsCode = selectedRailClass[selectedRail.optionId] || selectedRail.metadata?.seatClassCode || 'CC';
    const clsQuotes: RailClassQuote[] = selectedRail.metadata?.classQuotes || [];
    const chosenCls = clsQuotes.find((q) => q.code === clsCode);
    const railFare = chosenCls ? chosenCls.fareAmount : selectedRail.fareAmount;
    const railGst = round2(railFare * GST_RATES.rail);

    items.push({
      key: selectedRail.optionId,
      option: selectedRail,
      title: `${selectedRail.title} (${clsCode})`,
      fareAmount: railFare,
      gstAmount: railGst,
      grossAmount: round2(railFare + railGst),
      seatClassCode: clsCode,
    });

    const allAddons = [
      ...results.addons.evCabOptions,
      ...results.addons.metroOptions,
      ...results.addons.lockerOptions,
    ];

    allAddons.forEach((opt) => {
      if (!selectedAddonIds.includes(opt.optionId)) return;
      if (opt.type === 'ev_cab') {
        const tierKey = selectedEvTier[opt.optionId] || opt.metadata?.tier || 'ev_sedan';
        const tiers: EvTierQuote[] = opt.metadata?.tierQuotes || [];
        const tierQuote = tiers.find((t) => t.tier === tierKey);
        const fare = tierQuote ? tierQuote.fareAmount : opt.fareAmount;
        const gst = round2(fare * GST_RATES.ev_cab);
        items.push({
          key: opt.optionId,
          option: opt,
          title: `${opt.direction === 'last_mile' ? 'Last-Mile' : 'First-Mile'} ${tierQuote?.label || 'EV Cab'} (${opt.stationCode})`,
          fareAmount: fare,
          gstAmount: gst,
          grossAmount: round2(fare + gst),
          evTier: tierKey,
          pickupPoint: pickupPoints[opt.optionId]?.trim() || undefined,
        });
      } else if (opt.type === 'metro') {
        const fare = opt.fareAmount;
        const gst = round2(fare * GST_RATES.metro);
        items.push({
          key: opt.optionId,
          option: opt,
          title: opt.title,
          fareAmount: fare,
          gstAmount: gst,
          grossAmount: round2(fare + gst),
          metroLineCode: opt.metadata?.lineCode,
        });
      } else {
        const fare = opt.fareAmount;
        const gst = round2(fare * GST_RATES.locker);
        items.push({
          key: opt.optionId,
          option: opt,
          title: opt.title,
          fareAmount: fare,
          gstAmount: gst,
          grossAmount: round2(fare + gst),
        });
      }
    });

    return items;
  }, [results, selectedRail, selectedRailClass, selectedAddonIds, selectedEvTier, pickupPoints]);

  const baseTotal = round2(bundleItems.reduce((s, l) => s + l.fareAmount, 0));
  const gstTotal = round2(bundleItems.reduce((s, l) => s + l.gstAmount, 0));
  const grandTotal = round2(baseTotal + gstTotal);

  const handleCheckout = async () => {
    if (!results || !selectedRail) return;
    setError(null);
    setBooking(true);

    const legPayload = bundleItems.map((item) => ({
      partnerId: item.option.partnerId,
      type: item.option.type,
      departureSlot: item.option.metadata?.departureSlot,
      seatClassCode: item.seatClassCode,
      direction: item.option.direction,
      evTier: item.evTier,
      metroLineCode: item.metroLineCode,
      pickupPoint: item.pickupPoint,
    }));

    try {
      if (razorpayEnabled) {
        const sdkLoaded = await loadRazorpayScript();
        if (!sdkLoaded) {
          throw new Error('Unable to load the payment checkout window. Check your connection and try again.');
        }

        const order = await api.createPaymentOrder({
          origin: results.origin,
          destination: results.destination,
          travelDate: results.travelDate,
          legs: legPayload,
        });

        await new Promise<void>((resolve, reject) => {
          const rzp = new (window as any).Razorpay({
            key: order.keyId,
            amount: order.amountPaise,
            currency: order.currency,
            name: 'RailLink One',
            description: `${results.origin} → ${results.destination} (${legPayload.length} legs)`,
            order_id: order.orderId,
            prefill: {
              name: user?.name || '',
              email: user?.email || '',
            },
            theme: { color: '#0d9488' },
            handler: async (response: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              try {
                const verified = await api.verifyPayment({
                  itineraryId: order.itineraryId,
                  ...response,
                });
                showToast('Payment verified! Dynamic QR pass issued.', 'success');
                router.push(`/pass/${verified.itinerary._id}`);
                resolve();
              } catch (verifyErr) {
                reject(verifyErr);
              }
            },
            modal: {
              ondismiss: () => {
                reject(new Error('Payment cancelled. Nothing was charged—you can try again anytime.'));
              },
            },
          });
          rzp.on('payment.failed', () => {
            reject(new Error('Payment failed. Nothing was charged—please try another method.'));
          });
          rzp.open();
        });
        return;
      }

      const res = await api.createItinerary({
        origin: results.origin,
        destination: results.destination,
        travelDate: results.travelDate,
        legs: legPayload,
      });
      showToast('Booking confirmed! Live QR pass & driver ETA ready.', 'success');
      router.push(`/pass/${res.itinerary._id}`);
    } catch (err: any) {
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      setError(err.message || "We couldn't complete your booking right now. Nothing was charged—please try again.");
      showToast(
        err.message || "We couldn't complete your booking right now. Nothing was charged—please try again.",
        'error',
        err.code === 'NETWORK_ERROR' ? { label: 'Retry', onClick: handleCheckout } : undefined
      );
    } finally {
      setBooking(false);
    }
  };

  const stationLabel = (code: string) => {
    const meta = stationMetaMap[code];
    return meta ? `${code} — ${meta.name} (${meta.city})` : code;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Unified Trip Planner</h1>
          <p className="mt-1 text-sm text-slate-600">
            ConfirmTkt-style trains, live city metro departures, and Uber-style EV rides in one pass.
          </p>
        </div>
        {results && (
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
              results.liveFeed?.mode === 'live_api'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <span
              className={`h-2 w-2 animate-pulse rounded-full ${
                results.liveFeed?.mode === 'live_api' ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <span>
              {results.liveFeed?.mode === 'live_api'
                ? `LIVE · ${results.liveFeed.providerLabel || 'Indian Rail API'}`
                : results.liveFeed?.providerLabel || 'Simulated feed'}{' '}
              · Updated {lastUpdated || 'now'}
            </span>
            <button
              type="button"
              onClick={() => lastSearchRef.current && executeSearch(lastSearchRef.current, true)}
              disabled={liveRefreshing}
              className="ml-1 inline-flex items-center opacity-80 hover:opacity-100 disabled:opacity-50"
              title="Refresh train schedule, metro countdown & cab ETAs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${liveRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={handleSearch}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[1fr_auto_1fr_180px_170px] md:items-end"
      >
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            From Station
          </label>
          <select
            required
            disabled={loadingStations || originOptions.length === 0}
            value={origin}
            onChange={(e) => {
              const nextOrigin = e.target.value;
              setOrigin(nextOrigin);
              const nextDest =
                corridors.find((c) => c.origin === nextOrigin)?.destination || '';
              setDestination(nextDest);
              setFieldErrors((p) => ({ ...p, origin: '', destination: '' }));
              setResults(null);
            }}
            className={`w-full rounded-lg border bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 disabled:bg-slate-100 ${
              fieldErrors.origin
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
                : 'border-slate-300 focus:border-teal-600 focus:ring-teal-100'
            }`}
          >
            {loadingStations ? (
              <option value="">Loading stations...</option>
            ) : originOptions.length === 0 ? (
              <option value="">No active stations</option>
            ) : (
              originOptions.map((code) => (
                <option key={code} value={code}>
                  {stationLabel(code)}
                </option>
              ))
            )}
          </select>
          {fieldErrors.origin && <p className="mt-1 text-xs text-rose-600">{fieldErrors.origin}</p>}
        </div>

        <button
          type="button"
          onClick={handleSwapStations}
          disabled={!origin || !destination}
          title="Swap stations"
          className="hidden h-[42px] w-[42px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-teal-700 disabled:opacity-40 md:inline-flex"
        >
          <ArrowLeftRight className="h-4 w-4" />
        </button>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            To Station
          </label>
          <select
            required
            disabled={loadingStations || destinationOptions.length === 0}
            value={destination}
            onChange={(e) => {
              setDestination(e.target.value);
              setFieldErrors((p) => ({ ...p, destination: '' }));
              setResults(null);
            }}
            className={`w-full rounded-lg border bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 disabled:bg-slate-100 ${
              fieldErrors.destination
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
                : 'border-slate-300 focus:border-teal-600 focus:ring-teal-100'
            }`}
          >
            {loadingStations ? (
              <option value="">Loading stations...</option>
            ) : destinationOptions.length === 0 ? (
              <option value="">No reachable destination</option>
            ) : (
              destinationOptions.map((code) => (
                <option key={code} value={code}>
                  {stationLabel(code)}
                </option>
              ))
            )}
          </select>
          {fieldErrors.destination && <p className="mt-1 text-xs text-rose-600">{fieldErrors.destination}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Travel Date
          </label>
          <input
            required
            type="date"
            value={travelDate}
            min={new Date().toISOString().slice(0, 10)}
            onChange={(e) => {
              setTravelDate(e.target.value);
              setFieldErrors((p) => ({ ...p, travelDate: '' }));
            }}
            className={`w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:ring-2 ${
              fieldErrors.travelDate
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
                : 'border-slate-300 focus:border-teal-600 focus:ring-teal-100'
            }`}
          />
          {fieldErrors.travelDate && <p className="mt-1 text-xs text-rose-600">{fieldErrors.travelDate}</p>}
        </div>

        <button
          type="submit"
          disabled={searching}
          className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
        >
          <Search className="h-4 w-4" />
          {searching ? 'Searching...' : 'Search Trains'}
        </button>
      </form>

      {error && (
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {results && results.liveFeed?.fareSeatsUpgradeRequired && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Train schedules &amp; live GPS are real (RailRadar Live).</strong>{' '}
            Live IRCTC fares &amp; seat availability (<code>/fare</code> &amp; <code>/seats</code>) require a paid RailRadar Developer plan — showing category-based estimated fares &amp; demo availability in the meantime.
          </span>
        </div>
      )}

      {results && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <div className="space-y-8 lg:col-span-2">
            {/* 1. ConfirmTkt-style Train List */}
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <TrainFront className="h-5 w-5 text-teal-600" />
                  1. Trains: {results.originMeta?.name || results.origin} → {results.destinationMeta?.name || results.destination}
                </h2>
                <span className="text-xs text-slate-500">
                  {results.railOptions.length} live train{results.railOptions.length === 1 ? '' : 's'} · Pick class below
                </span>
              </div>

              <div className="space-y-3">
                {results.railOptions.map((rail) => {
                  const isRailActive = selectedRailId === rail.optionId;
                  const meta = rail.metadata || {};
                  const classQuotes: RailClassQuote[] = meta.classQuotes || [];
                  const activeCls = selectedRailClass[rail.optionId] || meta.seatClassCode || 'CC';
                  const stops: string[] = Array.isArray(meta.stops) ? meta.stops : [];

                  return (
                    <div
                      key={rail.optionId}
                      className={`rounded-2xl border bg-white p-4 transition ${
                        isRailActive
                          ? 'border-teal-600 ring-1 ring-teal-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-teal-300">
                              {meta.trainNumber || 'HSR'}
                            </span>
                            <p className="text-sm font-bold text-slate-900">
                              {String(rail.title).replace(/^\d+\s+/, '')}
                            </p>
                            {meta.category && (
                              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-teal-700">
                                {meta.category}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {meta.daysOfWeek || 'Daily'} · Platform {meta.platform || '1'} ·{' '}
                            <span className="font-medium text-emerald-700">
                              {meta.punctuality || 95}% on time
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-4 text-right">
                          <div>
                            <p className="font-mono text-base font-bold text-slate-900">
                              {formatTimeOnly(rail.scheduledTime)}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">{rail.origin}</p>
                          </div>
                          <div className="flex flex-col items-center px-1">
                            <span className="text-[10px] font-medium text-slate-500">
                              {formatDuration(rail.durationMinutes)}
                            </span>
                            <div className="my-0.5 flex items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-teal-600" />
                              <span className="h-px w-12 bg-slate-300" />
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-900" />
                            </div>
                            <span className="text-[10px] text-slate-400">{rail.distanceKm} km</span>
                          </div>
                          <div>
                            <p className="font-mono text-base font-bold text-slate-900">
                              {rail.arrivalTime ? formatTimeOnly(rail.arrivalTime) : '--:--'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-500">{rail.destination}</p>
                          </div>
                        </div>
                      </div>

                      {stops.length > 0 && (
                        <p className="mt-2 text-[11px] text-slate-500">
                          Route: <span className="font-mono">{stops.join(' → ')}</span>
                        </p>
                      )}

                      {/* Class & Live Availability Cards (ConfirmTkt style) */}
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        {classQuotes.map((cq) => {
                          const selected = isRailActive && activeCls === cq.code;
                          return (
                            <button
                              key={cq.code}
                              type="button"
                              onClick={() => selectRailWithClass(rail, cq.code)}
                              className={`rounded-xl border p-2.5 text-left transition ${
                                selected
                                  ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                                  : AVAILABILITY_STYLES[cq.tone]
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-900">
                                  {cq.code} · {formatINR(cq.fareAmount)}
                                </span>
                                {selected && <Check className="h-3.5 w-3.5 text-teal-700" />}
                              </div>
                              <p className="mt-1 text-[11px] font-semibold">{cq.label}</p>
                              <p className="text-[10px] opacity-85">
                                {cq.seatSource === 'live_api'
                                  ? `LIVE · ${cq.confirmProbability}% confirm`
                                  : `Est. fare · Demo seats (${cq.confirmProbability}%)`}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Fixed-Rate Partner EV Cab Transfers + Live Uber Deep Link */}
            {results.addons.evCabOptions.length > 0 && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <CarFront className="h-5 w-5 text-emerald-600" />
                    2. EV Cab Pickup &amp; Drop (Fixed-Rate Partner Transfer)
                  </h2>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                    Flat-zone fare · Demo fleet ETA
                  </span>
                </div>
                <div className="space-y-4">
                  {results.addons.evCabOptions.map((cab) => {
                    const isAdded = selectedAddonIds.includes(cab.optionId);
                    const activeTier = selectedEvTier[cab.optionId] || cab.metadata?.tier || 'ev_sedan';
                    const tiers: EvTierQuote[] = cab.metadata?.tierQuotes || [];
                    const currentTier = tiers.find((t) => t.tier === activeTier);
                    const cabLinks = cab.metadata?.deepLinks || {};

                    return (
                      <div
                        key={cab.optionId}
                        className={`rounded-2xl border bg-white p-4 transition ${
                          isAdded ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-slate-900">{cab.title}</p>
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                <Zap className="h-3 w-3 text-emerald-600" />
                                Est. {currentTier?.etaMinutes || 4} min ETA (demo)
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {cab.partnerName} · {cab.metadata?.zoneSummary || 'Flat-zone rate (up to 10 km) · Auto-shifts on train delays'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleAddon(cab.optionId)}
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                              isAdded
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <Check className="h-3.5 w-3.5" /> Added
                              </>
                            ) : (
                              <>
                                <Plus className="h-3.5 w-3.5" /> Add Ride
                              </>
                            )}
                          </button>
                        </div>

                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {tiers.map((t) => {
                            const selected = isAdded && activeTier === t.tier;
                            return (
                              <button
                                key={t.tier}
                                type="button"
                                onClick={() => selectEvWithTier(cab, t.tier)}
                                className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                                  selected
                                    ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                                    : 'border-slate-200 hover:border-slate-300'
                                }`}
                              >
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-slate-900">{t.label}</span>
                                    <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-500">
                                      <Users className="h-3 w-3" /> {t.capacity}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500">{t.vehicleType}</p>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                                    <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                                      <Clock className="h-3 w-3" /> {t.etaMinutes} min
                                    </span>
                                    <span className="inline-flex items-center gap-0.5">
                                      <BatteryCharging className="h-3 w-3" /> {t.batteryPercent}%
                                    </span>
                                    <span className="inline-flex items-center gap-0.5">
                                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                      {t.driverPreview.rating}
                                    </span>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <p className="text-sm font-bold text-slate-900">
                                    {formatINR(t.fareAmount)}
                                  </p>
                                  <p className="text-[10px] text-slate-500">+5% GST</p>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {isAdded && (
                          <div className="mt-3">
                            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600">
                              <MapPin className="h-3 w-3 text-emerald-600" />
                              {cab.direction === 'last_mile' ? 'Drop / Station Pickup Point' : 'Pickup Address / Landmark'}
                            </label>
                            <input
                              type="text"
                              value={pickupPoints[cab.optionId] || ''}
                              onChange={(e) =>
                                setPickupPoints((p) => ({ ...p, [cab.optionId]: e.target.value }))
                              }
                              placeholder={
                                cab.direction === 'last_mile'
                                  ? `${cab.stationCode} Gate 1 EV Bay → Destination`
                                  : 'e.g., Connaught Place Block B, Metro Gate 2'
                              }
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                            />
                          </div>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                          {cabLinks.uberDeepLink && (
                            <a
                              href={cabLinks.uberDeepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-900 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              Book Live on Uber
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {cabLinks.googleMapsUrl && (
                            <a
                              href={cabLinks.googleMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Route (Google Maps)
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <span className="text-[10px] text-slate-400">
                            Or bundle fixed-rate EV pass above in single checkout
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Real-Time City Metro Routes */}
            {results.addons.metroOptions.length > 0 && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <TramFront className="h-5 w-5 text-sky-600" />
                    3. Connected City Metro ({results.destinationMeta?.metroNetwork || results.destination})
                  </h2>
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-semibold text-sky-800 ring-1 ring-sky-200">
                    Open-Entry 24h QR Pass · Works on any train
                  </span>
                </div>
                <div className="space-y-3">
                  {results.addons.metroOptions.map((metro) => {
                    const chosen = selectedAddonIds.includes(metro.optionId);
                    const meta = metro.metadata || {};
                    const live = meta.live || {};
                    const deepLinks = meta.deepLinks || {};
                    const stops: string[] = Array.isArray(meta.stops) ? meta.stops : [];

                    return (
                      <div
                        key={metro.optionId}
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleAddon(metro.optionId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleAddon(metro.optionId);
                          }
                        }}
                        className={`flex w-full cursor-pointer flex-col gap-2 rounded-2xl border p-4 text-left transition ${
                          chosen
                            ? 'border-sky-600 bg-sky-50/40 ring-1 ring-sky-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex w-full flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span
                              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                              style={{ backgroundColor: meta.color || '#0284c7' }}
                            >
                              <TramFront className="h-5 w-5" />
                            </span>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-bold text-slate-900">{metro.title}</p>
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                  Est. every {live.headwayMinutes || meta.headwayMinutes || 5} min
                                </span>
                              </div>
                              <p className="text-xs text-slate-500">
                                {meta.network} · {meta.fareSlab || 'Standard zone fare · 0% GST'}
                              </p>
                              <p className="mt-1 text-[11px] text-slate-600">
                                {meta.gateLane} · ~{meta.travelMinutes || 18} min journey · Valid 24 hrs
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1.5">
                            <p className="text-sm font-bold text-slate-900">
                              {formatINR(metro.fareAmount)}
                            </p>
                            <p className="text-[11px] text-emerald-700">0% GST (Exempt)</p>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                chosen ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {chosen ? (
                                <>
                                  <Check className="h-3 w-3" /> Added
                                </>
                              ) : (
                                <>
                                  <Plus className="h-3 w-3" /> Add Pass
                                </>
                              )}
                            </span>
                          </div>
                        </div>

                        {stops.length > 0 && (
                          <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                            Stops: <span className="font-medium text-slate-700">{stops.join(' → ')}</span>
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {deepLinks.googleMapsTransitUrl && (
                            <a
                              href={deepLinks.googleMapsTransitUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                            >
                              Live Timings (Google Maps)
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {deepLinks.officialPortalUrl && (
                            <a
                              href={deepLinks.officialPortalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Official Metro Site
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. Smart Luggage Lockers */}
            {results.addons.lockerOptions.length > 0 && (
              <div>
                <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
                  <LockKeyhole className="h-5 w-5 text-amber-600" />
                  4. Station Smart Luggage Lockers
                </h2>
                <div className="space-y-3">
                  {results.addons.lockerOptions.map((locker) => {
                    const chosen = selectedAddonIds.includes(locker.optionId);
                    return (
                      <button
                        key={locker.optionId}
                        type="button"
                        onClick={() => toggleAddon(locker.optionId)}
                        className={`flex w-full items-start justify-between gap-4 rounded-2xl border p-4 text-left transition ${
                          chosen
                            ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                            <LockKeyhole className="h-5 w-5" />
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{locker.title}</p>
                            <p className="text-xs text-slate-500">
                              {locker.partnerName} · {locker.metadata?.size || 'Large (8 hrs)'} · {locker.metadata?.location}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <p className="text-sm font-bold text-slate-900">
                            {formatINR(locker.fareAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500">+18% GST</p>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              chosen ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {chosen ? (
                              <>
                                <Check className="h-3 w-3" /> Added
                              </>
                            ) : (
                              <>
                                <Plus className="h-3 w-3" /> Add
                              </>
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Checkout Summary */}
          <div>
            <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Live GST Breakdown</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Single QR pass for all legs · backend verifies prices authoritatively.
              </p>

              <div className="mt-4 space-y-2.5 border-b border-slate-100 pb-4 text-sm">
                {bundleItems.map((leg) => (
                  <div key={leg.key} className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-800">{leg.title}</p>
                      <p className="text-[11px] text-slate-500">
                        Base {formatINR(leg.fareAmount)} + GST {formatINR(leg.gstAmount)}
                      </p>
                    </div>
                    <span className="font-semibold text-slate-900">
                      {formatINR(leg.grossAmount)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Base Subtotal</span>
                  <span>{formatINR(baseTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST Total</span>
                  <span>{formatINR(gstTotal)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatINR(grandTotal)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={booking || !selectedRail}
                onClick={handleCheckout}
                className="mt-5 w-full rounded-xl bg-teal-600 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60"
              >
                {booking
                  ? razorpayEnabled
                    ? 'Opening Payment...'
                    : 'Confirming Atomically...'
                  : razorpayEnabled
                  ? `Pay ${formatINR(grandTotal)} via Razorpay`
                  : `Confirm & Issue Live Pass (${formatINR(grandTotal)})`}
              </button>

              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                {razorpayEnabled
                  ? 'Secured by Razorpay (UPI · Cards · Netbanking)'
                  : 'Atomic MongoDB checkout · simulated live feed'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlannerPage() {
  return (
    <ProtectedRoute allowedRoles={['traveler']}>
      <PlannerContent />
    </ProtectedRoute>
  );
}
