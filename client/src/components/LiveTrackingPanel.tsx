'use client';

import React, { useEffect, useState } from 'react';
import {
  TrainFront,
  CarFront,
  TramFront,
  Radio,
  Star,
  BatteryCharging,
  Clock,
  Navigation,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';
import { api } from '@/lib/api';
import { TrainLiveMap } from '@/components/TrainLiveMap';
import type { LiveTrackingLeg, LiveTrackingResponse } from '@/lib/types';

interface LiveTrackingPanelProps {
  itineraryId: string;
  isOffline: boolean;
}

const RIDE_STAGE_LABEL: Record<string, string> = {
  DRIVER_ASSIGNED: 'Driver Assigned',
  EN_ROUTE_TO_PICKUP: 'Driver En Route',
  ARRIVING: 'Arriving Now',
  ON_TRIP: 'On Trip',
  CANCELLED: 'Cancelled',
};

const RAIL_STAGE_LABEL: Record<string, string> = {
  ON_TIME: 'On Time',
  BOARDING_SOON: 'Boarding Soon',
  EN_ROUTE: 'Running Live',
  ARRIVED: 'Arrived',
  SCHEDULED: 'Scheduled',
  CANCELLED: 'Cancelled',
};

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function LiveTrackingPanel({ itineraryId, isOffline }: LiveTrackingPanelProps) {
  const [live, setLive] = useState<LiveTrackingResponse | null>(null);
  const [showStops, setShowStops] = useState(false);

  useEffect(() => {
    if (!itineraryId || isOffline) return;
    let active = true;

    const poll = async () => {
      try {
        const data = await api.getLiveTracking(itineraryId);
        if (active) setLive(data);
      } catch {
        // Silently ignore transient polling failures when offline/backgrounded
      }
    };

    poll();
    const timer = window.setInterval(() => {
      if (!document.hidden) poll();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [itineraryId, isOffline]);

  if (isOffline || !live || live.legs.length === 0) return null;

  const trackedLegs = live.legs.filter(
    (l) => l.status !== 'cancelled' && (l.type === 'rail' || l.type === 'ev_cab' || l.type === 'metro')
  );
  if (trackedLegs.length === 0) return null;

  return (
    <div className="mb-4 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <Radio className="h-3.5 w-3.5 animate-pulse" />
          </span>
          <h3 className="text-sm font-bold text-slate-900">Live Journey Tracker</h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ring-1 ${
            live.mode === 'live_api'
              ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
              : 'bg-amber-50 text-amber-800 ring-amber-200'
          }`}
        >
          {live.mode === 'live_api'
            ? `LIVE · ${live.providerLabel || 'Rail API'}`
            : live.providerLabel || 'Simulated live GPS'}{' '}
          · updates every 5s
        </span>
      </div>

      <div className="space-y-3">
        {trackedLegs.map((leg: LiveTrackingLeg) => {
          if (leg.type === 'rail') {
            const delay = leg.delayMinutes || 0;
            const stopTimeline = leg.stopTimeline || [];
            const pct = leg.progressPercent ?? 0;
            const hasCoords = typeof leg.lat === 'number' && typeof leg.lng === 'number';

            return (
              <div key={leg.legId} className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrainFront className="h-4 w-4 text-teal-600" />
                    <span className="text-xs font-bold text-slate-900">
                      {leg.trainNumber || 'HSR'} Live Location · PF {leg.platform || '1'}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      delay > 0
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {delay > 0 ? `Delayed +${delay}m` : RAIL_STAGE_LABEL[leg.stage || 'ON_TIME'] || 'On Time'}
                  </span>
                </div>

                {leg.liveMessage && (
                  <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                    {leg.liveMessage}
                  </p>
                )}

                {hasCoords && stopTimeline.length >= 2 && (
                  <TrainLiveMap
                    mode="corridor"
                    height={190}
                    selectedId={leg.legId}
                    trains={[
                      {
                        id: leg.legId,
                        trainNumber: leg.trainNumber || 'HSR',
                        trainName: leg.trainName || 'Express',
                        lat: leg.lat as number,
                        lng: leg.lng as number,
                        heading: leg.heading || 0,
                        speedKmph: leg.speedKmph || 0,
                        delayMinutes: delay,
                        stage: leg.stage,
                        stopTimeline,
                      },
                    ]}
                  />
                )}

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all duration-700"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    Covered: <strong className="text-slate-900">{leg.distanceCoveredKm ?? 0} km</strong> /{' '}
                    {leg.distanceKm ?? 0} km
                  </span>
                  <span>
                    Remaining: <strong className="text-slate-900">{leg.distanceRemainingKm ?? 0} km</strong>
                  </span>
                </div>

                {stopTimeline.length > 0 && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowStops((p) => !p)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-900"
                    >
                      {showStops ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      {showStops ? 'Hide' : 'Show'} Station-by-Station Timeline ({stopTimeline.length} stops)
                    </button>

                    {showStops && (
                      <div className="mt-2 space-y-2 border-l-2 border-teal-200 pl-3">
                        {stopTimeline.map((stop) => (
                          <div key={stop.code} className="relative flex items-center justify-between text-[11px]">
                            <span
                              className={`absolute -left-[18px] h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                                stop.status === 'PASSED'
                                  ? 'bg-teal-600'
                                  : stop.status === 'CURRENT'
                                  ? 'animate-pulse bg-emerald-500'
                                  : 'bg-slate-300'
                              }`}
                            />
                            <div>
                              <span className="font-semibold text-slate-900">{stop.name}</span>{' '}
                              <span className="font-mono text-[10px] text-slate-500">({stop.code})</span>
                              <span className="ml-2 text-[10px] text-slate-400">
                                {stop.distanceKm} km · PF {stop.platform}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] font-semibold text-slate-700">
                              {formatTime(stop.eta)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          }

          if (leg.type === 'ev_cab') {
            const pct = leg.progressPercent ?? 25;
            return (
              <div key={leg.legId} className="rounded-xl border border-emerald-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CarFront className="h-4 w-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-900">
                      {leg.direction === 'last_mile' ? 'Last-Mile' : 'First-Mile'} {leg.vehicleType || 'EV Cab'}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    <Navigation className="h-3 w-3" />
                    Partner EV Transfer · Est. {leg.etaMinutes} min (demo)
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {leg.driverName}{' '}
                      <span className="ml-1 inline-flex items-center gap-0.5 text-[11px] font-normal text-amber-600">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {leg.driverRating || 4.9}
                      </span>
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {leg.vehicleNumber} ·{' '}
                      <span className="inline-flex items-center gap-0.5 text-emerald-700">
                        <BatteryCharging className="h-3 w-3" /> {leg.batteryPercent || 86}%
                      </span>
                    </p>
                  </div>
                  {leg.pickupPin && (
                    <div className="rounded-lg bg-slate-900 px-2.5 py-1 text-center">
                      <p className="text-[9px] uppercase tracking-wider text-slate-400">Ride OTP</p>
                      <p className="font-mono text-sm font-bold tracking-widest text-teal-300">
                        {leg.pickupPin}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-700"
                    style={{ width: `${Math.max(8, pct)}%` }}
                  />
                </div>
                {leg.pickupPoint && (
                  <p className="mt-1 text-[10px] text-slate-500">Pickup: {leg.pickupPoint}</p>
                )}
                {leg.deepLinks && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {leg.deepLinks.uberDeepLink && (
                      <a
                        href={leg.deepLinks.uberDeepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                      >
                        Open in Uber
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {leg.deepLinks.googleMapsUrl && (
                      <a
                        href={leg.deepLinks.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Google Maps Route
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          }

          // Metro
          return (
            <div key={leg.legId} className="rounded-xl border border-sky-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: leg.color || '#0284c7' }}
                  />
                  <TramFront className="h-4 w-4 text-sky-600" />
                  <span className="text-xs font-bold text-slate-900">{leg.lineName}</span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                  <Clock className="h-3 w-3" />
                  Open-Entry 24h Pass · Est. every {leg.headwayMinutes || 5}m
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">
                {leg.network} · {leg.gateLane}
              </p>
              {leg.deepLinks && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {leg.deepLinks.googleMapsTransitUrl && (
                    <a
                      href={leg.deepLinks.googleMapsTransitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-800 hover:bg-sky-100"
                    >
                      Live Timings (Google Maps)
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {leg.deepLinks.officialPortalUrl && (
                    <a
                      href={leg.deepLinks.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Official Site
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
