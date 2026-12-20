'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Cloud,
  Download,
  Link2,
  MessageSquareText,
  Moon,
  PanelRight,
  Search,
  SlidersHorizontal,
  Sun,
  Upload,
} from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewWordmark } from '@/components/brand/TariganViewLogo';
import { LayoutGridIcon } from '@/components/icons/ChartIcons';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { ALL_TIMEFRAMES, formatDisplayName, getAssetCategoryLabel } from '@/lib/format';
import { exportAllDrawingsJson, importDrawingsJson } from '@/lib/storage/drawings';
import { syncAllWithCloud } from '@/lib/supabase/sync';
import type { LayoutType, Timeframe } from '@/types/market';

const LAYOUT_OPTIONS: Array<{ value: LayoutType; label: string }> = [
  { value: '1x1', label: 'Single' },
  { value: '1x2', label: 'Split V' },
  { value: '2x1', label: 'Split H' },
  { value: '2x2', label: 'Quad' },
];

export function TopToolbar() {
  const theme = useTerminalStore((s) => s.theme);
  const toggleTheme = useTerminalStore((s) => s.toggleTheme);
  const layout = useTerminalStore((s) => s.layout);
  const setLayout = useTerminalStore((s) => s.setLayout);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const setPaneTimeframe = useTerminalStore((s) => s.setPaneTimeframe);
  const sync = useTerminalStore((s) => s.sync);
  const toggleSync = useTerminalStore((s) => s.toggleSync);
  const watchlistOpen = useTerminalStore((s) => s.watchlistOpen);
  const setWatchlistOpen = useTerminalStore((s) => s.setWatchlistOpen);
  const rightPanelTab = useTerminalStore((s) => s.rightPanelTab);
  const openMarket = useTerminalStore((s) => s.openMarket);
  const openBuddy = useTerminalStore((s) => s.openBuddy);
  const priceAlerts = useTerminalStore((s) => s.priceAlerts);
  const setSearchOpen = useTerminalStore((s) => s.setSearchOpen);
  const setIndicatorModalOpen = useTerminalStore((s) => s.setIndicatorModalOpen);
  const activeAlertCount = priceAlerts.filter((a) => a.active).length;

  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const layoutMenuRef = useRef<HTMLDivElement>(null);
  const backupMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const activeIndicatorCount = (() => {
    const ind = activePane.indicators;
    let count = 0;
    if (ind.ao) count += 1;
    if (ind.stochRsi) count += 1;
    if (ind.autoFib) count += 1;
    if (ind.highLowMarker) count += 1;
    if (ind.volumeProfile) count += 1;
    if (ind.vwap) count += 1;
    if (ind.volume) count += 1;
    count += ind.ema.length;
    return count;
  })();

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (layoutMenuRef.current && !layoutMenuRef.current.contains(e.target as Node)) {
        setLayoutMenuOpen(false);
      }
      if (backupMenuRef.current && !backupMenuRef.current.contains(e.target as Node)) {
        setBackupMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  };

  const handleExport = () => {
    const json = exportAllDrawingsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    a.download = `tariganview-drawings-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMenuOpen(false);
    showToast('Drawings exported to JSON');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = importDrawingsJson(text, 'merge');
      setBackupMenuOpen(false);
      showToast(`Imported ${result.count} drawing(s) across ${result.symbols} symbol(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON backup file');
    }
  };

  const handleCloudSync = async () => {
    setSyncingCloud(true);
    try {
      const res = await syncAllWithCloud();
      setBackupMenuOpen(false);
      showToast(res.message);
    } finally {
      setSyncingCloud(false);
    }
  };

  return (
    <header className="relative z-30 flex h-13 shrink-0 items-center justify-between gap-1.5 border-b border-[var(--tv-border)] bg-[var(--tv-surface)] px-2 text-[var(--tv-text)] select-none md:h-14 md:gap-3 md:px-4">
      {/* Left Cluster: Brand + Symbol Search + Segmented Timeframe + Indicators */}
      <div className="flex min-w-0 flex-1 items-center gap-1.5 md:flex-none md:gap-2.5">
        <div className="flex shrink-0 items-center pr-0.5 md:pr-1">
          <TariganViewWordmark />
        </div>

        {/* Symbol Search Pill */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-2 text-[12px] font-semibold transition-colors hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)] md:h-9 md:flex-none md:gap-2 md:px-3 md:text-[13px]"
          title="Search symbol (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--tv-muted)]" />
          <span className="truncate">{formatDisplayName(activePane.symbol, activePane.assetType)}</span>
          <span className="hidden rounded-md bg-[var(--tv-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--tv-muted)] lg:inline">
            {getAssetCategoryLabel(activePane.assetType)}
          </span>
          <kbd className="tv-kbd ml-1 hidden xl:inline-flex">⌘K</kbd>
        </button>

        {/* Desktop Timeframe Segmented Pill */}
        <nav
          aria-label="Timeframe selector"
          className="hidden h-9 items-center gap-0.5 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-1 md:flex"
        >
          {ALL_TIMEFRAMES.map((tf) => {
            const active = activePane.timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => setPaneTimeframe(activePane.id, tf)}
                className={`h-7 rounded-lg px-2.5 text-[12px] font-semibold tabular-nums transition-colors ${
                  active
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                    : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </nav>

        {/* Mobile Timeframe Pill Select */}
        <select
          aria-label="Select timeframe"
          value={activePane.timeframe}
          onChange={(e) => setPaneTimeframe(activePane.id, e.target.value as Timeframe)}
          className="h-8 shrink-0 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-1.5 text-[11.5px] font-semibold text-[var(--tv-text)] tabular-nums md:hidden"
        >
          {ALL_TIMEFRAMES.map((tf) => (
            <option key={tf} value={tf}>
              {tf}
            </option>
          ))}
        </select>

        {/* Indicators Pill Button */}
        <button
          type="button"
          onClick={() => setIndicatorModalOpen(true)}
          className="flex h-8 shrink-0 items-center gap-1 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-2 text-[11.5px] font-semibold text-[var(--tv-text)] transition-colors hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)] md:h-9 md:gap-2 md:px-3 md:text-[12px]"
          title="Manage indicators"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--tv-accent)]" />
          <span className="hidden lg:inline">Indicators</span>
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-md bg-[var(--tv-accent)]/15 px-1 font-mono text-[9.5px] font-semibold text-[var(--tv-accent)] tabular-nums md:h-5 md:min-w-5 md:text-[10px]">
            {activeIndicatorCount}
          </span>
        </button>
      </div>

      {/* Right Cluster: Market, Buddy CTA, Layout, Backup, Theme, Right Panel */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={openMarket}
          className={`hidden h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-semibold transition-colors lg:inline-flex ${
            watchlistOpen && rightPanelTab === 'market'
              ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
              : 'border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)]'
          }`}
          title="Open Market Depth, Running Trade & Alerts"
        >
          <Activity className="h-3.5 w-3.5 text-[var(--tv-accent)]" />
          <span className="hidden xl:inline">Market</span>
          {activeAlertCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--tv-gold)]/20 px-1 font-mono text-[9px] font-bold text-[var(--tv-gold)]">
              {activeAlertCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={openBuddy}
          className={`hidden h-9 items-center gap-2 rounded-xl border px-3.5 text-[12px] font-semibold transition-colors md:inline-flex ${
            watchlistOpen && rightPanelTab === 'buddy'
              ? 'border-[var(--tv-cta-border)] bg-[var(--tv-cta-hover)] text-[var(--tv-cta-fg)] shadow-sm'
              : 'border-[var(--tv-cta-border)] bg-[var(--tv-cta)] text-[var(--tv-cta-fg)] hover:bg-[var(--tv-cta-hover)]'
          }`}
          title="Open Tarigan Buddy (Gemini Helium Medium)"
        >
          <MessageSquareText className="h-4 w-4 text-[var(--tv-gold)]" />
          <span className="hidden xl:inline">Buddy</span>
        </button>

        {/* Multi-Chart Layout & Sync Popover (Desktop) */}
        <div ref={layoutMenuRef} className="relative hidden md:block">
          <button
            type="button"
            onClick={() => setLayoutMenuOpen((v) => !v)}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[12px] font-medium transition-colors ${
              layoutMenuOpen
                ? 'border-[var(--tv-border-strong)] bg-[var(--tv-surface-elevated)] text-[var(--tv-text)]'
                : 'border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-text)] hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)]'
            }`}
            title="Multi-chart layout and sync"
          >
            <LayoutGridIcon layout={layout} className="h-4 w-4 text-[var(--tv-muted)]" />
            <span className="hidden font-mono text-[11px] lg:inline">{layout}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--tv-muted)]" />
          </button>

          {layoutMenuOpen && (
            <div className="tv-glass absolute right-0 top-11 z-40 w-60 rounded-2xl p-3">
              <div className="mb-2 px-1 text-[11px] font-semibold text-[var(--tv-muted)]">
                Chart layout
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {LAYOUT_OPTIONS.map((opt) => {
                  const selected = layout === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setLayout(opt.value)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                        selected
                          ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                          : 'border-[var(--tv-border)] bg-[var(--tv-bg)]/60 text-[var(--tv-text)] hover:bg-[var(--tv-hover)]'
                      }`}
                    >
                      <LayoutGridIcon layout={opt.value} className="h-4 w-4 shrink-0" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="my-3 h-px bg-[var(--tv-border)]" />

              <div className="mb-2 flex items-center gap-1.5 px-1 text-[11px] font-semibold text-[var(--tv-muted)]">
                <Link2 className="h-3.5 w-3.5" />
                Sync across panes
              </div>
              <div className="space-y-2 px-1">
                {(['crosshair', 'timeframe', 'symbol'] as const).map((key) => (
                  <div key={key} className="flex items-center justify-between text-[12px] capitalize">
                    <span>{key}</span>
                    <ToggleSwitch
                      size="sm"
                      checked={sync[key]}
                      onChange={() => toggleSync(key)}
                      ariaLabel={`Sync ${key}`}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Backup Export/Import JSON */}
        <div ref={backupMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setBackupMenuOpen((v) => !v)}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-muted)] transition-colors hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)] hover:text-[var(--tv-text)] md:h-9 md:w-9"
            title="Backup drawings (Export/Import JSON)"
            aria-label="Backup drawings"
          >
            <Download className="h-3.5 w-3.5 md:h-4 md:w-4" />
          </button>

          {backupMenuOpen && (
            <div className="tv-glass absolute right-0 top-11 z-40 w-52 rounded-2xl p-2">
              <button
                type="button"
                disabled={syncingCloud}
                onClick={() => void handleCloudSync()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12px] font-medium transition-colors hover:bg-[var(--tv-hover)] disabled:opacity-50"
              >
                <Cloud className={`h-4 w-4 text-[var(--tv-gold)] ${syncingCloud ? 'animate-pulse' : ''}`} />
                {syncingCloud ? 'Syncing...' : 'Sync Supabase Cloud'}
              </button>
              <div className="my-1.5 h-px bg-[var(--tv-border)]" />
              <button
                type="button"
                onClick={handleExport}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12px] font-medium transition-colors hover:bg-[var(--tv-hover)]"
              >
                <Download className="h-4 w-4 text-[var(--tv-accent)]" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12px] font-medium transition-colors hover:bg-[var(--tv-hover)]"
              >
                <Upload className="h-4 w-4 text-[var(--tv-up)]" />
                Import JSON
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-muted)] transition-colors hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)] hover:text-[var(--tv-text)] md:h-9 md:w-9"
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label="Toggle theme"
        >
          {theme === 'light' ? <Moon className="h-3.5 w-3.5 md:h-4 md:w-4" /> : <Sun className="h-3.5 w-3.5 md:h-4 md:w-4" />}
        </button>

        {/* Right Panel Toggle */}
        <button
          type="button"
          onClick={() => setWatchlistOpen(!watchlistOpen)}
          className={`hidden h-9 w-9 items-center justify-center rounded-xl border transition-colors md:inline-flex ${
            watchlistOpen
              ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
              : 'border-[var(--tv-border)] bg-[var(--tv-bg)] text-[var(--tv-muted)] hover:border-[var(--tv-border-strong)] hover:bg-[var(--tv-surface-elevated)] hover:text-[var(--tv-text)]'
          }`}
          title="Toggle right sidebar"
          aria-label="Toggle right sidebar"
        >
          <PanelRight className="h-4 w-4" />
        </button>
      </div>

      {/* Inline Toast Notification */}
      {toast && (
        <div
          role="status"
          className="tv-glass fixed bottom-20 right-5 z-50 rounded-xl px-4 py-2.5 text-[12px] font-medium text-[var(--tv-text)] md:bottom-5"
        >
          {toast}
        </div>
      )}
    </header>
  );
}
