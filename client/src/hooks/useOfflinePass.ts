'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PassDetailResponse } from '@/lib/types';

export interface CachedPassSnapshot extends PassDetailResponse {
  cachedAt: string;
}

export function getOfflinePassKey(itineraryId: string): string {
  return `raillink_offline_pass_${itineraryId}`;
}

export function persistOfflinePass(itineraryId: string, pass: PassDetailResponse): void {
  if (typeof window === 'undefined' || !itineraryId) return;
  try {
    const snapshot: CachedPassSnapshot = {
      ...pass,
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(getOfflinePassKey(itineraryId), JSON.stringify(snapshot));
  } catch {
    // Storage quota or private mode fallback
  }
}

export function hydrateOfflinePass(itineraryId: string): CachedPassSnapshot | null {
  if (typeof window === 'undefined' || !itineraryId) return null;
  try {
    const raw = window.localStorage.getItem(getOfflinePassKey(itineraryId));
    return raw ? (JSON.parse(raw) as CachedPassSnapshot) : null;
  } catch {
    return null;
  }
}

export function useOfflinePass(itineraryId: string) {
  const [cachedPass, setCachedPass] = useState<CachedPassSnapshot | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!window.navigator.onLine);
    setCachedPass(hydrateOfflinePass(itineraryId));

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [itineraryId]);

  const savePass = useCallback(
    (pass: PassDetailResponse) => {
      persistOfflinePass(itineraryId, pass);
      setCachedPass({ ...pass, cachedAt: new Date().toISOString() });
    },
    [itineraryId]
  );

  return { cachedPass, isOffline, savePass };
}
