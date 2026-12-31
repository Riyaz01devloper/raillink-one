'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ClockAlert, RefreshCw, CarFront, CheckCircle2 } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/auth';
import { useToast } from '@/hooks/useToast';
import type { DelayRailLegItem } from '@/lib/types';

function DelaysContent() {
  const { showToast } = useToast();
  const [legs, setLegs] = useState<DelayRailLegItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [delayMinutes, setDelayMinutes] = useState<Record<string, number>>({});
  const [delayReasons, setDelayReasons] = useState<Record<string, string>>({});
  const [broadcastingId, setBroadcastingId] = useState<string | null>(null);

  const loadLegs = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getDelayRailLegs();
      setLegs(data.railLegs);
    } catch (err: any) {
      showToast(err.message || 'Unable to load active rail legs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadLegs();
  }, [loadLegs]);

  const handleBroadcast = async (legId: string) => {
    const mins = delayMinutes[legId] || 30;
    setBroadcastingId(legId);
    try {
      const res = await api.broadcastDelay({
        railLegId: legId,
        delayMinutes: mins,
        reason: delayReasons[legId]?.trim() || `Train delayed by ${mins} min`,
      });
      showToast(
        `Delay (+${mins} min) broadcasted. Shifted ${res.shiftedLastMileCabCount} linked last-mile EV cab leg(s).`,
        'success'
      );
      await loadLegs();
    } catch (err: any) {
      showToast(err.message || 'Unable to broadcast delay.', 'error');
    } finally {
      setBroadcastingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Delay &amp; Disruption Console</h1>
          <p className="text-sm text-slate-600">
            Flag high-speed rail delays (&ge;15 min) to automatically shift linked last-mile EV cab
            pickup windows.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLegs}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading active rail legs...
        </div>
      ) : legs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
          No active confirmed/delayed rail legs right now.
        </div>
      ) : (
        <div className="space-y-4">
          {legs.map((leg) => {
            const currentDelay = delayMinutes[leg._id] ?? 30;
            return (
              <div
                key={leg._id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-700">
                        {leg.itineraryId
                          ? `${leg.itineraryId.origin} → ${leg.itineraryId.destination}`
                          : 'CORRIDOR'}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          leg.status === 'delayed'
                            ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                            : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        }`}
                      >
                        {leg.status}
                      </span>
                      {leg.metadata?.delayMinutes ? (
                        <span className="font-mono text-xs font-semibold text-amber-700">
                          +{leg.metadata.delayMinutes}m
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-1 text-base font-bold text-slate-900">{leg.title}</h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {leg.partnerId?.name || 'Rail Partner'} · Scheduled{' '}
                      <strong>{formatDateTime(leg.scheduledTime)}</strong>
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <CarFront className="h-3.5 w-3.5 text-emerald-600" />
                      {leg.linkedLastMileCabs.length} linked last-mile EV cab(s) will auto-shift
                    </p>
                  </div>

                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[260px]">
                    <div className="flex gap-1.5">
                      {[15, 30, 45, 60].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setDelayMinutes((prev) => ({ ...prev, [leg._id]: m }))
                          }
                          className={`flex-1 rounded-lg border px-2 py-1 font-mono text-xs font-semibold ${
                            currentDelay === m
                              ? 'border-amber-600 bg-amber-500 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          +{m}m
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={delayReasons[leg._id] || ''}
                      onChange={(e) =>
                        setDelayReasons((prev) => ({ ...prev, [leg._id]: e.target.value }))
                      }
                      placeholder="Optional reason (e.g. signal clearance)"
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      disabled={broadcastingId === leg._id}
                      onClick={() => handleBroadcast(leg._id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                    >
                      <ClockAlert className="h-3.5 w-3.5" />
                      {broadcastingId === leg._id
                        ? 'Broadcasting...'
                        : `Broadcast +${currentDelay} min Delay`}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminDelaysPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <DelaysContent />
    </ProtectedRoute>
  );
}
