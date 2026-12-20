'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { formatPrice } from '@/lib/format';
import type { AssetType } from '@/types/market';

interface TriggeredToast {
  id: string;
  symbol: string;
  assetType: AssetType;
  condition: 'above' | 'below';
  targetPrice: number;
  currentPrice: number;
  note?: string;
}

export function PriceAlertToast() {
  const watchlist = useTerminalStore((s) => s.watchlist);
  const priceAlerts = useTerminalStore((s) => s.priceAlerts);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const markAlertTriggered = useTerminalStore((s) => s.markAlertTriggered);
  const setPaneSymbol = useTerminalStore((s) => s.setPaneSymbol);
  const setMobileTab = useTerminalStore((s) => s.setMobileTab);

  const [toasts, setToasts] = useState<TriggeredToast[]>([]);
  const processedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const priceBySymbol = new Map<string, number>();
    for (const item of watchlist) {
      if (item.price !== undefined && Number.isFinite(item.price)) {
        priceBySymbol.set(item.symbol, item.price);
      }
    }

    const newlyTriggered: TriggeredToast[] = [];
    for (const alert of priceAlerts) {
      if (!alert.active) {
        processedIdsRef.current.delete(alert.id);
        continue;
      }
      if (processedIdsRef.current.has(alert.id)) continue;
      const cur = priceBySymbol.get(alert.symbol);
      if (cur === undefined) continue;

      const hit =
        alert.condition === 'above' ? cur >= alert.targetPrice : cur <= alert.targetPrice;
      if (hit) {
        processedIdsRef.current.add(alert.id);
        markAlertTriggered(alert.id, Date.now());
        newlyTriggered.push({
          id: alert.id,
          symbol: alert.symbol,
          assetType: alert.assetType,
          condition: alert.condition,
          targetPrice: alert.targetPrice,
          currentPrice: cur,
          note: alert.note,
        });

        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification(`TariganView Alert · ${alert.symbol}`, {
              body: `${alert.condition === 'above' ? '≥' : '≤'} ${formatPrice(alert.targetPrice, alert.assetType)} (now ${formatPrice(cur, alert.assetType)})`,
            });
          } catch {
            // Ignore notification errors
          }
        }
      }
    }

    if (newlyTriggered.length > 0) {
      const raf = requestAnimationFrame(() => {
        setToasts((prev) => [...newlyTriggered, ...prev].slice(0, 4));
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [watchlist, priceAlerts, markAlertTriggered]);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-20 right-3 z-50 flex w-[300px] max-w-[calc(100vw-24px)] flex-col gap-2 md:bottom-4 md:right-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-[var(--tv-gold)]/45 bg-[var(--tv-surface-elevated)]/95 p-3 shadow-xl backdrop-blur"
        >
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tv-gold)]" />
          <button
            type="button"
            onClick={() => {
              setPaneSymbol(activePaneId, t.symbol, t.assetType);
              setMobileTab('chart');
              setToasts((prev) => prev.filter((item) => item.id !== t.id));
            }}
            className="min-w-0 flex-1 text-left"
          >
            <div className="text-[12px] font-semibold text-[var(--tv-text)]">
              Alert {t.symbol} tercapai
            </div>
            <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--tv-gold)]">
              {t.condition === 'above' ? '≥' : '≤'} {formatPrice(t.targetPrice, t.assetType)} · now{' '}
              {formatPrice(t.currentPrice, t.assetType)}
            </div>
            {t.note && (
              <div className="mt-0.5 truncate text-[10.5px] text-[var(--tv-muted)]">{t.note}</div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            className="rounded-lg p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            aria-label="Dismiss alert"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
