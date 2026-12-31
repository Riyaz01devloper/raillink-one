'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  QrCode,
  Building2,
  ReceiptText,
  ClockAlert,
  ScrollText,
} from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useAuth } from '@/hooks/useAuth';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();

  const navItems = [
    { href: '/admin', label: 'Analytics KPIs', icon: LayoutDashboard, roles: ['admin'] },
    { href: '/admin/validator', label: 'QR / PIN Validator', icon: QrCode, roles: ['admin', 'partner'] },
    { href: '/admin/partners', label: 'Partners CRUD', icon: Building2, roles: ['admin'] },
    { href: '/admin/ledger', label: 'Settlement Ledger', icon: ReceiptText, roles: ['admin'] },
    { href: '/admin/delays', label: 'Delay Console', icon: ClockAlert, roles: ['admin'] },
    { href: '/admin/audit', label: 'Audit Logs', icon: ScrollText, roles: ['admin'] },
  ].filter((item) => user && item.roles.includes(user.role));

  return (
    <ProtectedRoute allowedRoles={['admin', 'partner']}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:px-8">
        <aside className="w-full shrink-0 lg:w-60">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Authority Console
            </p>
            <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
              {navItems.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? 'bg-slate-900 text-teal-400'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </ProtectedRoute>
  );
}
