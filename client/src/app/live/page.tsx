'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Radio, Search, TrainFront, Gauge, MapPin, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { TrainLiveMap } from '@/components/TrainLiveMap';
import type { LiveTrainFleetItem } from '@/lib/types';

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function LiveTrainRadarPage() {
  const [query, setQuery] = useState('');
  const [trains, setTrains] = useState<LiveTrainFleetItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [viewMode, setViewMode] = useState<'india' | 'corridor'>('india');
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const [feedMode, setFeedMode] = useState<'live_api' | 'simulated_realtime'>('simulated_realtime');
  const [providerLabel, setProviderLabel] = useState<string>('Simulated Rail Feed');

  const trainKey = (t: LiveTrainFleetItem) => `${t.trainNumber}-${t.corridor}`;

  const fetchFleet = useCallback(async (q = '', silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.getLiveTrains(q);
      setTrains(data.trains);
      setFeedMode(data.mode || 'simulated_realtime');
      setProviderLabel(data.providerLabel || 'Simulated Rail Feed');
      setLastUpdated(new Date().toLocaleTimeString('en-IN', { hour12: false }));
      setSelectedKey((prev) => {
        if (prev && data.trains.some((t) => `${t.trainNumber}-${t.corridor}` === prev)) {
          return prev;
        }
        return data.trains[0] ? `${data.trains[0].trainNumber}-${data.trains[0].corridor}` : '';
      });
    } catch {
      // Keep last known positions on transient errors
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFleet(query, false);
    const timer = window.setInterval(() => {
      if (!document.hidden) fetchFleet(query, true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [query, fetchFleet]);

  const selectedTrain = trains.find((t) => trainKey(t) === selectedKey) || trains[0] || null;

  const mapMarkers = trains.map((t) => ({
    id: trainKey(t),
    trainNumber: t.trainNumber,
    trainName: t.trainName,
    lat: t.lat,
    lng: t.lng,
    heading: t.heading,
    speedKmph: t.speedKmph,
    delayMinutes: t.delayMinutes,
    stage: t.stage,
    stopTimeline: t.stopTimeline,
  }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div
            className={`mb-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${
              feedMode === 'live_api'
                ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                : 'bg-amber-50 text-amber-800 ring-amber-200'
            }`}
          >
            <Radio className="h-3.5 w-3.5 animate-pulse" />
            {feedMode === 'live_api' ? `LIVE · ${providerLabel}` : providerLabel}
          </div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            Where Is My Train
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track real-time GPS location, speed, heading, and station ETAs across all active corridors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('india')}
              className={`rounded-md px-3 py-1.5 ${
                viewMode === 'india' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              All-India Map
            </button>
            <button
              type="button"
              onClick={() => setViewMode('corridor')}
              className={`rounded-md px-3 py-1.5 ${
                viewMode === 'corridor' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Corridor Zoom
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchFleet(query, true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {lastUpdated || 'Live'}
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by train number (12050, 22436, 12123), train name (Vande Bharat, Rajdhani), or station (NDLS, MMCT, SBC)..."
          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Map + Selected Train Detail */}
        <div className="space-y-4 lg:col-span-7">
          {mapMarkers.length > 0 ? (
            <TrainLiveMap
              mode={viewMode}
              trains={mapMarkers}
              selectedId={selectedTrain ? trainKey(selectedTrain) : undefined}
              onSelectTrain={(id) => {
                setSelectedKey(id);
                setViewMode('corridor');
              }}
              height={360}
            />
          ) : (
            <div className="flex h-[320px] items-center justify-center rounded-xl border border-slate-200 bg-white text-sm text-slate-500">
              {loading ? 'Loading live train radar...' : 'No trains match your search.'}
            </div>
          )}

          {selectedTrain && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-teal-300">
                      {selectedTrain.trainNumber}
                    </span>
                    <h2 className="text-base font-bold text-slate-900">
                      {selectedTrain.trainName}
                    </h2>
                    <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-teal-700">
                      {selectedTrain.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {selectedTrain.originName} ({selectedTrain.origin}) → {selectedTrain.destinationName} ({selectedTrain.destination})
                  </p>
                </div>

                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    selectedTrain.delayMinutes > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {selectedTrain.delayMinutes > 0
                    ? `Delayed +${selectedTrain.delayMinutes}m`
                    : 'Running On Time'}
                </span>
              </div>

              <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">GPS Position</p>
                  <p className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-slate-900">
                    <MapPin className="h-3.5 w-3.5 text-teal-600" />
                    {selectedTrain.lat.toFixed(3)}°N, {selectedTrain.lng.toFixed(3)}°E
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Current Speed</p>
                  <p className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-emerald-700">
                    <Gauge className="h-3.5 w-3.5" />
                    {selectedTrain.speedKmph} km/h
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Distance Progress</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900">
                    {selectedTrain.distanceCoveredKm} / {selectedTrain.distanceKm} km ({selectedTrain.progressPercent}%)
                  </p>
                </div>
              </div>

              <p className="mt-3 text-xs font-medium text-teal-800">
                {selectedTrain.liveMessage}
              </p>

              {/* Station-by-Station Live Timeline */}
              <div className="mt-4 space-y-2.5 border-l-2 border-teal-200 pl-4">
                {selectedTrain.stopTimeline.map((stop) => (
                  <div key={stop.code} className="relative flex items-center justify-between text-xs">
                    <span
                      className={`absolute -left-[22px] h-3 w-3 rounded-full ring-2 ring-white ${
                        stop.status === 'PASSED'
                          ? 'bg-teal-600'
                          : stop.status === 'CURRENT'
                          ? 'animate-pulse bg-emerald-500'
                          : 'bg-slate-300'
                      }`}
                    />
                    <div>
                      <span className="font-semibold text-slate-900">{stop.name}</span>{' '}
                      <span className="font-mono text-[11px] text-slate-500">({stop.code})</span>
                      <p className="text-[10px] text-slate-400">
                        {stop.distanceKm} km · Platform {stop.platform} ·{' '}
                        {stop.status === 'PASSED' ? 'Crossed' : stop.status === 'CURRENT' ? 'Approaching / Live' : 'Upcoming'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {formatTime(stop.eta)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Running Trains List */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <TrainFront className="h-4 w-4 text-teal-600" />
                Active Trains ({trains.length})
              </h2>
              <span className="text-[10px] text-slate-400">Click to track</span>
            </div>

            <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
              {trains.map((t) => {
                const key = trainKey(t);
                const active = selectedTrain && trainKey(selectedTrain) === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(key);
                    }}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600'
                        : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                            {t.trainNumber}
                          </span>
                          <span className="text-xs font-bold text-slate-900">{t.trainName}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {t.origin} → {t.destination} · {t.currentStation} → {t.nextStation}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.delayMinutes > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {t.delayMinutes > 0 ? `+${t.delayMinutes}m` : `${t.speedKmph} km/h`}
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all duration-700"
                        style={{ width: `${Math.max(4, t.progressPercent)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
