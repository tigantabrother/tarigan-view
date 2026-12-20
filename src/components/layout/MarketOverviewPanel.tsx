'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  BookOpen,
  NotebookPen,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import {
  formatChange,
  formatCompactVolume,
  formatDisplayName,
  formatPercent,
  formatPrice,
} from '@/lib/format';
import type {
  MarketDepthApiResponse,
  PriceAlert,
  TradePlanNote,
} from '@/types/market';

type MarketSubTab = 'orderbook' | 'stats' | 'plan';

export interface MarketOverviewPanelProps {
  isMobileView?: boolean;
  embeddedInRightPanel?: boolean;
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatCompactQty(qty: number, isIdx: boolean): string {
  if (!Number.isFinite(qty)) return '—';
  if (isIdx) return formatCompactVolume(qty);
  if (qty >= 1000) return formatCompactVolume(qty);
  if (qty >= 1) return qty.toFixed(2);
  return qty.toFixed(4);
}

function RangeBar({
  label,
  low,
  high,
  current,
  assetType,
}: {
  label: string;
  low: number;
  high: number;
  current: number;
  assetType: MarketDepthApiResponse['assetType'];
}) {
  const span = high - low;
  const pct =
    span > 0 ? Math.max(0, Math.min(100, ((current - low) / span) * 100)) : 50;

  return (
    <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-3">
      <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--tv-muted)]">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[var(--tv-text)]">
          {pct.toFixed(0)}%
        </span>
      </div>
      <div className="relative h-2 w-full rounded-full bg-[var(--tv-hover)]">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[var(--tv-down)] via-[var(--tv-gold)] to-[var(--tv-up)] opacity-70"
          style={{ width: '100%' }}
        />
        <span
          className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--tv-bg)] bg-[var(--tv-text)] shadow"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums text-[var(--tv-muted)]">
        <span>{formatPrice(low, assetType)}</span>
        <span>{formatPrice(high, assetType)}</span>
      </div>
    </div>
  );
}

