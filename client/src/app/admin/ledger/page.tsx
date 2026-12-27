'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { formatINR, legTypeLabel } from '@/lib/auth';
import type { Itinerary, ItineraryLeg, LedgerResponse, Partner } from '@/lib/types';

function LedgerContent() {
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partnerId, setPartnerId] = useState('');
  const [legType, setLegType] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getPartners()
      .then((res) => setPartners(res.partners))
      .catch(() => {});
  }, []);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getLedger({
        partnerId: partnerId || undefined,
        legType: legType || undefined,
        status: status || undefined,
      });
      setLedger(data);
    } catch (err: any) {
      setError(err.message || 'Unable to load ledger');
    } finally {
      setLoading(false);
    }
  }, [partnerId, legType, status]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Settlement & Revenue Split Ledger</h1>
          <p className="text-sm text-slate-600">
            Deterministic GST, platform commission, and net partner payouts per leg.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={partnerId}
            onChange={(e) => setPartnerId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="">All Partners</option>
            {partners.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={legType}
            onChange={(e) => setLegType(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="">All Modes</option>
            <option value="rail">Rail</option>
            <option value="ev_cab">EV Cab</option>
            <option value="metro">Metro</option>
            <option value="locker">Locker</option>
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="settled">Settled</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Corridor</th>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">Gross</th>
                <th className="px-4 py-3 text-right">GST</th>
                <th className="px-4 py-3 text-right">Platform Fee</th>
                <th className="px-4 py-3 text-right">Net Payout</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Loading ledger entries...
                  </td>
                </tr>
              ) : !ledger || ledger.entries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No matching settlement entries.
                  </td>
                </tr>
              ) : (
                ledger.entries.map((entry) => {
                  const itin = entry.itineraryId as Itinerary;
                  const leg = entry.legId as ItineraryLeg;
                  const partner = entry.partnerId as Partner;
                  return (
                    <tr key={entry._id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">
                        {itin?.origin ? `${itin.origin} → ${itin.destination}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                        {partner?.name || '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {leg?.type ? legTypeLabel(leg.type) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs">
                        {formatINR(entry.grossAmount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-slate-600">
                        {formatINR(entry.gstAmount)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs text-amber-700">
                        {formatINR(entry.platformFee)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-bold text-slate-900">
                        {formatINR(entry.netPayout)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            entry.status === 'refunded'
                              ? 'bg-rose-50 text-rose-700'
                              : entry.status === 'settled'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {entry.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {ledger && ledger.entries.length > 0 && (
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                <tr>
                  <td colSpan={3} className="px-4 py-3 text-xs uppercase text-slate-600">
                    Totals ({ledger.summary.count} rows)
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {formatINR(ledger.summary.grossAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {formatINR(ledger.summary.gstAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-amber-700">
                    {formatINR(ledger.summary.platformFee)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-slate-900">
                    {formatINR(ledger.summary.netPayout)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

export default function AdminLedgerPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <LedgerContent />
    </ProtectedRoute>
  );
}
