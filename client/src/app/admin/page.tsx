'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Layers,
  Percent,
  CheckCircle2,
  XCircle,
  IndianRupee,
  RefreshCw,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/auth';
import type { AdminAnalytics } from '@/lib/types';

function AnalyticsContent() {
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAnalytics();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cards = data
    ? [
        {
          label: 'Total Bundled Trips',
          value: String(data.totalBundledTrips),
          sub: `of ${data.totalItineraries} total itineraries`,
          icon: Layers,
          accent: 'bg-teal-50 text-teal-700',
        },
        {
          label: 'Bundle Attachment Rate',
          value: `${data.bundleAttachmentRate}%`,
          sub: 'PRD MVP target ≥ 35%',
          icon: Percent,
          accent: 'bg-sky-50 text-sky-700',
        },
        {
          label: 'Validated Scans',
          value: String(data.validatedScans),
          sub: 'Single-use verified legs',
          icon: CheckCircle2,
          accent: 'bg-emerald-50 text-emerald-700',
        },
        {
          label: 'Cancellations',
          value: String(data.cancellations),
          sub: 'Refunded optional legs',
          icon: XCircle,
          accent: 'bg-rose-50 text-rose-700',
        },
        {
          label: 'Gross Booking Volume',
          value: formatINR(data.grossBookingVolume),
          sub: 'Excludes refunded entries',
          icon: IndianRupee,
          accent: 'bg-amber-50 text-amber-700',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Operational Analytics</h1>
          <p className="text-sm text-slate-600">
            Live KPIs computed via MongoDB aggregation pipelines.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Running aggregation pipelines...
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(({ label, value, sub, icon: Icon, accent }) => (
            <div
              key={label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {label}
                </p>
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${accent}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{value}</p>
              <p className="mt-1 text-xs text-slate-500">{sub}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminAnalyticsPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <AnalyticsContent />
    </ProtectedRoute>
  );
}
