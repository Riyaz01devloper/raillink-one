'use client';

import Link from 'next/link';
import {
  TrainFront,
  CarFront,
  TramFront,
  LockKeyhole,
  QrCode,
  ArrowRight,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

export default function HomePage() {
  const { user } = useAuth();
  const primaryHref = !user
    ? '/login'
    : user.role === 'admin'
    ? '/admin'
    : user.role === 'partner'
    ? '/admin/validator'
    : '/planner';

  return (
    <div>
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="bg-transit-grid absolute inset-0 opacity-60" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:flex lg:items-center lg:justify-between lg:gap-12 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">
              White-Label B2B MaaS · MVP v1.0
            </span>
            <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
              High-Speed Rail, EV Cabs, Metro & Lockers in{' '}
              <span className="text-teal-400">one dynamic QR pass.</span>
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              One atomic checkout, authoritative GST & commission settlements, offline-cached
              passes with 6-digit backup PINs, and sub-500 ms turnstile validation.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={primaryHref}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-teal-400"
              >
                {user ? 'Open Dashboard' : 'Sign In to Get Started'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user && (
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Create Traveler Account
                </Link>
              )}
            </div>
          </div>

          <div className="mt-10 grid w-full max-w-sm grid-cols-2 gap-3 lg:mt-0">
            {[
              { icon: TrainFront, label: 'High-Speed Rail', sub: '5% GST · 2% fee', color: 'text-teal-400' },
              { icon: CarFront, label: 'EV Cabs', sub: '5% GST · 5% fee', color: 'text-emerald-400' },
              { icon: TramFront, label: 'Metro Pass', sub: '0% GST · 2% fee', color: 'text-sky-400' },
              { icon: LockKeyhole, label: 'Smart Locker', sub: '18% GST · 5% fee', color: 'text-amber-400' },
            ].map(({ icon: Icon, label, sub, color }) => (
              <div
                key={label}
                className="rounded-2xl border border-slate-700/80 bg-slate-800/90 p-4 shadow-lg"
              >
                <Icon className={`h-6 w-6 ${color}`} />
                <p className="mt-3 text-sm font-semibold">{label}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <QrCode className="h-6 w-6 text-teal-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">15m Dual-Secret QR</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Isolated `QR_SECRET` JWT tokens rotate cleanly and enforce single-use `validatedAt`
              locks to block screenshot reuse (409 Conflict).
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <WifiOff className="h-6 w-6 text-amber-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">Offline Backup PIN</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Active passes cache automatically in `localStorage` alongside a unique 6-digit PIN
              for underground metro dead zones or dead batteries.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <ShieldCheck className="h-6 w-6 text-sky-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">Atomic Settlements</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Server-side GST and commission math executes inside a MongoDB transaction with
              partial leg refunds and immutable audit logs.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
