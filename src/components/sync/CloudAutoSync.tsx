'use client';

import { useEffect, useRef } from 'react';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import {
  pullTerminalStateFromCloud,
  pushTerminalStateToCloud,
} from '@/lib/supabase/sync';
import { subscribeDrawingsChange } from '@/lib/storage/drawings';
import { useTerminalStore } from '@/store/useTerminalStore';

const PUSH_DEBOUNCE_MS = 2500;
const PULL_MIN_INTERVAL_MS = 15_000;

function getSyncFingerprint(): string {
  const st = useTerminalStore.getState();
  return JSON.stringify({
    theme: st.theme,
    layout: st.layout,
    watchlist: st.watchlist.map((w) => `${w.symbol}:${w.assetType}`),
    indicatorParams: st.indicatorParams,
    buddyIds: st.buddyMessages.map((m) => m.id),
    alertKeys: st.priceAlerts.map((a) => `${a.id}:${a.active}:${a.triggeredAt ?? 0}`),
    planIds: st.tradePlans.map((p) => `${p.id}:${p.updatedAt}`),
  });
}

/**
 * Headless background cross-device sync (PC <-> Mobile) via Supabase.
 * - Pulls once after local hydration so mobile always picks up latest desktop state.
 * - Debounced push on local changes (watchlist, layout, theme, indicator params, Buddy chat, alerts, trade plans, drawings).
 * - Pulls again when returning to tab/app or coming back online.
 */
export function CloudAutoSync() {
  const hasHydrated = useTerminalStore((s) => s.hasHydrated);
  const isApplyingCloudRef = useRef(false);
  const lastFingerprintRef = useRef<string>('');
  const lastPullTsRef = useRef<number>(0);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!hasHydrated || !isSupabaseConfigured()) return;

    let cancelled = false;

    const runPull = async (force = false) => {
      const now = Date.now();
      if (!force && now - lastPullTsRef.current < PULL_MIN_INTERVAL_MS) return;
      lastPullTsRef.current = now;
      isApplyingCloudRef.current = true;
      try {
        await pullTerminalStateFromCloud();
        if (!cancelled) {
          lastFingerprintRef.current = getSyncFingerprint();
        }
      } catch {
        // Silent background retry on next focus/change
      } finally {
        isApplyingCloudRef.current = false;
      }
    };

    const schedulePush = () => {
      if (isApplyingCloudRef.current || cancelled) return;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      pushTimerRef.current = setTimeout(() => {
        if (isApplyingCloudRef.current || cancelled) return;
        void pushTerminalStateToCloud().catch(() => {
          // Ignore transient network errors
        });
      }, PUSH_DEBOUNCE_MS);
    };

    lastFingerprintRef.current = getSyncFingerprint();
    void runPull(true);

    const unsubscribeStore = useTerminalStore.subscribe(() => {
      if (isApplyingCloudRef.current) return;
      const next = getSyncFingerprint();
      if (next !== lastFingerprintRef.current) {
        lastFingerprintRef.current = next;
        schedulePush();
      }
    });

    const unsubscribeDrawings = subscribeDrawingsChange(() => {
      if (isApplyingCloudRef.current) return;
      schedulePush();
    });

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void runPull(false);
      }
    };

    const onOnline = () => {
      void runPull(false);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
      unsubscribeStore();
      unsubscribeDrawings();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
    };
  }, [hasHydrated]);

  return null;
}
