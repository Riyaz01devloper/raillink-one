'use client';

import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { RefreshCw, Copy, Check, WifiOff, ShieldCheck } from 'lucide-react';
import { formatCountdown } from '@/lib/auth';
import type { Itinerary, QRToken } from '@/lib/types';

interface QRViewerProps {
  itinerary: Itinerary;
  qrToken: QRToken | null;
  isOffline: boolean;
  cachedAt?: string;
  refreshing: boolean;
  onRefresh: () => void;
}

export function QRViewer({
  itinerary,
  qrToken,
  isOffline,
  cachedAt,
  refreshing,
  onRefresh,
}: QRViewerProps) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (!qrToken?.expiresAt) {
      setSecondsLeft(0);
      return;
    }

    const tick = () => {
      const diff = Math.floor((new Date(qrToken.expiresAt).getTime() - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, diff));
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [qrToken?.expiresAt]);

  const copyPin = async () => {
    await navigator.clipboard.writeText(itinerary.backupPin);
    setCopiedPin(true);
    setTimeout(() => setCopiedPin(false), 1800);
  };

  const copyJwt = async () => {
    if (!qrToken?.signedPayload) return;
    await navigator.clipboard.writeText(qrToken.signedPayload);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 1800);
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-slate-900 px-6 py-5 text-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-400">
              Dynamic Unified QR Pass
            </p>
            <h2 className="mt-1 text-xl font-bold">
              {itinerary.origin} → {itinerary.destination}
            </h2>
          </div>
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium capitalize text-teal-300">
            {itinerary.status.replace('_', ' ')}
          </span>
        </div>

        {isOffline && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-500/15 px-3 py-2 text-xs text-sky-100">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-sky-300" />
            <span>
              You&apos;re offline — showing your saved QR pass and 6-digit Backup PIN.
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-col items-center px-6 py-6">
        {qrToken && !qrToken.isRevoked && itinerary.status !== 'cancelled' ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-inner">
            <QRCodeSVG value={qrToken.signedPayload} size={210} level="M" />
          </div>
        ) : (
          <div className="flex h-52 w-52 items-center justify-center rounded-2xl border-2 border-dashed border-rose-200 bg-rose-50 p-4 text-center text-sm font-medium text-rose-700">
            QR pass revoked or cancelled
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 rounded-full bg-teal-50 px-4 py-1.5 text-xs font-medium text-teal-800">
          <ShieldCheck className="h-4 w-4 text-teal-600" />
          <span>15m JWT expires in</span>
          <span className="font-mono text-sm font-bold">{formatCountdown(secondsLeft)}</span>
        </div>

        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            disabled={refreshing || isOffline || itinerary.status === 'cancelled'}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh QR
          </button>
          <button
            type="button"
            onClick={copyJwt}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            {copiedToken ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedToken ? 'JWT Copied' : 'Copy QR JWT'}
          </button>
        </div>
      </div>

      <div className="border-t border-dashed border-slate-300 bg-slate-50 px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <WifiOff className="h-3.5 w-3.5 text-amber-600" />
              6-Digit Offline Backup PIN
            </p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-[0.28em] text-slate-900">
              {itinerary.backupPin}
            </p>
          </div>
          <button
            type="button"
            onClick={copyPin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
          >
            {copiedPin ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedPin ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Cached locally in your browser for underground metro dead zones or dead batteries.
        </p>
      </div>
    </div>
  );
}