export function MarketOverviewPanel({
  isMobileView = false,
  embeddedInRightPanel = false,
}: MarketOverviewPanelProps) {
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const priceAlerts = useTerminalStore((s) => s.priceAlerts);
  const addPriceAlert = useTerminalStore((s) => s.addPriceAlert);
  const removePriceAlert = useTerminalStore((s) => s.removePriceAlert);
  const togglePriceAlert = useTerminalStore((s) => s.togglePriceAlert);
  const resetPriceAlert = useTerminalStore((s) => s.resetPriceAlert);
  const tradePlans = useTerminalStore((s) => s.tradePlans);
  const addTradePlan = useTerminalStore((s) => s.addTradePlan);
  const removeTradePlan = useTerminalStore((s) => s.removeTradePlan);

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const symbol = activePane?.symbol ?? 'BTCUSDT';
  const assetType = activePane?.assetType ?? 'CRYPTO_USDT';
  const isIdx = assetType === 'IDX_STOCK';

  const [subTab, setSubTab] = useState<MarketSubTab>('orderbook');
  const [depth, setDepth] = useState<MarketDepthApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pickedNotice, setPickedNotice] = useState<string | null>(null);

  // Alerts state
  const [alertCond, setAlertCond] = useState<'above' | 'below'>('above');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertNote, setAlertNote] = useState('');
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  // Trade Plan state
  const [planBias, setPlanBias] = useState<TradePlanNote['bias']>('bullish');
  const [planEntry, setPlanEntry] = useState('');
  const [planTp, setPlanTp] = useState('');
  const [planSl, setPlanSl] = useState('');
  const [planNote, setPlanNote] = useState('');

  const fetchDepth = useCallback(
    async (signal?: AbortSignal, showSpin = false) => {
      if (showSpin) setLoading(true);
      try {
        const res = await fetch(
          `/api/market-depth?symbol=${encodeURIComponent(symbol)}&assetType=${encodeURIComponent(assetType)}`,
          { cache: 'no-store', signal },
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as MarketDepthApiResponse;
        if (!signal?.aborted) {
          setDepth(data);
          setErrorMsg(null);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat data market');
      } finally {
        if (showSpin && !signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [symbol, assetType],
  );

  useEffect(() => {
    const controller = new AbortController();
    const initTimer = setTimeout(() => {
      void fetchDepth(controller.signal, true);
    }, 0);

    const pollMs = isIdx ? 20_000 : 4_000;
    const id = setInterval(() => {
      if (!document.hidden) {
        void fetchDepth(controller.signal, false);
      }
    }, pollMs);

    return () => {
      clearTimeout(initTimer);
      clearInterval(id);
      controller.abort();
    };
  }, [fetchDepth, isIdx]);

  const handlePickPrice = (price: number) => {
    const formatted = String(price);
    setAlertPrice(formatted);
    setPlanEntry(formatted);
    setPickedNotice(`Harga ${formatPrice(price, assetType)} disalin ke Alert & Entry`);
    setTimeout(() => setPickedNotice(null), 2200);
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(alertPrice);
    if (!Number.isFinite(target) || target <= 0) return;
    addPriceAlert({
      symbol,
      assetType,
      condition: alertCond,
      targetPrice: target,
      note: alertNote.trim() || undefined,
    });
    setAlertPrice('');
    setAlertNote('');
  };

  const rrPreview = useMemo(() => {
    const entry = Number(planEntry);
    const tp = Number(planTp);
    const sl = Number(planSl);
    if (
      !Number.isFinite(entry) ||
      !Number.isFinite(tp) ||
      !Number.isFinite(sl) ||
      entry <= 0 ||
      tp <= 0 ||
      sl <= 0
    ) {
      return null;
    }
    const reward = Math.abs(tp - entry);
    const risk = Math.abs(entry - sl);
    if (risk <= 0) return null;
    const tpPct = ((tp - entry) / entry) * 100;
    const slPct = ((sl - entry) / entry) * 100;
    return {
      ratio: reward / risk,
      tpPct,
      slPct,
    };
  }, [planEntry, planTp, planSl]);

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const note = planNote.trim();
    const entry = planEntry ? Number(planEntry) : undefined;
    const tp = planTp ? Number(planTp) : undefined;
    const sl = planSl ? Number(planSl) : undefined;
    if (!note && !entry && !tp && !sl) return;
    addTradePlan({
      symbol,
      assetType,
      bias: planBias,
      entry: entry && Number.isFinite(entry) ? entry : undefined,
      targetPrice: tp && Number.isFinite(tp) ? tp : undefined,
      stopLoss: sl && Number.isFinite(sl) ? sl : undefined,
      note: note || `Trade plan ${symbol}`,
    });
    setPlanNote('');
    setPlanEntry('');
    setPlanTp('');
    setPlanSl('');
  };

  const stats = depth?.stats;
  const maxBidVol = useMemo(
    () => Math.max(1e-9, ...(depth?.bids.slice(0, 12).map((b) => b.volume) ?? [0])),
    [depth?.bids],
  );
  const maxAskVol = useMemo(
    () => Math.max(1e-9, ...(depth?.asks.slice(0, 12).map((a) => a.volume) ?? [0])),
    [depth?.asks],
  );

  const visibleAlerts: PriceAlert[] = showAllAlerts
    ? priceAlerts
    : priceAlerts.filter((a) => a.symbol === symbol);
  const symbolPlans = tradePlans.filter((p) => p.symbol === symbol);
  const activeAlertCount = priceAlerts.filter((a) => a.active).length;

  const containerClass = embeddedInRightPanel
    ? 'flex h-full min-h-0 flex-1 flex-col bg-transparent text-[var(--tv-text)]'
    : isMobileView
      ? 'flex h-full min-h-0 w-full flex-col bg-[var(--tv-bg)] text-[var(--tv-text)]'
      : 'tv-panel flex h-full min-h-0 w-[344px] shrink-0 flex-col bg-[var(--tv-sidebar)] text-[var(--tv-text)]';

  const pct = stats?.changePercent;
  const isUp = (pct ?? 0) >= 0;

  return (
    <aside aria-label="Market Overview" className={containerClass}>
      {/* Header Strip */}
      <div className="shrink-0 border-b border-[var(--tv-border)] px-3.5 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate font-serif-editorial text-[15px] font-semibold leading-tight">
                {formatDisplayName(symbol, assetType)}
              </h2>
              {stats?.exchange && (
                <span className="shrink-0 rounded-md border border-[var(--tv-border)] bg-[var(--tv-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--tv-muted)]">
                  {stats.exchange}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[var(--tv-muted)]">
              {stats?.name ?? symbol}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchDepth(undefined, true)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70 text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            title="Refresh market depth"
            aria-label="Refresh market depth"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {stats && (
          <div className="mt-2.5 flex flex-wrap items-baseline gap-2 font-mono tabular-nums">
            <span className="text-[18px] font-bold tracking-tight">
              {formatPrice(stats.last, assetType)}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                isUp
                  ? 'bg-[var(--tv-up)]/14 text-[var(--tv-up)]'
                  : 'bg-[var(--tv-down)]/14 text-[var(--tv-down)]'
              }`}
            >
              {formatChange(stats.change, assetType)} ({formatPercent(stats.changePercent)})
            </span>
          </div>
        )}

        {/* Sub-Tab Switcher */}
        <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70 p-0.5 text-[11px] font-semibold">
          {(
            [
              { id: 'orderbook', label: 'Orderbook', icon: BookOpen },
              { id: 'stats', label: 'Stats', icon: RefreshCw },
              {
                id: 'plan',
                label: activeAlertCount > 0 ? `Plan (${activeAlertCount})` : 'Plan',
                icon: NotebookPen,
              },
            ] as const
          ).map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded-lg py-1.5 transition-colors ${
                subTab === id
                  ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                  : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {pickedNotice && (
          <div className="rounded-lg border border-[var(--tv-gold)]/35 bg-[var(--tv-gold)]/12 px-2.5 py-1.5 text-[11px] font-medium text-[var(--tv-gold)]">
            {pickedNotice}
          </div>
        )}

        {errorMsg && !depth && (
          <div className="rounded-xl border border-[var(--tv-down)]/40 bg-[var(--tv-down)]/10 p-3 text-[11px] text-[var(--tv-down)]">
            {errorMsg}
          </div>
        )}

        {/* SUB-TAB 1: ORDERBOOK & RUNNING TRADE */}
        {subTab === 'orderbook' && (
          <>
            {depth?.orderbookAvailable ? (
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                {/* Power Ratio Bar */}
                <div className="mb-2 flex items-center justify-between text-[10px] font-semibold">
                  <span className="text-[var(--tv-up)]">
                    Bid {depth.bidRatioPct.toFixed(1)}%
                  </span>
                  <span className="font-mono text-[var(--tv-muted)] tabular-nums">
                    {depth.spread !== null
                      ? `Spread ${formatPrice(depth.spread, assetType)}${
                          depth.spreadPct !== null ? ` (${depth.spreadPct}%)` : ''
                        }`
                      : 'Spread —'}
                  </span>
                  <span className="text-[var(--tv-down)]">
                    Offer {(100 - depth.bidRatioPct).toFixed(1)}%
                  </span>
                </div>
                <div className="mb-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--tv-hover)]">
                  <div
                    className="h-full bg-[var(--tv-up)] transition-all"
                    style={{ width: `${depth.bidRatioPct}%` }}
                  />
                  <div
                    className="h-full bg-[var(--tv-down)] transition-all"
                    style={{ width: `${100 - depth.bidRatioPct}%` }}
                  />
                </div>

                {/* 2-Col Ladder Header */}
                <div className="mb-1 grid grid-cols-2 gap-1.5 text-[9.5px] font-semibold uppercase tracking-wide text-[var(--tv-muted)]">
                  <div className="flex justify-between px-1">
                    <span>Vol</span>
                    <span>Bid</span>
                  </div>
                  <div className="flex justify-between px-1">
                    <span>Offer</span>
                    <span>Vol</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 font-mono text-[10.5px] tabular-nums">
                  {/* Bids */}
                  <div className="space-y-0.5">
                    {depth.bids.slice(0, 12).map((lv, idx) => {
                      const widthPct = Math.min(100, (lv.volume / maxBidVol) * 100);
                      return (
                        <button
                          key={`b-${lv.price}-${idx}`}
                          type="button"
                          onClick={() => handlePickPrice(lv.price)}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded px-1.5 py-0.5 text-left transition-colors hover:bg-[var(--tv-hover)]"
                          title="Klik untuk salin harga ke Alert/Entry"
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 right-0 bg-[var(--tv-up)]/15"
                            style={{ width: `${widthPct}%` }}
                          />
                          <span className="relative z-10 text-[var(--tv-muted)]">
                            {formatCompactQty(lv.volume, isIdx)}
                          </span>
                          <span className="relative z-10 font-semibold text-[var(--tv-up)]">
                            {formatPrice(lv.price, assetType)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Asks */}
                  <div className="space-y-0.5">
                    {depth.asks.slice(0, 12).map((lv, idx) => {
                      const widthPct = Math.min(100, (lv.volume / maxAskVol) * 100);
                      return (
                        <button
                          key={`a-${lv.price}-${idx}`}
                          type="button"
                          onClick={() => handlePickPrice(lv.price)}
                          className="relative flex w-full items-center justify-between overflow-hidden rounded px-1.5 py-0.5 text-left transition-colors hover:bg-[var(--tv-hover)]"
                          title="Klik untuk salin harga ke Alert/Entry"
                        >
                          <span
                            className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--tv-down)]/15"
                            style={{ width: `${widthPct}%` }}
                          />
                          <span className="relative z-10 font-semibold text-[var(--tv-down)]">
                            {formatPrice(lv.price, assetType)}
                          </span>
                          <span className="relative z-10 text-[var(--tv-muted)]">
                            {formatCompactQty(lv.volume, isIdx)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {stats?.idxLimits && (
                  <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5 text-center font-mono text-[10.5px] tabular-nums">
                    <div>
                      <div className="font-sans text-[9px] text-[var(--tv-down)]">ARB</div>
                      <div className="font-semibold text-[var(--tv-down)]">
                        {formatPrice(stats.idxLimits.arb, assetType)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[9px] text-[var(--tv-muted)]">Prev</div>
                      <div className="font-semibold">
                        {formatPrice(stats.prevClose, assetType)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[9px] text-[var(--tv-muted)]">Last</div>
                      <div className="font-bold text-[var(--tv-gold)]">
                        {formatPrice(stats.last, assetType)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[9px] text-[var(--tv-up)]">ARA</div>
                      <div className="font-semibold text-[var(--tv-up)]">
                        {formatPrice(stats.idxLimits.ara, assetType)}
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-dashed border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/50 p-3 text-[11px] leading-relaxed text-[var(--tv-muted)]">
                  {depth?.orderbookNote ??
                    (loading ? 'Memuat orderbook...' : 'Orderbook tidak tersedia.')}
                </div>
              </div>
            )}

            {/* Running Trade Tape */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold">
                  {isIdx ? 'Intraday Tape (5m)' : 'Running Trade'}
                </span>
                <span className="text-[10px] text-[var(--tv-muted)]">
                  {isIdx ? 'Qty dalam Lot' : 'HAKA / HAKI'}
                </span>
              </div>

              {!depth || depth.trades.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-[var(--tv-muted)]">
                  {loading ? 'Memuat transaksi...' : 'Belum ada transaksi terbaru.'}
                </div>
              ) : (
                <div className="space-y-0.5 font-mono text-[10.5px] tabular-nums">
                  <div className="mb-1 grid grid-cols-[58px_1fr_44px_1fr] gap-1 px-1 text-[9px] font-semibold uppercase text-[var(--tv-muted)]">
                    <span>Time</span>
                    <span className="text-right">Price</span>
                    <span className="text-center">Act</span>
                    <span className="text-right">{isIdx ? 'Lot' : 'Qty'}</span>
                  </div>
                  {depth.trades.slice(0, 20).map((t) => {
                    const isBuy = t.side === 'buy';
                    return (
                      <div
                        key={t.id}
                        className="grid grid-cols-[58px_1fr_44px_1fr] items-center gap-1 rounded px-1 py-0.5 hover:bg-[var(--tv-hover)]/50"
                      >
                        <span className="text-[9.5px] text-[var(--tv-muted)]">
                          {formatClockTime(t.timestamp)}
                        </span>
                        <span
                          className={`text-right font-semibold ${
                            isBuy ? 'text-[var(--tv-up)]' : 'text-[var(--tv-down)]'
                          }`}
                        >
                          {formatPrice(t.price, assetType)}
                        </span>
                        <span
                          className={`rounded px-1 py-0.5 text-center text-[8.5px] font-bold ${
                            isBuy
                              ? 'bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                              : 'bg-[var(--tv-down)]/15 text-[var(--tv-down)]'
                          }`}
                        >
                          {isBuy ? 'HAKA' : 'HAKI'}
                        </span>
                        <span className="text-right text-[var(--tv-text)]">
                          {formatCompactQty(t.qty, isIdx)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {/* SUB-TAB 2: KEY STATS */}
        {subTab === 'stats' && (
          <>
            {!stats ? (
              <div className="rounded-xl border border-dashed border-[var(--tv-border-strong)] p-4 text-center text-[11px] text-[var(--tv-muted)]">
                {loading ? 'Memuat statistik...' : 'Key Stats belum tersedia.'}
              </div>
            ) : (
              <div className="space-y-2.5">
                {stats.low !== null && stats.high !== null && (
                  <RangeBar
                    label="Day Range"
                    low={stats.low}
                    high={stats.high}
                    current={stats.last}
                    assetType={assetType}
                  />
                )}
                {stats.week52Low !== undefined &&
                  stats.week52Low !== null &&
                  stats.week52High !== undefined &&
                  stats.week52High !== null && (
                    <RangeBar
                      label="52-Week Range"
                      low={stats.week52Low}
                      high={stats.week52High}
                      current={stats.last}
                      assetType={assetType}
                    />
                  )}

                <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                  {[
                    { label: 'Open', value: formatPrice(stats.open, assetType) },
                    { label: 'Prev Close', value: formatPrice(stats.prevClose, assetType) },
                    { label: 'Day High', value: formatPrice(stats.high, assetType) },
                    { label: 'Day Low', value: formatPrice(stats.low, assetType) },
                    { label: 'Avg Price', value: formatPrice(stats.avgPrice, assetType) },
                    {
                      label: isIdx ? 'Volume (Lot)' : 'Volume',
                      value:
                        stats.volume !== null
                          ? formatCompactVolume(isIdx ? stats.volume / 100 : stats.volume)
                          : '—',
                    },
                    {
                      label: 'Est. Value',
                      value:
                        stats.quoteVolume !== null
                          ? formatCompactVolume(stats.quoteVolume)
                          : '—',
                    },
                    {
                      label: '7D Change',
                      value:
                        stats.change7dPct !== undefined && stats.change7dPct !== null
                          ? formatPercent(stats.change7dPct)
                          : '—',
                    },
                    ...(stats.tradeCount !== undefined && stats.tradeCount !== null
                      ? [{ label: 'Freq / Trades', value: formatCompactVolume(stats.tradeCount) }]
                      : []),
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5"
                    >
                      <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                        {item.label}
                      </div>
                      <div className="mt-1 text-[12px] font-semibold text-[var(--tv-text)]">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>

                {isIdx && stats.idxLimits && (
                  <div className="rounded-xl border border-[var(--tv-gold)]/30 bg-[var(--tv-gold)]/8 p-3">
                    <div className="mb-2 text-[11px] font-semibold text-[var(--tv-gold)]">
                      Aturan BEI / IDX Harian
                    </div>
                    <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                      <div>
                        <span className="font-sans text-[10px] text-[var(--tv-muted)]">ARA</span>
                        <div className="font-semibold text-[var(--tv-up)]">
                          {formatPrice(stats.idxLimits.ara, assetType)}
                        </div>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-[var(--tv-muted)]">ARB (-15%)</span>
                        <div className="font-semibold text-[var(--tv-down)]">
                          {formatPrice(stats.idxLimits.arb, assetType)}
                        </div>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-[var(--tv-muted)]">Fraksi Harga</span>
                        <div className="font-semibold">Rp{stats.idxLimits.tickSize}</div>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-[var(--tv-muted)]">1 Lot</span>
                        <div className="font-semibold">{stats.idxLimits.lotSize} lembar</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* SUB-TAB 3: PRICE ALERTS & TRADE PLAN */}
        {subTab === 'plan' && (
          <div className="space-y-3">
            {/* Price Alerts */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <Bell className="h-3.5 w-3.5 text-[var(--tv-gold)]" />
                  Price Alerts
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllAlerts((v) => !v)}
                  className="text-[10px] font-semibold text-[var(--tv-muted)] hover:text-[var(--tv-text)]"
                >
                  {showAllAlerts ? `Only ${symbol}` : `All (${priceAlerts.length})`}
                </button>
              </div>

              <form onSubmit={handleCreateAlert} className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAlertCond('above')}
                    className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors ${
                      alertCond === 'above'
                        ? 'border-[var(--tv-up)] bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                        : 'border-[var(--tv-border)] bg-[var(--tv-surface)] text-[var(--tv-muted)]'
                    }`}
                  >
                    ≥ Above
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertCond('below')}
                    className={`h-8 rounded-lg border text-[11px] font-semibold transition-colors ${
                      alertCond === 'below'
                        ? 'border-[var(--tv-down)] bg-[var(--tv-down)]/15 text-[var(--tv-down)]'
                        : 'border-[var(--tv-border)] bg-[var(--tv-surface)] text-[var(--tv-muted)]'
                    }`}
                  >
                    ≤ Below
                  </button>
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="number"
                    step="any"
                    value={alertPrice}
                    onChange={(e) => setAlertPrice(e.target.value)}
                    placeholder="Target price"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 font-mono text-[11px] outline-none"
                  />
                  {stats?.last !== undefined && (
                    <button
                      type="button"
                      onClick={() => setAlertPrice(String(stats.last))}
                      className="h-8 shrink-0 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2 text-[10px] font-semibold text-[var(--tv-muted)] hover:text-[var(--tv-text)]"
                      title="Fill current price"
                    >
                      Last
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={alertNote}
                    onChange={(e) => setAlertNote(e.target.value)}
                    placeholder="Catatan singkat (opsional)"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2.5 text-[11px] outline-none"
                  />
                  <button
                    type="submit"
                    className="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] px-3 text-[11px] font-semibold text-[var(--tv-cta-fg)] hover:bg-[var(--tv-cta-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Set
                  </button>
                </div>
              </form>

              <div className="mt-2.5 space-y-1.5">
                {visibleAlerts.length === 0 ? (
                  <p className="py-1 text-center text-[10.5px] text-[var(--tv-muted)]">
                    Belum ada alert terpasang.
                  </p>
                ) : (
                  visibleAlerts.map((al) => {
                    const isTriggered = Boolean(al.triggeredAt);
                    return (
                      <div
                        key={al.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)]/80 px-2.5 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-mono font-semibold tabular-nums">
                            {showAllAlerts && (
                              <span className="text-[10px] text-[var(--tv-gold)]">
                                {al.symbol}
                              </span>
                            )}
                            <span
                              className={
                                al.condition === 'above'
                                  ? 'text-[var(--tv-up)]'
                                  : 'text-[var(--tv-down)]'
                              }
                            >
                              {al.condition === 'above' ? '≥' : '≤'}{' '}
                              {formatPrice(al.targetPrice, al.assetType)}
                            </span>
                            <span
                              className={`rounded px-1 py-0.5 font-sans text-[8.5px] font-bold ${
                                isTriggered
                                  ? 'bg-[var(--tv-gold)]/20 text-[var(--tv-gold)]'
                                  : al.active
                                    ? 'bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                                    : 'bg-[var(--tv-hover)] text-[var(--tv-muted)]'
                              }`}
                            >
                              {isTriggered ? 'Triggered' : al.active ? 'Active' : 'Paused'}
                            </span>
                          </div>
                          {al.note && (
                            <p className="mt-0.5 truncate text-[10px] text-[var(--tv-muted)]">
                              {al.note}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {isTriggered ? (
                            <button
                              type="button"
                              onClick={() => resetPriceAlert(al.id)}
                              className="rounded p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
                              title="Aktifkan ulang"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => togglePriceAlert(al.id)}
                              className="rounded p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
                              title={al.active ? 'Pause alert' : 'Resume alert'}
                            >
                              {al.active ? (
                                <BellOff className="h-3 w-3" />
                              ) : (
                                <Bell className="h-3 w-3" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => removePriceAlert(al.id)}
                            className="rounded p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)]"
                            title="Hapus alert"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Trade Plan & R:R Calculator */}
            <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold">
                <NotebookPen className="h-3.5 w-3.5 text-[var(--tv-accent)]" />
                Trade Plan & R:R ({symbol})
              </div>

              <form onSubmit={handleCreatePlan} className="space-y-2">
                <div className="grid grid-cols-3 gap-1">
                  {(['bullish', 'bearish', 'neutral'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setPlanBias(b)}
                      className={`h-7 rounded-lg border text-[10px] font-semibold capitalize transition-colors ${
                        planBias === b
                          ? b === 'bullish'
                            ? 'border-[var(--tv-up)] bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                            : b === 'bearish'
                              ? 'border-[var(--tv-down)] bg-[var(--tv-down)]/15 text-[var(--tv-down)]'
                              : 'border-[var(--tv-gold)] bg-[var(--tv-gold)]/15 text-[var(--tv-gold)]'
                          : 'border-[var(--tv-border)] bg-[var(--tv-surface)] text-[var(--tv-muted)]'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    type="number"
                    step="any"
                    value={planEntry}
                    onChange={(e) => setPlanEntry(e.target.value)}
                    placeholder="Entry"
                    className="h-8 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2 font-mono text-[10.5px] outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    value={planTp}
                    onChange={(e) => setPlanTp(e.target.value)}
                    placeholder="TP"
                    className="h-8 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2 font-mono text-[10.5px] outline-none"
                  />
                  <input
                    type="number"
                    step="any"
                    value={planSl}
                    onChange={(e) => setPlanSl(e.target.value)}
                    placeholder="SL"
                    className="h-8 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] px-2 font-mono text-[10.5px] outline-none"
                  />
                </div>

                {rrPreview && (
                  <div className="flex items-center justify-between rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 py-1.5 font-mono text-[10.5px] tabular-nums">
                    <span className="font-bold text-[var(--tv-gold)]">
                      R:R 1 : {rrPreview.ratio.toFixed(2)}
                    </span>
                    <span className="text-[var(--tv-up)]">
                      TP {rrPreview.tpPct > 0 ? '+' : ''}
                      {rrPreview.tpPct.toFixed(1)}%
                    </span>
                    <span className="text-[var(--tv-down)]">
                      SL {rrPreview.slPct > 0 ? '+' : ''}
                      {rrPreview.slPct.toFixed(1)}%
                    </span>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={planNote}
                  onChange={(e) => setPlanNote(e.target.value)}
                  placeholder="Thesis / alasan entry & invalidasi..."
                  className="w-full resize-none rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)] p-2 text-[11px] outline-none"
                />

                <button
                  type="submit"
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] text-[11px] font-semibold text-[var(--tv-cta-fg)] hover:bg-[var(--tv-cta-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Simpan Trade Plan
                </button>
              </form>

              <div className="mt-2.5 space-y-2">
                {symbolPlans.length === 0 ? (
                  <p className="py-1 text-center text-[10.5px] text-[var(--tv-muted)]">
                    Belum ada catatan untuk {symbol}.
                  </p>
                ) : (
                  symbolPlans.map((pl) => {
                    const hasRR =
                      pl.entry !== undefined &&
                      pl.targetPrice !== undefined &&
                      pl.stopLoss !== undefined &&
                      Math.abs(pl.entry - pl.stopLoss) > 0;
                    const rr = hasRR
                      ? Math.abs(pl.targetPrice! - pl.entry!) /
                        Math.abs(pl.entry! - pl.stopLoss!)
                      : null;
                    return (
                      <div
                        key={pl.id}
                        className="rounded-lg border border-[var(--tv-border)] bg-[var(--tv-surface)]/85 p-2.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                pl.bias === 'bullish'
                                  ? 'bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                                  : pl.bias === 'bearish'
                                    ? 'bg-[var(--tv-down)]/15 text-[var(--tv-down)]'
                                    : 'bg-[var(--tv-gold)]/15 text-[var(--tv-gold)]'
                              }`}
                            >
                              {pl.bias}
                            </span>
                            {rr !== null && (
                              <span className="font-mono text-[9.5px] font-semibold text-[var(--tv-gold)]">
                                1:{rr.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeTradePlan(pl.id)}
                            className="rounded p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)]"
                            title="Hapus plan"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>

                        {(pl.entry || pl.targetPrice || pl.stopLoss) && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] tabular-nums text-[var(--tv-muted)]">
                            {pl.entry && <span>E:{formatPrice(pl.entry, pl.assetType)}</span>}
                            {pl.targetPrice && (
                              <span className="text-[var(--tv-up)]">
                                TP:{formatPrice(pl.targetPrice, pl.assetType)}
                              </span>
                            )}
                            {pl.stopLoss && (
                              <span className="text-[var(--tv-down)]">
                                SL:{formatPrice(pl.stopLoss, pl.assetType)}
                              </span>
                            )}
                          </div>
                        )}

                        <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--tv-text)]">
                          {pl.note}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
