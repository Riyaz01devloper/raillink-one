'use client';

import React, { useState } from 'react';
import {
  TrainFront,
  CarFront,
  TramFront,
  LockKeyhole,
  ChevronDown,
  ChevronUp,
  XCircle,
} from 'lucide-react';
import { formatDateTime, formatINR, legTypeLabel } from '@/lib/auth';
import type { ItineraryLeg, Partner } from '@/lib/types';

interface LegCardProps {
  leg: ItineraryLeg;
  onCancel?: (legId: string) => void;
  cancelling?: boolean;
}

const statusClasses: Record<string, string> = {
  confirmed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  validated: 'bg-teal-50 text-teal-800 ring-teal-200',
  delayed: 'bg-amber-50 text-amber-800 ring-amber-200',
  cancelled: 'bg-rose-50 text-rose-700 ring-rose-200',
};

export function LegCard({ leg, onCancel, cancelling = false }: LegCardProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const Icon =
    leg.type === 'rail'
      ? TrainFront
      : leg.type === 'ev_cab'
      ? CarFront
      : leg.type === 'metro'
      ? TramFront
      : LockKeyhole;

  const partnerName =
    typeof leg.partnerId === 'object' && leg.partnerId
      ? (leg.partnerId as Partner).name
      : 'Transit Partner';

  const canCancel =
    onCancel &&
    (leg.type === 'ev_cab' || leg.type === 'locker') &&
    leg.status === 'confirmed';

  const meta = leg.metadata || {};

  return (
    <div
      className={`rounded-2xl border p-4 transition ${
        leg.status === 'cancelled'
          ? 'border-slate-200 bg-slate-50 opacity-75'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              leg.status === 'cancelled'
                ? 'bg-slate-200 text-slate-500'
                : leg.type === 'rail'
                ? 'bg-slate-900 text-teal-400'
                : leg.type === 'ev_cab'
                ? 'bg-emerald-100 text-emerald-700'
                : leg.type === 'metro'
                ? 'bg-sky-100 text-sky-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                className={`text-sm font-semibold ${
                  leg.status === 'cancelled' ? 'text-slate-500 line-through' : 'text-slate-900'
                }`}
              >
                {leg.title}
              </h3>
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                  statusClasses[leg.status] || statusClasses.confirmed
                }`}
              >
                {leg.status}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {partnerName} · {formatDateTime(leg.scheduledTime)}
            </p>
            {leg.validatedAt && (
              <p className="mt-1 text-xs font-medium text-teal-700">
                Validated at {formatDateTime(leg.validatedAt)}
              </p>
            )}
          </div>
        </div>

        <div className="text-right">
          <p className="text-sm font-bold text-slate-900">
            {formatINR(leg.fareAmount + leg.gstAmount)}
          </p>
          <p className="text-[11px] text-slate-500">
            Base {formatINR(leg.fareAmount)} + GST {formatINR(leg.gstAmount)}
          </p>
        </div>
      </div>

      {/* Actions row */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => setDrawerOpen((p) => !p)}
          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
        >
          {drawerOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Legacy Sub-QR / Reference Code
        </button>

        {canCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={() => onCancel(leg._id)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60"
          >
            <XCircle className="h-3.5 w-3.5" />
            {cancelling ? 'Cancelling...' : 'Cancel Add-on'}
          </button>
        )}
      </div>

      {/* Expandable legacy drawer */}
      {drawerOpen && (
        <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-700">
          <p className="font-semibold uppercase text-slate-900">
            {legTypeLabel(leg.type)} Legacy Ref: {meta.legacyCode || leg._id.slice(-8).toUpperCase()}
          </p>
          <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
            {meta.pnr && <p>PNR: <strong>{meta.pnr}</strong></p>}
            {meta.coach && <p>Coach/Seat: <strong>{meta.coach} / {meta.seat}</strong></p>}
            {meta.pickupPin && <p>EV Pickup PIN: <strong>{meta.pickupPin}</strong></p>}
            {meta.vehicleNumber && <p>Vehicle: <strong>{meta.vehicleNumber}</strong></p>}
            {meta.entryCode && <p>Metro Entry: <strong>{meta.entryCode}</strong></p>}
            {meta.lockerUnit && <p>Locker Unit: <strong>{meta.lockerUnit}</strong></p>}
            {meta.lockerPin && <p>Locker PIN: <strong>{meta.lockerPin}</strong></p>}
            {meta.station && <p>Station: <strong>{meta.station}</strong></p>}
          </div>
        </div>
      )}
    </div>
  );
}
