'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Power, X } from 'lucide-react';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { api } from '@/lib/api';
import { legTypeLabel } from '@/lib/auth';
import { useToast } from '@/hooks/useToast';
import type { LegType, Partner } from '@/lib/types';

function PartnersContent() {
  const { showToast } = useToast();
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<LegType>('ev_cab');
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const [stationDraft, setStationDraft] = useState('');
  const [commissionRate, setCommissionRate] = useState('0.05');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Pull existing station codes dynamically from partners already saved in MongoDB
  const existingStations = useMemo(
    () =>
      Array.from(
        new Set(partners.flatMap((p) => p.stationCodes || []))
      ).sort(),
    [partners]
  );

  const addStationCodes = (raw: string) => {
    const incoming = raw
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => c.length >= 2);
    if (incoming.length === 0) return;
    setSelectedStations((prev) => Array.from(new Set([...prev, ...incoming])));
    setStationDraft('');
    setFieldErrors((p) => ({ ...p, stationCodes: '' }));
  };

  const toggleStation = (code: string) => {
    setSelectedStations((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
    setFieldErrors((p) => ({ ...p, stationCodes: '' }));
  };

  const loadPartners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getPartners();
      setPartners(res.partners);
    } catch (err: any) {
      showToast(err.message || 'Unable to load partners', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadPartners();
  }, [loadPartners]);

  const createPartnerAction = async () => {
    const draftExtras = stationDraft
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => c.length >= 2);
    const codes = Array.from(new Set([...selectedStations, ...draftExtras]));

    if (codes.length === 0) {
      setFieldErrors((p) => ({
        ...p,
        stationCodes: 'Please allot at least one station code.',
      }));
      return;
    }

    setSaving(true);
    setFieldErrors({});
    try {
      await api.createPartner({
        name: name.trim(),
        type,
        stationCodes: codes,
        commissionRate: Number(commissionRate),
      });
      setName('');
      setSelectedStations([]);
      setStationDraft('');
      showToast('Partner onboarded successfully', 'success');
      await loadPartners();
    } catch (err: any) {
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      showToast(
        err.message || 'Please check the highlighted fields and try again.',
        'error',
        err.code === 'NETWORK_ERROR' ? { label: 'Retry', onClick: createPartnerAction } : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createPartnerAction();
  };

  const handleToggleStatus = async (partner: Partner) => {
    const nextStatus = partner.status === 'active' ? 'suspended' : 'active';
    try {
      await api.updatePartnerStatus(partner._id, nextStatus);
      showToast(`${partner.name} marked ${nextStatus}`, 'info');
      await loadPartners();
    } catch (err: any) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Partner Management</h1>
        <p className="text-sm text-slate-600">
          Onboard transit partners, configure commissions, and toggle active / suspended status.
        </p>
      </div>

      {/* Add Partner Form */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Partner Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((p) => ({ ...p, name: '' }));
              }}
              placeholder="Enter partner name"
              className={`w-full rounded-lg border px-3 py-2 text-sm outline-none ${
                fieldErrors.name ? 'border-rose-400' : 'border-slate-300 focus:border-teal-600'
              }`}
            />
            {fieldErrors.name && <p className="mt-1 text-xs text-rose-600">{fieldErrors.name}</p>}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as LegType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="rail">Rail</option>
              <option value="ev_cab">EV Cab</option>
              <option value="metro">Metro</option>
              <option value="locker">Locker</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Commission Rate
            </label>
            <input
              required
              type="number"
              step="0.01"
              min="0"
              max="0.5"
              value={commissionRate}
              onChange={(e) => setCommissionRate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </div>
        </div>

        {/* Dynamic Station Allotment */}
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
            Allotted Station Codes
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              value={stationDraft}
              onChange={(e) => setStationDraft(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addStationCodes(stationDraft);
                }
              }}
              placeholder="Type station code(s) and press Enter"
              className={`min-w-[220px] flex-1 rounded-lg border px-3 py-2 font-mono text-xs uppercase outline-none ${
                fieldErrors.stationCodes ? 'border-rose-400' : 'border-slate-300 focus:border-teal-600'
              }`}
            />
            <button
              type="button"
              onClick={() => addStationCodes(stationDraft)}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Add Code
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {saving ? 'Saving...' : 'Onboard Partner'}
            </button>
          </div>
          {fieldErrors.stationCodes && (
            <p className="mt-1 text-xs text-rose-600">{fieldErrors.stationCodes}</p>
          )}

          {/* Selected allotted chips */}
          {selectedStations.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Selected:</span>
              {selectedStations.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleStation(code)}
                  className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-0.5 font-mono text-xs font-semibold text-white hover:bg-teal-700"
                >
                  {code}
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          {/* Quick-pick chips pulled dynamically from existing partners in MongoDB */}
          {existingStations.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">Existing network stations:</span>
              {existingStations.map((code) => {
                const chosen = selectedStations.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleStation(code)}
                    className={`rounded-full px-2.5 py-0.5 font-mono text-xs transition ${
                      chosen
                        ? 'bg-teal-100 font-semibold text-teal-800 ring-1 ring-teal-500'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {chosen ? `✓ ${code}` : `+ ${code}`}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </form>

      {/* Partners Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Stations</th>
                <th className="px-4 py-3 text-right">Commission</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading partners...
                  </td>
                </tr>
              ) : (
                partners.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-medium text-slate-900">{p.name}</td>
                    <td className="px-4 py-3 text-slate-600">{legTypeLabel(p.type)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {p.stationCodes.join(', ')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">
                      {(p.commissionRate * 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          p.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Power className="h-3.5 w-3.5" />
                        {p.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function AdminPartnersPage() {
  return (
    <ProtectedRoute allowedRoles={['admin']}>
      <PartnersContent />
    </ProtectedRoute>
  );
}
