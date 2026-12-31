'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  QrCode,
  KeyRound,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Camera,
  CameraOff,
} from 'lucide-react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/auth';
import { useToast } from '@/hooks/useToast';
import type { LegType, ValidationResponse } from '@/lib/types';

export default function ValidatorPage() {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'qr' | 'pin'>('qr');
  const [checkpointType, setCheckpointType] = useState<LegType>('rail');
  const [qrToken, setQrToken] = useState('');
  const [backupPin, setBackupPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ValidationResponse | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ status?: number; code?: string; message: string } | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const [scanning, setScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const executeVerify = useCallback(
    async (payload: { qrToken: string | null; backupPin: string | null }) => {
      setLoading(true);
      setResult(null);
      setErrorInfo(null);
      setLatencyMs(null);
      const start = performance.now();

      try {
        const data = await api.verifyCheckpoint({
          checkpointType,
          qrToken: payload.qrToken,
          backupPin: payload.backupPin,
        });
        setLatencyMs(Math.round(performance.now() - start));
        setResult(data);
      } catch (err: any) {
        setLatencyMs(Math.round(performance.now() - start));
        const message =
          err.message || 'Something went wrong on our end. Please try again in a moment.';
        setErrorInfo({ status: err.status, code: err.code, message });
        if (err.code === 'NETWORK_ERROR') {
          showToast(message, 'error', {
            label: 'Retry',
            onClick: () => executeVerify(payload),
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [checkpointType, showToast]
  );

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeVerify({
      qrToken: mode === 'qr' ? qrToken.trim() : null,
      backupPin: mode === 'pin' ? backupPin.trim() : null,
    });
  };

  const startCamera = async () => {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
      showToast(
        'Camera QR scanning is not supported in this browser. Please use Chrome/Edge on mobile, paste the JWT, or use the 6-digit PIN.',
        'info'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      window.setTimeout(async () => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const DetectorCtor = (window as any).BarcodeDetector;
        const detector = new DetectorCtor({ formats: ['qr_code'] });

        const detectFrame = async () => {
          if (!videoRef.current || !streamRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const scannedValue = String(codes[0].rawValue).trim();
              setQrToken(scannedValue);
              stopCamera();
              showToast('QR code scanned! Verifying access...', 'success');
              await executeVerify({ qrToken: scannedValue, backupPin: null });
              return;
            }
          } catch {
            // Keep scanning next frame
          }
          rafRef.current = requestAnimationFrame(detectFrame);
        };

        rafRef.current = requestAnimationFrame(detectFrame);
      }, 100);
    } catch {
      stopCamera();
      showToast(
        'Could not access the camera. Please allow camera permission or paste the QR JWT manually.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Checkpoint QR &amp; Backup PIN Validator</h1>
        <p className="text-sm text-slate-600">
          Scan with your device camera, paste a 15m QR JWT, or enter a 6-digit backup PIN (target
          &le; 500 ms).
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('qr')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold ${
                mode === 'qr' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <QrCode className="h-4 w-4" />
              QR JWT
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('pin');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold ${
                mode === 'pin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <KeyRound className="h-4 w-4" />
              6-Digit PIN
            </button>
          </div>

          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Checkpoint Mode
              </label>
              <select
                value={checkpointType}
                onChange={(e) => setCheckpointType(e.target.value as LegType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
              >
                <option value="rail">Rail Gate (BOARD_TRAIN)</option>
                <option value="ev_cab">EV Cab Pickup (START_EV_CAB)</option>
                <option value="metro">Metro Turnstile (ALLOW_METRO_ENTRY)</option>
                <option value="locker">Smart Locker (UNLOCK_LOCKER)</option>
              </select>
            </div>

            {mode === 'qr' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase text-slate-600">
                    Signed QR JWT Payload
                  </label>
                  <button
                    type="button"
                    onClick={scanning ? stopCamera : startCamera}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                      scanning
                        ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                    }`}
                  >
                    {scanning ? (
                      <>
                        <CameraOff className="h-3.5 w-3.5" /> Stop Camera
                      </>
                    ) : (
                      <>
                        <Camera className="h-3.5 w-3.5" /> Scan with Camera
                      </>
                    )}
                  </button>
                </div>

                {scanning && (
                  <div className="overflow-hidden rounded-xl border-2 border-teal-500 bg-slate-900">
                    <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
                  </div>
                )}

                <textarea
                  required
                  rows={4}
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                  placeholder="Scan with camera above or paste QR JWT copied from /pass/[id]"
                  className="w-full rounded-lg border border-slate-300 p-3 font-mono text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  6-Digit Backup PIN
                </label>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  value={backupPin}
                  onChange={(e) => setBackupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="482910"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.35em] outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'Verifying...' : 'Verify Access'}
            </button>
          </form>
        </div>

        <div className="space-y-4">
          {result && (
            <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-6">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600" />
                <div>
                  <h2 className="text-lg font-bold text-emerald-900">ACCESS GRANTED</h2>
                  <p className="mt-1 font-mono text-sm font-semibold text-emerald-800">
                    Action: {result.action}
                  </p>
                  <div className="mt-3 space-y-1 text-xs text-emerald-900">
                    <p>Itinerary ID: <span className="font-mono">{result.itineraryId}</span></p>
                    <p>Leg ID: <span className="font-mono">{result.legId}</span></p>
                    <p>Validated At: {formatDateTime(result.validatedAt)}</p>
                    {latencyMs !== null && <p>Latency: <strong>{latencyMs} ms</strong></p>}
                  </div>
                  <pre className="mt-3 overflow-x-auto rounded-lg bg-white/80 p-2.5 font-mono text-[11px] text-slate-800">
                    {JSON.stringify(result.metadata, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {errorInfo && (
            <div className="rounded-2xl border-2 border-rose-500 bg-rose-50 p-6">
              <div className="flex items-start gap-3">
                <XCircle className="h-8 w-8 shrink-0 text-rose-600" />
                <div>
                  <h2 className="text-lg font-bold text-rose-900">
                    ACCESS DENIED {errorInfo.status ? `(${errorInfo.status})` : ''}
                  </h2>
                  <p className="mt-1 text-sm text-rose-800">{errorInfo.message}</p>
                  <p className="mt-2 font-mono text-xs text-rose-700">
                    Code: {errorInfo.code || 'DENIED'}
                    {latencyMs !== null ? ` · ${latencyMs} ms` : ''}
                  </p>
                </div>
              </div>
            </div>
          )}

          {!result && !errorInfo && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              Scan result will appear here with checkpoint action code and latency.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
