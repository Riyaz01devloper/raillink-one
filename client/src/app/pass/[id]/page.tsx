'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { QRViewer } from '@/components/QRViewer';
import { LegCard } from '@/components/LegCard';
import { LiveTrackingPanel } from '@/components/LiveTrackingPanel';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/auth';
import { useOfflinePass } from '@/hooks/useOfflinePass';
import { useToast } from '@/hooks/useToast';
import type { PassDetailResponse } from '@/lib/types';

function PassContent() {
  const params = useParams<{ id: string }>();
  const itineraryId = params?.id || '';
  const { cachedPass, isOffline, savePass } = useOfflinePass(itineraryId);
  const { showToast } = useToast();

  const [pass, setPass] = useState<PassDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPass = useCallback(async () => {
    if (!itineraryId) return;
    setError(null);
    try {
      const data = await api.getItinerary(itineraryId);
      setPass(data);
      savePass(data);
    } catch (err: any) {
      if (cachedPass) {
        setPass(cachedPass);
        showToast("You're offline — showing your saved QR pass and 6-digit Backup PIN.", 'info');
      } else {
        setError(err.message || 'Unable to connect to the server. Check your internet connection and try again.');
        if (err.code === 'NETWORK_ERROR') {
          showToast(err.message, 'error', { label: 'Retry', onClick: loadPass });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [itineraryId, savePass, cachedPass]);

  useEffect(() => {
    loadPass();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itineraryId]);

  const activePass = pass || cachedPass;

  const handleRefreshQR = async () => {
    setRefreshing(true);
    try {
      const res = await api.refreshQR(itineraryId);
      if (activePass) {
        const updated = { ...activePass, qrToken: res.qrToken };
        setPass(updated);
        savePass(updated);
      }
      showToast('Dynamic QR token rotated (15m TTL)', 'success');
    } catch (err: any) {
      showToast(
        err.message || "This QR code couldn't be refreshed right now.",
        'error',
        { label: 'Refresh QR', onClick: handleRefreshQR }
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleCancelLeg = async (legId: string) => {
    setCancellingId(legId);
    try {
      await api.cancelLeg(itineraryId, legId);
      showToast('Optional add-on cancelled & refunded in ledger. Main rail/metro remain valid.', 'success');
      const fresh = await api.getItinerary(itineraryId);
      setPass(fresh);
      savePass(fresh);
    } catch (err: any) {
      showToast(err.message || 'Cancellation failed', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  if (loading && !activePass) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm text-slate-500">
        Loading dynamic pass...
      </div>
    );
  }

  if (!activePass) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
        <p className="mt-2 text-sm text-rose-700">{error || 'Pass not found'}</p>
        <Link href="/trips" className="mt-4 inline-block text-sm font-medium text-teal-700 underline">
          Back to My Trips
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-center justify-between">
        <Link
          href="/trips"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          My Trips
        </Link>
        <span className="font-mono text-xs text-slate-500">ID: {activePass.itinerary._id}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <QRViewer
            itinerary={activePass.itinerary}
            qrToken={activePass.qrToken}
            isOffline={isOffline}
            cachedAt={cachedPass?.cachedAt}
            refreshing={refreshing}
            onRefresh={handleRefreshQR}
          />

          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
            <div className="flex justify-between py-1 text-slate-600">
              <span>Base Total</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(activePass.itinerary.baseTotal)}
              </span>
            </div>
            <div className="flex justify-between py-1 text-slate-600">
              <span>GST Total</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(activePass.itinerary.gstTotal)}
              </span>
            </div>
            <div className="mt-1 flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono">{formatINR(activePass.itinerary.grandTotal)}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <LiveTrackingPanel itineraryId={activePass.itinerary._id} isOffline={isOffline} />
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Live Journey Timeline</h2>
            <p className="mt-0.5 mb-4 text-xs text-slate-500">
              Expand any leg for legacy sub-QR/reference codes. Cancel optional EV cab or locker
              legs independently without affecting rail or metro passes.
            </p>
            <div className="space-y-3">
              {activePass.legs.map((leg) => (
                <LegCard
                  key={leg._id}
                  leg={leg}
                  onCancel={isOffline ? undefined : handleCancelLeg}
                  cancelling={cancellingId === leg._id}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PassPage() {
  return (
    <ProtectedRoute allowedRoles={['traveler', 'admin']}>
      <PassContent />
    </ProtectedRoute>
  );
}
