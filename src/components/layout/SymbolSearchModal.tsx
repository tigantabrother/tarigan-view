'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Search, Star, X } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewMark } from '@/components/brand/TariganViewLogo';
import {
  formatDisplayName,
  getAssetCategoryLabel,
  inferAssetType,
  normalizeSymbol,
} from '@/lib/format';
import type { AssetType } from '@/types/market';

interface CatalogItem {
  symbol: string;
  displayName: string;
  assetType: AssetType;
}

const BUILTIN_CATALOG: CatalogItem[] = [
  // Crypto USDT
  { symbol: 'BTCUSDT', displayName: 'BTC / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'ETHUSDT', displayName: 'ETH / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'SOLUSDT', displayName: 'SOL / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'ARBUSDT', displayName: 'ARB / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'HBARUSDT', displayName: 'HBAR / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'BNBUSDT', displayName: 'BNB / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'XRPUSDT', displayName: 'XRP / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'ADAUSDT', displayName: 'ADA / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'AVAXUSDT', displayName: 'AVAX / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'LINKUSDT', displayName: 'LINK / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'DOGEUSDT', displayName: 'DOGE / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'SUIUSDT', displayName: 'SUI / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'NEARUSDT', displayName: 'NEAR / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'OPUSDT', displayName: 'OP / USDT', assetType: 'CRYPTO_USDT' },
  // Crypto IDR
  { symbol: 'BTCIDR', displayName: 'BTC / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'ETHIDR', displayName: 'ETH / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'SOLIDR', displayName: 'SOL / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'ARBIDR', displayName: 'ARB / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'HBARIDR', displayName: 'HBAR / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'USDTIDR', displayName: 'USDT / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'XRPIDR', displayName: 'XRP / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'DOGEIDR', displayName: 'DOGE / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'ADAIDR', displayName: 'ADA / IDR', assetType: 'CRYPTO_IDR' },
  // IDX
  { symbol: 'BBCA.JK', displayName: 'BBCA', assetType: 'IDX_STOCK' },
  { symbol: 'BBRI.JK', displayName: 'BBRI', assetType: 'IDX_STOCK' },
  { symbol: 'BMRI.JK', displayName: 'BMRI', assetType: 'IDX_STOCK' },
  { symbol: 'BBNI.JK', displayName: 'BBNI', assetType: 'IDX_STOCK' },
  { symbol: 'TLKM.JK', displayName: 'TLKM', assetType: 'IDX_STOCK' },
  { symbol: 'ASII.JK', displayName: 'ASII', assetType: 'IDX_STOCK' },
  { symbol: 'GOTO.JK', displayName: 'GOTO', assetType: 'IDX_STOCK' },
  { symbol: 'ICBP.JK', displayName: 'ICBP', assetType: 'IDX_STOCK' },
  { symbol: 'UNTR.JK', displayName: 'UNTR', assetType: 'IDX_STOCK' },
  { symbol: 'ADRO.JK', displayName: 'ADRO', assetType: 'IDX_STOCK' },
  { symbol: 'ANTM.JK', displayName: 'ANTM', assetType: 'IDX_STOCK' },
  { symbol: 'WOWS.JK', displayName: 'WOWS', assetType: 'IDX_STOCK' },
];

type FilterTab = 'ALL' | AssetType;

const FILTER_TABS: Array<{ id: FilterTab; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'CRYPTO_IDR', label: 'Crypto IDR' },
  { id: 'CRYPTO_USDT', label: 'Crypto USDT' },
  { id: 'IDX_STOCK', label: 'IDX' },
];

export function SymbolSearchModal() {
  const open = useTerminalStore((s) => s.searchOpen);
  if (!open) return null;
  return <SymbolSearchDialog />;
}

