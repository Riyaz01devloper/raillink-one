'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Receipt, ChevronDown, ChevronUp, Compass } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatDateTime, formatINR, legTypeLabel } from '@/lib/auth';
import type { Itinerary } from '@/lib/types';

function TripsContent() {
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMyItineraries()
      .then((res) => setItineraries(res.itineraries))
      .catch((err) => setError(err.message || 'Unable to load trips'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Trip History & GST Receipts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Access active QR passes and expandable GST-itemized fare receipts.
          </p>
        </div>
        <Link
          href="/planner"
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
        >
          <Compass className="h-4 w-4" />
          Plan New Trip
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading booking history...
        </div>
      ) : itineraries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          No trips booked yet. Start from the Trip Planner to issue your first unified QR pass.
        </div>
      ) : (
        <div className="space-y-4">
          {itineraries.map((it) => {
            const expanded = expandedId === it._id;
            return (
              <div
                key={it._id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 p-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">
                        PIN: <strong className="text-slate-900">{it.backupPin}</strong>
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-slate-700">
                        {it.status.replace('_', ' ')}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                      {it.origin} → {it.destination}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Booked {formatDateTime(it.createdAt)} · {(it.legs || []).length} legs
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <p className="text-lg font-bold text-slate-900">{formatINR(it.grandTotal)}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : it._id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        GST Receipt
                        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      <Link
                        href={`/pass/${it._id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        Open Pass <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-slate-100 bg-slate-50 p-5 text-xs">
                    <table className="min-w-full divide-y divide-slate-200 text-left">
                      <thead className="text-slate-500">
                        <tr>
                          <th className="py-1.5">Leg</th>
                          <th className="py-1.5">Mode</th>
                          <th className="py-1.5">Status</th>
                          <th className="py-1.5 text-right">Base</th>
                          <th className="py-1.5 text-right">GST</th>
                          <th className="py-1.5 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(it.legs || []).map((leg) => (
                          <tr key={leg._id}>
                            <td className="py-2 font-medium text-slate-800">{leg.title}</td>
                            <td className="py-2 text-slate-600">{legTypeLabel(leg.type)}</td>
                            <td className="py-2 capitalize text-slate-600">{leg.status}</td>
                            <td className="py-2 text-right font-mono">{formatINR(leg.fareAmount)}</td>
                            <td className="py-2 text-right font-mono">{formatINR(leg.gstAmount)}</td>
                            <td className="py-2 text-right font-mono font-semibold">
                              {formatINR(leg.fareAmount + leg.gstAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="mt-3 flex justify-end gap-6 border-t border-slate-200 pt-2 font-mono text-slate-900">
                      <span>Base: {formatINR(it.baseTotal)}</span>
                      <span>GST: {formatINR(it.gstTotal)}</span>
                      <span className="font-bold">Grand: {formatINR(it.grandTotal)}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function TripsPage() {
  return (
    <ProtectedRoute allowedRoles={['traveler']}>
      <TripsContent />
    </ProtectedRoute>
  );
}
