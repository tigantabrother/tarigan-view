'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, ChevronDown, ChevronRight, Plus, RefreshCw, X } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import {
  formatChange,
  formatDisplayName,
  formatPercent,
  formatPrice,
  inferAssetType,
  normalizeSymbol,
} from '@/lib/format';
import type { AssetType, TickerApiResponse, WatchlistItem } from '@/types/market';

type AssetFilter = 'ALL' | AssetType;
type SortMode = 'default' | 'gainers' | 'losers' | 'alpha';

const GROUPS: Array<{ type: AssetType; title: string }> = [
  { type: 'CRYPTO_IDR', title: 'Crypto IDR' },
  { type: 'CRYPTO_USDT', title: 'Crypto USDT' },
  { type: 'IDX_STOCK', title: 'IDX' },
];

export interface WatchlistPanelProps {
  isMobileView?: boolean;
  embeddedInRightPanel?: boolean;
}

export function WatchlistPanel({
  isMobileView = false,
  embeddedInRightPanel = false,
}: WatchlistPanelProps) {
  const watchlist = useTerminalStore((s) => s.watchlist);
  const priceAlerts = useTerminalStore((s) => s.priceAlerts);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const setPaneSymbol = useTerminalStore((s) => s.setPaneSymbol);
  const addWatchlistItem = useTerminalStore((s) => s.addWatchlistItem);
  const removeWatchlistItem = useTerminalStore((s) => s.removeWatchlistItem);
  const updateWatchlistQuotes = useTerminalStore((s) => s.updateWatchlistQuotes);
  const setMobileTab = useTerminalStore((s) => s.setMobileTab);

  const [collapsed, setCollapsed] = useState<Record<AssetType, boolean>>({
    CRYPTO_IDR: false,
    CRYPTO_USDT: false,
    IDX_STOCK: false,
  });
  const [adding, setAdding] = useState(false);
  const [newSymbol, setNewSymbol] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<AssetFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('default');

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const alertSymbols = useMemo(() => {
    const map = new Set<string>();
    for (const a of priceAlerts) {
      if (a.active || a.triggeredAt) map.add(a.symbol);
    }
    return map;
  }, [priceAlerts]);

  const { topGainer, topLoser } = useMemo(() => {
    const withPct = watchlist.filter(
      (w): w is WatchlistItem & { changePercent: number } =>
        w.changePercent !== undefined && Number.isFinite(w.changePercent),
    );
    if (withPct.length === 0) return { topGainer: null, topLoser: null };
    const sorted = [...withPct].sort((a, b) => b.changePercent - a.changePercent);
    return {
      topGainer: sorted[0],
      topLoser: sorted[sorted.length - 1],
    };
  }, [watchlist]);

  const flatItems = useMemo(() => {
    let list = filter === 'ALL' ? [...watchlist] : watchlist.filter((w) => w.assetType === filter);
    if (sortMode === 'gainers') {
      list = list.sort((a, b) => (b.changePercent ?? -9999) - (a.changePercent ?? -9999));
    } else if (sortMode === 'losers') {
      list = list.sort((a, b) => (a.changePercent ?? 9999) - (b.changePercent ?? 9999));
    } else if (sortMode === 'alpha') {
      list = list.sort((a, b) => a.symbol.localeCompare(b.symbol));
    }
    return list;
  }, [watchlist, filter, sortMode]);

  const fetchQuotes = useCallback(async (showSpinner = false) => {
    if (watchlist.length === 0) return;
    if (showSpinner) setRefreshing(true);
    try {
      const itemsParam = watchlist.map((w) => `${w.symbol}:${w.assetType}`).join(',');
      const res = await fetch(`/api/ticker?items=${encodeURIComponent(itemsParam)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as TickerApiResponse;
      if (data?.tickers) {
        updateWatchlistQuotes(data.tickers);
      }
    } catch {
      // Retain existing quotes on transient network errors
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, [watchlist, updateWatchlistQuotes]);

  const watchlistKey = watchlist.map((w) => `${w.symbol}:${w.assetType}`).join(',');

  useEffect(() => {
    if (!watchlistKey) return;
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const res = await fetch(`/api/ticker?items=${encodeURIComponent(watchlistKey)}`, {
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as TickerApiResponse;
        if (!cancelled && data?.tickers) {
          updateWatchlistQuotes(data.tickers);
        }
      } catch {
        // Retain existing quotes on transient network errors
      }
    };
    void loadInitial();
    const id = setInterval(() => {
      if (!document.hidden) {
        void loadInitial();
      }
    }, 10_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [watchlistKey, updateWatchlistQuotes]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSymbol.trim();
    if (!trimmed) return;
    const assetType = inferAssetType(trimmed);
    const symbol = normalizeSymbol(trimmed, assetType);
    addWatchlistItem(symbol, assetType, formatDisplayName(symbol, assetType));
    setNewSymbol('');
    setAdding(false);
  };

  const handleSelectItem = (item: WatchlistItem) => {
    if (activePane) {
      setPaneSymbol(activePane.id, item.symbol, item.assetType);
    }
    if (isMobileView) {
      setMobileTab('chart');
    }
  };

  const wrapperClass = embeddedInRightPanel
    ? 'flex h-full min-h-0 flex-1 flex-col bg-transparent text-[var(--tv-text)]'
    : isMobileView
      ? 'flex h-full min-h-0 w-full flex-col bg-[var(--tv-bg)] text-[var(--tv-text)]'
      : 'tv-panel flex h-full min-h-0 w-[308px] shrink-0 flex-col bg-[var(--tv-sidebar)] text-[var(--tv-text)]';

  return (
    <aside aria-label="Watchlist" className={wrapperClass}>
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--tv-border)] px-4 py-3">
        <div>
          <h2 className="font-serif-editorial text-[15px] font-semibold leading-tight">Watchlist</h2>
          <p className="text-[11px] text-[var(--tv-muted)]">{watchlist.length} symbols tracked</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void fetchQuotes(true)}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70 text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            title="Refresh prices"
            aria-label="Refresh watchlist prices"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-colors ${
              adding
                ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
                : 'border-[var(--tv-border)] bg-[var(--tv-bg)]/70 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
            }`}
            title="Add symbol to watchlist"
            aria-label="Add symbol"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick-add form */}
      {adding && (
        <form
          onSubmit={handleAdd}
          className="flex shrink-0 items-center gap-2 border-b border-[var(--tv-border)] px-3 py-2.5"
        >
          <input
            type="text"
            autoFocus
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            placeholder="BTCUSDT, ARBIDR, BBCA.JK"
            className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--tv-border-strong)] bg-[var(--tv-bg)] px-3 text-[12px] text-[var(--tv-text)] placeholder:text-[var(--tv-muted)]"
          />
          <button
            type="submit"
            className="h-9 rounded-xl border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] px-3.5 text-[12px] font-semibold text-[var(--tv-cta-fg)] transition-colors hover:bg-[var(--tv-cta-hover)]"
          >
            Add
          </button>
        </form>
      )}

      {/* Top Movers Mini-Bar + Filter/Sort Controls */}
      <div className="shrink-0 space-y-2 border-b border-[var(--tv-border)] px-3 py-2">
        {(topGainer || topLoser) && (
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
            {topGainer && (
              <button
                type="button"
                onClick={() => handleSelectItem(topGainer)}
                className="flex items-center justify-between gap-1 rounded-lg border border-[var(--tv-up)]/25 bg-[var(--tv-up)]/8 px-2 py-1 text-left transition-colors hover:bg-[var(--tv-up)]/15"
              >
                <span className="truncate font-semibold text-[var(--tv-text)]">
                  {topGainer.symbol.replace(/\.JK$/, '')}
                </span>
                <span className="shrink-0 font-bold text-[var(--tv-up)]">
                  {formatPercent(topGainer.changePercent)}
                </span>
              </button>
            )}
            {topLoser && (
              <button
                type="button"
                onClick={() => handleSelectItem(topLoser)}
                className="flex items-center justify-between gap-1 rounded-lg border border-[var(--tv-down)]/25 bg-[var(--tv-down)]/8 px-2 py-1 text-left transition-colors hover:bg-[var(--tv-down)]/15"
              >
                <span className="truncate font-semibold text-[var(--tv-text)]">
                  {topLoser.symbol.replace(/\.JK$/, '')}
                </span>
                <span className="shrink-0 font-bold text-[var(--tv-down)]">
                  {formatPercent(topLoser.changePercent)}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'CRYPTO_IDR', label: 'IDR' },
                { id: 'CRYPTO_USDT', label: 'USDT' },
                { id: 'IDX_STOCK', label: 'IDX' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                  filter === f.id
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
                    : 'bg-[var(--tv-bg)]/60 text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort watchlist"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-6 rounded-md border border-[var(--tv-border)] bg-[var(--tv-bg)] px-1.5 text-[10px] font-semibold text-[var(--tv-muted)] outline-none"
          >
            <option value="default">Default</option>
            <option value="gainers">Top Gainer</option>
            <option value="losers">Top Loser</option>
            <option value="alpha">A–Z</option>
          </select>
        </div>
      </div>

      {/* Grouped or Filtered Floating Card Rows */}
      <div className="flex-1 space-y-2 overflow-y-auto px-2.5 py-2.5">
        {filter === 'ALL' && sortMode === 'default'
          ? GROUPS.map((group) => {
              const items = watchlist.filter((w) => w.assetType === group.type);
              const isCollapsed = collapsed[group.type];

              return (
                <div key={group.type}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [group.type]: !prev[group.type] }))
                    }
                    className="mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-semibold text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
                  >
                    <span className="flex items-center gap-1.5">
                      {isCollapsed ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                      {group.title}
                    </span>
                    <span className="rounded-md bg-[var(--tv-bg)]/60 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                      {items.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="space-y-1">
                      {items.map((item) => {
                        const isSelected = activePane?.symbol === item.symbol;
                        const pct = item.changePercent;
                        const isUp = (pct ?? 0) >= 0;
                        const pillClass =
                          pct === undefined
                            ? 'bg-[var(--tv-hover)] text-[var(--tv-muted)]'
                            : isUp
                              ? 'bg-[var(--tv-up)]/14 text-[var(--tv-up)]'
                              : 'bg-[var(--tv-down)]/14 text-[var(--tv-down)]';
                        const hasAlert = alertSymbols.has(item.symbol);

                        return (
                          <div
                            key={item.symbol}
                            onClick={() => handleSelectItem(item)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectItem(item);
                              }
                            }}
                            className={`group relative grid cursor-pointer grid-cols-[1fr_auto] items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                              isSelected
                                ? 'border-[var(--tv-border-strong)] bg-[var(--tv-surface-elevated)] shadow-sm'
                                : 'border-transparent bg-[var(--tv-bg)]/45 hover:border-[var(--tv-border)] hover:bg-[var(--tv-surface)]'
                            }`}
                          >
                            {isSelected && (
                              <span className="absolute bottom-2.5 left-1 top-2.5 w-[3px] rounded-full bg-[var(--tv-active-bg)]" />
                            )}

                            <div className={`min-w-0 ${isSelected ? 'pl-1.5' : ''}`}>
                              <div className="flex items-center gap-1 text-[13px] font-semibold tracking-tight text-[var(--tv-text)]">
                                <span className="truncate">{item.symbol}</span>
                                {hasAlert && (
                                  <Bell className="h-3 w-3 shrink-0 text-[var(--tv-gold)]" />
                                )}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[var(--tv-muted)]">
                                {item.displayName}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-right">
                              <div className="flex flex-col items-end gap-1">
                                <div className="font-mono text-[13px] font-semibold text-[var(--tv-text)] tabular-nums">
                                  {formatPrice(item.price, item.assetType)}
                                </div>
                                <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
                                  {item.change !== undefined && (
                                    <span className="hidden text-[var(--tv-muted)] sm:inline">
                                      {formatChange(item.change, item.assetType)}
                                    </span>
                                  )}
                                  <span className={`rounded-md px-1.5 py-0.5 font-semibold ${pillClass}`}>
                                    {formatPercent(item.changePercent)}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeWatchlistItem(item.symbol);
                                }}
                                className="rounded-lg p-1 text-[var(--tv-muted)] opacity-0 transition-opacity hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)] group-hover:opacity-100"
                                title={`Remove ${item.symbol}`}
                                aria-label={`Remove ${item.symbol}`}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          : (
            <div className="space-y-1">
              {flatItems.map((item) => {
                const isSelected = activePane?.symbol === item.symbol;
                const pct = item.changePercent;
                const isUp = (pct ?? 0) >= 0;
                const pillClass =
                  pct === undefined
                    ? 'bg-[var(--tv-hover)] text-[var(--tv-muted)]'
                    : isUp
                      ? 'bg-[var(--tv-up)]/14 text-[var(--tv-up)]'
                      : 'bg-[var(--tv-down)]/14 text-[var(--tv-down)]';
                const hasAlert = alertSymbols.has(item.symbol);

                return (
                  <div
                    key={item.symbol}
                    onClick={() => handleSelectItem(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectItem(item);
                      }
                    }}
                    className={`group relative grid cursor-pointer grid-cols-[1fr_auto] items-center gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                      isSelected
                        ? 'border-[var(--tv-border-strong)] bg-[var(--tv-surface-elevated)] shadow-sm'
                        : 'border-transparent bg-[var(--tv-bg)]/45 hover:border-[var(--tv-border)] hover:bg-[var(--tv-surface)]'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute bottom-2.5 left-1 top-2.5 w-[3px] rounded-full bg-[var(--tv-active-bg)]" />
                    )}

                    <div className={`min-w-0 ${isSelected ? 'pl-1.5' : ''}`}>
                      <div className="flex items-center gap-1 text-[13px] font-semibold tracking-tight text-[var(--tv-text)]">
                        <span className="truncate">{item.symbol}</span>
                        {hasAlert && (
                          <Bell className="h-3 w-3 shrink-0 text-[var(--tv-gold)]" />
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--tv-muted)]">
                        {item.displayName}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <div className="font-mono text-[13px] font-semibold text-[var(--tv-text)] tabular-nums">
                          {formatPrice(item.price, item.assetType)}
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
                          {item.change !== undefined && (
                            <span className="hidden text-[var(--tv-muted)] sm:inline">
                              {formatChange(item.change, item.assetType)}
                            </span>
                          )}
                          <span className={`rounded-md px-1.5 py-0.5 font-semibold ${pillClass}`}>
                            {formatPercent(item.changePercent)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeWatchlistItem(item.symbol);
                        }}
                        className="rounded-lg p-1 text-[var(--tv-muted)] opacity-0 transition-opacity hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)] group-hover:opacity-100"
                        title={`Remove ${item.symbol}`}
                        aria-label={`Remove ${item.symbol}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
      </div>
    </aside>
  );
}
