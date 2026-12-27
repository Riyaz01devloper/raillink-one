'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatDateTime, formatINR } from '@/lib/auth';
import { useToast } from '@/hooks/useToast';
import type { AvailableCorridor, TripOption, TripSearchResponse } from '@/lib/types';

function PlannerContent() {
  const router = useRouter();
  const { showToast } = useToast();

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [corridors, setCorridors] = useState<AvailableCorridor[]>([]);
  const [loadingStations, setLoadingStations] = useState(true);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [travelDate, setTravelDate] = useState(tomorrow);

  const loadStations = useCallback(async () => {
    setLoadingStations(true);
    try {
      const data = await api.getAvailableStations();
      setCorridors(data.corridors);
      if (data.corridors.length > 0) {
        const origins = Array.from(new Set(data.corridors.map((c) => c.origin))).sort();
        const firstOrigin = origins[0];
        const firstDest =
          data.corridors.find((c) => c.origin === firstOrigin)?.destination || '';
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
  const [selectedRail, setSelectedRail] = useState<TripOption | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<TripOption[]>([]);

  const [searching, setSearching] = useState(false);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const runSearch = async () => {
    setError(null);
    setFieldErrors({});
    setSearching(true);
    try {
      const data = await api.searchTrips({
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        travelDate,
      });
      setResults(data);
      setSelectedRail(data.railOptions[0] || null);
      setSelectedAddons([]);
    } catch (err: any) {
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      setError(err.message || 'Unable to search corridors right now. Please try again.');
      setResults(null);
      setSelectedRail(null);
      if (err.code === 'NETWORK_ERROR') {
        showToast(err.message, 'error', { label: 'Retry', onClick: runSearch });
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch();
  };

  const toggleAddon = (option: TripOption) => {
    setSelectedAddons((prev) =>
      prev.some((o) => o.optionId === option.optionId)
        ? prev.filter((o) => o.optionId !== option.optionId)
        : [...prev, option]
    );
  };

  const bundleLegs = selectedRail ? [selectedRail, ...selectedAddons] : [];
  const baseTotal = bundleLegs.reduce((s, l) => s + l.fareAmount, 0);
  const gstTotal = bundleLegs.reduce((s, l) => s + l.gstAmount, 0);
  const grandTotal = baseTotal + gstTotal;

  const handleCheckout = async () => {
    if (!results || !selectedRail) return;
    setError(null);
    setBooking(true);
    try {
      const res = await api.createItinerary({
        origin: results.origin,
        destination: results.destination,
        travelDate: results.travelDate,
        legs: bundleLegs.map((l) => ({
          partnerId: l.partnerId,
          type: l.type,
          departureSlot: l.metadata?.departureSlot,
          direction: l.direction,
        })),
      });
      showToast('Atomic checkout confirmed! Dynamic QR pass issued.', 'success');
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

  const allAddons = results
    ? [
        ...results.addons.evCabOptions,
        ...results.addons.metroOptions,
        ...results.addons.lockerOptions,
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Unified Trip Planner</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search active rail corridors and bundle EV cabs, metro passes, and station lockers.
        </p>
      </div>

      <form
        onSubmit={handleSearch}
        className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4 sm:items-end"
      >
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Origin Station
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
            className={`w-full rounded-lg border bg-white px-3 py-2.5 font-mono text-sm uppercase outline-none focus:ring-2 disabled:bg-slate-100 ${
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
                  {code}
                </option>
              ))
            )}
          </select>
          {fieldErrors.origin && <p className="mt-1 text-xs text-rose-600">{fieldErrors.origin}</p>}
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Destination Station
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
            className={`w-full rounded-lg border bg-white px-3 py-2.5 font-mono text-sm uppercase outline-none focus:ring-2 disabled:bg-slate-100 ${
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
                  {code}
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
          {searching ? 'Searching...' : 'Search Corridor'}
        </button>
      </form>

      {error && (
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {results && (
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Rail Options */}
            <div>
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
                <TrainFront className="h-5 w-5 text-teal-600" />
                1. Select Core High-Speed Rail ({results.origin} → {results.destination})
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {results.railOptions.map((rail) => {
                  const active = selectedRail?.optionId === rail.optionId;
                  return (
                    <button
                      key={rail.optionId}
                      type="button"
                      onClick={() => setSelectedRail(rail)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{rail.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{rail.partnerName}</p>
                          <p className="mt-1 text-xs text-slate-600">
                            {formatDateTime(rail.scheduledTime)} · {rail.durationMinutes}m
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-slate-900">
                            {formatINR(rail.fareAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500">+5% GST</p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Partner Add-ons */}
            <div>
              <h2 className="mb-3 text-base font-bold text-slate-900">
                2. Toggle Optional Add-ons (Active Partners Only)
              </h2>
              {allAddons.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                  No active add-on partners currently serve this corridor.
                </div>
              ) : (
                <div className="space-y-3">
                  {allAddons.map((addon) => {
                    const chosen = selectedAddons.some((o) => o.optionId === addon.optionId);
                    const Icon =
                      addon.type === 'ev_cab'
                        ? CarFront
                        : addon.type === 'metro'
                        ? TramFront
                        : LockKeyhole;
                    return (
                      <button
                        key={addon.optionId}
                        type="button"
                        onClick={() => toggleAddon(addon)}
                        className={`flex w-full items-start justify-between gap-4 rounded-2xl border p-4 text-left transition ${
                          chosen
                            ? 'border-teal-600 bg-teal-50/40 ring-1 ring-teal-600'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                            <Icon className="h-5 w-5" />
                          </span>
                          <div>
                            <p className="text-sm font-semibold text-slate-900">{addon.title}</p>
                            <p className="text-xs text-slate-500">
                              {addon.partnerName} · {formatDateTime(addon.scheduledTime)}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <p className="text-sm font-bold text-slate-900">
                            {formatINR(addon.fareAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            + {formatINR(addon.gstAmount)} GST ({Math.round(addon.gstRate * 100)}%)
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              chosen ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700'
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
              )}
            </div>
          </div>

          {/* Checkout Summary */}
          <div>
            <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Live GST Breakdown</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Informational preview — backend recalculates authoritatively at checkout.
              </p>

              <div className="mt-4 space-y-2.5 border-b border-slate-100 pb-4 text-sm">
                {bundleLegs.map((leg) => (
                  <div key={leg.optionId} className="flex items-start justify-between gap-2">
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
                {booking ? 'Confirming Atomically...' : `Confirm & Issue Pass (${formatINR(grandTotal)})`}
              </button>

              <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Atomic MongoDB transaction · simulated checkout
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
