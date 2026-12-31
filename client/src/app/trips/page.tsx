'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Receipt, ChevronDown, ChevronUp, Compass, Printer } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatDateTime, formatINR, legTypeLabel } from '@/lib/auth';
import type { Itinerary } from '@/lib/types';

const SAC_CODE_BY_TYPE: Record<string, string> = {
  rail: '996421',
  ev_cab: '996412',
  metro: '996411',
  locker: '996729',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openGSTInvoice(it: Itinerary, travelerName: string, travelerEmail: string) {
  const win = window.open('', '_blank', 'width=820,height=920');
  if (!win) return;

  const rowsHtml = (it.legs || [])
    .map((leg) => {
      const halfGst = leg.gstAmount / 2;
      return `
        <tr>
          <td>${escapeHtml(leg.title)}</td>
          <td style="font-family:monospace;">${SAC_CODE_BY_TYPE[leg.type] || '996499'}</td>
          <td>${escapeHtml(legTypeLabel(leg.type))}</td>
          <td style="text-transform:capitalize;">${escapeHtml(leg.status)}</td>
          <td style="text-align:right;font-family:monospace;">${formatINR(leg.fareAmount)}</td>
          <td style="text-align:right;font-family:monospace;">${formatINR(halfGst)}</td>
          <td style="text-align:right;font-family:monospace;">${formatINR(halfGst)}</td>
          <td style="text-align:right;font-family:monospace;font-weight:700;">${formatINR(
            leg.fareAmount + leg.gstAmount
          )}</td>
        </tr>`;
    })
    .join('');

  const invoiceNo = `RLO-INV-${it._id.slice(-8).toUpperCase()}`;
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>GST Invoice ${invoiceNo}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 36px; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 3px solid #0d9488; padding-bottom: 16px; }
    h1 { margin: 0; font-size: 24px; }
    .muted { color: #64748b; font-size: 12px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 20px 0; font-size: 13px; background: #f8fafc; padding: 14px; border-radius: 10px; border: 1px solid #e2e8f0; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
    th { background: #0f172a; color: #fff; text-align: left; padding: 8px; }
    td { padding: 8px; border-bottom: 1px solid #e2e8f0; }
    .totals { margin-top: 18px; margin-left: auto; width: 280px; font-size: 13px; }
    .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
    .grand { border-top: 2px solid #0f172a; font-weight: 800; font-size: 15px; padding-top: 8px !important; margin-top: 4px; }
    .note { margin-top: 32px; font-size: 11px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
    @media print { .no-print { display: none; } body { margin: 16px; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>RailLink <span style="color:#0d9488;">One</span></h1>
      <div class="muted">Multi-Modal Rail Connector · B2B MaaS Platform</div>
      <div class="muted">Tax Invoice (Simulated MVP Receipt)</div>
    </div>
    <div style="text-align:right;">
      <div style="font-weight:700;font-family:monospace;">${invoiceNo}</div>
      <div class="muted">Issued: ${escapeHtml(formatDateTime(it.createdAt))}</div>
      <div class="muted">Backup PIN: <strong>${escapeHtml(it.backupPin)}</strong></div>
    </div>
  </div>
  <div class="meta">
    <div>
      <div class="muted">BILLED TO</div>
      <strong>${escapeHtml(travelerName)}</strong><br/>
      <span>${escapeHtml(travelerEmail)}</span>
    </div>
    <div>
      <div class="muted">JOURNEY DETAILS</div>
      <strong>${escapeHtml(it.origin)} → ${escapeHtml(it.destination)}</strong><br/>
      <span style="text-transform:capitalize;">Status: ${escapeHtml(it.status.replace('_', ' '))}</span>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Service Leg</th>
        <th>SAC</th>
        <th>Mode</th>
        <th>Status</th>
        <th style="text-align:right;">Taxable</th>
        <th style="text-align:right;">CGST</th>
        <th style="text-align:right;">SGST</th>
        <th style="text-align:right;">Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div><span>Taxable Subtotal</span><span style="font-family:monospace;">${formatINR(it.baseTotal)}</span></div>
    <div><span>CGST (50%)</span><span style="font-family:monospace;">${formatINR(it.gstTotal / 2)}</span></div>
    <div><span>SGST (50%)</span><span style="font-family:monospace;">${formatINR(it.gstTotal / 2)}</span></div>
    <div class="grand"><span>Grand Total</span><span style="font-family:monospace;">${formatINR(it.grandTotal)}</span></div>
  </div>
  <div class="note">
    GST Rates applied per transit mode: High-Speed Rail 5%, EV Cab 5%, Metro Pass 0% (exempt), Smart Luggage Locker 18%.
    This is a computer-generated receipt from RailLink One MVP v1.0.
  </div>
  <div class="no-print" style="margin-top:20px;text-align:right;">
    <button onclick="window.print()" style="background:#0d9488;color:#fff;border:none;padding:10px 18px;border-radius:8px;font-weight:600;cursor:pointer;">Print / Save as PDF</button>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

function TripsContent() {
  const { user } = useAuth();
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
          <h1 className="text-2xl font-bold text-slate-900">Trip History &amp; GST Receipts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Access active QR passes, expandable GST breakdowns, and printable tax invoices.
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
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : it._id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        GST Receipt
                        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openGSTInvoice(it, user?.name || 'Traveler', user?.email || '')
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Invoice PDF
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
                          <th className="py-1.5">SAC</th>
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
                            <td className="py-2 font-mono text-slate-500">
                              {SAC_CODE_BY_TYPE[leg.type] || '996499'}
                            </td>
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