function SymbolSearchDialog() {
  const setOpen = useTerminalStore((s) => s.setSearchOpen);
  const watchlist = useTerminalStore((s) => s.watchlist);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const setPaneSymbol = useTerminalStore((s) => s.setPaneSymbol);
  const addWatchlistItem = useTerminalStore((s) => s.addWatchlistItem);
  const removeWatchlistItem = useTerminalStore((s) => s.removeWatchlistItem);
  const setMobileTab = useTerminalStore((s) => s.setMobileTab);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('ALL');
  const [highlightIdx, setHighlightIdx] = useState(0);

  const combined = useMemo(() => {
    const map = new Map<string, CatalogItem>();
    for (const w of watchlist) {
      map.set(w.symbol, {
        symbol: w.symbol,
        displayName: w.displayName,
        assetType: w.assetType,
      });
    }
    for (const c of BUILTIN_CATALOG) {
      if (!map.has(c.symbol)) map.set(c.symbol, c);
    }
    return Array.from(map.values());
  }, [watchlist]);

  const results = useMemo(() => {
    const q = query.trim().toUpperCase();
    const filtered = combined.filter((item) => {
      if (filter !== 'ALL' && item.assetType !== filter) return false;
      if (!q) return true;
      return item.symbol.includes(q) || item.displayName.toUpperCase().includes(q);
    });

    if (q) {
      const inferredType: AssetType = filter !== 'ALL' ? filter : inferAssetType(q);
      const normalized = normalizeSymbol(q, inferredType);
      if (normalized && !filtered.some((r) => r.symbol === normalized)) {
        filtered.unshift({
          symbol: normalized,
          displayName: formatDisplayName(normalized, inferredType),
          assetType: inferredType,
        });
      }
    }

    return filtered;
  }, [combined, query, filter]);

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const selectItem = (item: CatalogItem) => {
    if (activePane) {
      setPaneSymbol(activePane.id, item.symbol, item.assetType);
    }
    setOpen(false);
    setMobileTab('chart');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[highlightIdx];
      if (target) selectItem(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 backdrop-blur-sm sm:pt-24"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-label="Search symbol"
        onKeyDown={handleKeyDown}
        className="flex max-h-[76vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] text-[var(--tv-text)] shadow-2xl"
      >
        <div className="flex h-14 items-center gap-3 border-b border-[var(--tv-border)] bg-[var(--tv-sidebar)]/55 px-5">
          <TariganViewMark size={18} />
          <Search className="h-4 w-4 shrink-0 text-[var(--tv-muted)]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlightIdx(0);
            }}
            placeholder="Search or enter any symbol (e.g. PEPEUSDT, DOGEIDR, GOTO.JK)"
            className="flex-1 bg-transparent text-[14px] text-[var(--tv-text)] outline-none placeholder:text-[var(--tv-muted)]"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            aria-label="Close symbol search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 border-b border-[var(--tv-border)] px-4 py-2.5">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilter(tab.id);
                  setHighlightIdx(0);
                }}
                className={`h-8 rounded-lg px-3 text-[12px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                    : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Result List */}
        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center text-[13px] text-[var(--tv-muted)]">
              No matching symbols.
            </div>
          ) : (
            results.map((item, idx) => {
              const highlighted = idx === highlightIdx;
              const inWatchlist = watchlist.some((w) => w.symbol === item.symbol);
              return (
                <div
                  key={`${item.symbol}-${item.assetType}`}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => selectItem(item)}
                  className={`flex cursor-pointer items-center justify-between rounded-xl px-4 py-3 transition-colors ${
                    highlighted
                      ? 'bg-[var(--tv-surface-elevated)] ring-1 ring-[var(--tv-border-strong)]'
                      : 'hover:bg-[var(--tv-hover)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-serif-editorial text-[14px] font-semibold text-[var(--tv-text)]">
                      {item.symbol}
                    </div>
                    <div className="text-[11px] text-[var(--tv-muted)]">
                      {item.displayName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="rounded-lg bg-[var(--tv-bg)]/80 px-2 py-1 text-[10px] font-semibold text-[var(--tv-muted)]">
                      {getAssetCategoryLabel(item.assetType)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (inWatchlist) removeWatchlistItem(item.symbol);
                        else addWatchlistItem(item.symbol, item.assetType, item.displayName);
                      }}
                      className={`flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                        inWatchlist
                          ? 'bg-[var(--tv-gold)]/12 text-[var(--tv-gold)] hover:bg-[var(--tv-gold)]/20'
                          : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
                      }`}
                      title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      aria-label={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                    >
                      {inWatchlist ? (
                        <Star className="h-4 w-4 fill-[var(--tv-gold)]" />
                      ) : (
                        <Plus className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--tv-border)] bg-[var(--tv-sidebar)]/40 px-5 py-2.5 text-[11px] text-[var(--tv-muted)]">
          <span className="flex items-center gap-1.5">
            <kbd className="tv-kbd">↑</kbd>
            <kbd className="tv-kbd">↓</kbd>
            navigate ·
            <kbd className="tv-kbd">↵</kbd>
            select
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="tv-kbd">Esc</kbd>
            close
          </span>
        </div>
      </div>
    </div>
  );
}
