'use client';

import React, { useState } from 'react';
import { Plus, RotateCcw, X } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewMark } from '@/components/brand/TariganViewLogo';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';

const PRESET_EMAS = [20, 50, 200];

export function IndicatorSettings() {
  const open = useTerminalStore((s) => s.indicatorModalOpen);
  const setOpen = useTerminalStore((s) => s.setIndicatorModalOpen);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const panes = useTerminalStore((s) => s.panes);
  const indicatorParams = useTerminalStore((s) => s.indicatorParams);
  const updatePaneIndicators = useTerminalStore((s) => s.updatePaneIndicators);
  const resetPaneIndicators = useTerminalStore((s) => s.resetPaneIndicators);
  const updateIndicatorParams = useTerminalStore((s) => s.updateIndicatorParams);
  const resetIndicatorParams = useTerminalStore((s) => s.resetIndicatorParams);

  const [customEma, setCustomEma] = useState('');

  if (!open) return null;

  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  if (!activePane) return null;
  const ind = activePane.indicators;

  const toggleEma = (period: number) => {
    const exists = ind.ema.includes(period);
    const next = exists
      ? ind.ema.filter((p) => p !== period)
      : [...ind.ema, period].sort((a, b) => a - b);
    updatePaneIndicators(activePane.id, { ema: next });
  };

  const addCustomEma = () => {
    const val = Math.floor(Number(customEma));
    if (!Number.isFinite(val) || val < 2 || val > 500) return;
    if (!ind.ema.includes(val)) {
      updatePaneIndicators(activePane.id, {
        ema: [...ind.ema, val].sort((a, b) => a - b),
      });
    }
    setCustomEma('');
  };

  const parseParam = (raw: string, fallback: number, min = 1, max = 500) => {
    const n = Math.floor(Number(raw));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-label="Indicators settings"
        className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] text-[var(--tv-text)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--tv-border)] bg-[var(--tv-sidebar)]/65 px-6 py-4">
          <div className="flex items-center gap-3">
            <TariganViewMark size={20} />
            <div>
              <h2 className="font-serif-editorial text-[20px] font-semibold leading-tight">
                Indicators
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--tv-muted)]">
                {activePane.symbol} ({activePane.timeframe}) · Tarigan Buddy reads only enabled indicators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            aria-label="Close indicators modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Main Pane Overlays */}
          <section>
            <h3 className="font-serif-editorial mb-3 text-[14px] font-semibold text-[var(--tv-muted)]">
              Main chart overlays
            </h3>
            <div className="space-y-2.5">
              {/* Volume Profile (VRVP) */}
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-[13px] font-semibold">Volume Profile (VRVP)</div>
                    <div className="mt-0.5 text-[12px] text-[var(--tv-muted)]">
                      Visible range POC (gold), VAH &amp; VAL histogram
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={ind.volumeProfile}
                    onChange={(v) => updatePaneIndicators(activePane.id, { volumeProfile: v })}
                    ariaLabel="Toggle Volume Profile"
                  />
                </div>
                {ind.volumeProfile && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-5 border-t border-[var(--tv-border)] pt-3.5 text-[12px]">
                    <label className="flex items-center gap-2 text-[var(--tv-muted)]">
                      <span>Rows</span>
                      <input
                        type="number"
                        min={12}
                        max={60}
                        value={indicatorParams.vpRows}
                        onChange={(e) =>
                          updateIndicatorParams({
                            vpRows: parseParam(e.target.value, 24, 12, 60),
                          })
                        }
                        className="h-8 w-16 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[var(--tv-muted)]">
                      <span>Value Area %</span>
                      <input
                        type="number"
                        min={50}
                        max={90}
                        value={indicatorParams.vpValueAreaPct}
                        onChange={(e) =>
                          updateIndicatorParams({
                            vpValueAreaPct: parseParam(e.target.value, 70, 50, 90),
                          })
                        }
                        className="h-8 w-16 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Auto Fib */}
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] font-semibold">Auto Fib Retracement</span>
                  <ToggleSwitch
                    checked={ind.autoFib}
                    onChange={(v) => updatePaneIndicators(activePane.id, { autoFib: v })}
                    ariaLabel="Toggle Auto Fib Retracement"
                  />
                </div>
                {ind.autoFib && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-4 border-t border-[var(--tv-border)] pt-3.5 text-[12px]">
                    <div className="flex items-center gap-2.5">
                      <ToggleSwitch
                        size="sm"
                        checked={indicatorParams.autoFibUseVisibleRange}
                        onChange={(v) => updateIndicatorParams({ autoFibUseVisibleRange: v })}
                        ariaLabel="Use visible range for Auto Fib"
                      />
                      <span>Use visible range</span>
                    </div>
                    {!indicatorParams.autoFibUseVisibleRange && (
                      <label className="flex items-center gap-2 text-[var(--tv-muted)]">
                        <span>Lookback bars</span>
                        <input
                          type="number"
                          min={20}
                          max={500}
                          value={indicatorParams.autoFibLookback}
                          onChange={(e) =>
                            updateIndicatorParams({
                              autoFibLookback: parseParam(e.target.value, 100, 20, 500),
                            })
                          }
                          className="h-8 w-16 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-4 py-3.5">
                <span className="text-[13px] font-semibold">High / Low Marker</span>
                <ToggleSwitch
                  checked={ind.highLowMarker}
                  onChange={(v) => updatePaneIndicators(activePane.id, { highLowMarker: v })}
                  ariaLabel="Toggle High / Low Marker"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-4 py-3.5">
                <span className="text-[13px] font-semibold">Volume Histogram</span>
                <ToggleSwitch
                  checked={ind.volume}
                  onChange={(v) => updatePaneIndicators(activePane.id, { volume: v })}
                  ariaLabel="Toggle Volume Histogram"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] px-4 py-3.5">
                <span className="text-[13px] font-semibold">VWAP</span>
                <ToggleSwitch
                  checked={ind.vwap}
                  onChange={(v) => updatePaneIndicators(activePane.id, { vwap: v })}
                  ariaLabel="Toggle VWAP"
                />
              </div>

              {/* EMA Unlimited */}
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-4">
                <div className="mb-3 text-[13px] font-semibold">Exponential Moving Averages (EMA)</div>
                <div className="flex flex-wrap items-center gap-2">
                  {PRESET_EMAS.map((p) => {
                    const active = ind.ema.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => toggleEma(p)}
                        className={`h-8 rounded-lg border px-3 text-[12px] font-semibold tabular-nums transition-colors ${
                          active
                            ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                            : 'border-[var(--tv-border-strong)] text-[var(--tv-text)] hover:bg-[var(--tv-hover)]'
                        }`}
                      >
                        EMA {p}
                      </button>
                    );
                  })}
                  {ind.ema
                    .filter((p) => !PRESET_EMAS.includes(p))
                    .map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => toggleEma(p)}
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] px-3 text-[12px] font-semibold text-[var(--tv-active-fg)] tabular-nums"
                        title="Remove custom EMA"
                      >
                        EMA {p}
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    min={2}
                    max={500}
                    placeholder="Custom period (e.g. 9, 100)"
                    value={customEma}
                    onChange={(e) => setCustomEma(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') addCustomEma();
                    }}
                    className="h-9 flex-1 rounded-xl border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-3 text-[12px] text-[var(--tv-text)] placeholder:text-[var(--tv-muted)]"
                  />
                  <button
                    type="button"
                    onClick={addCustomEma}
                    className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-3.5 text-[12px] font-semibold transition-colors hover:bg-[var(--tv-hover)]"
                  >
                    <Plus className="h-4 w-4" />
                    Add
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Sub-Pane Indicators */}
          <section>
            <h3 className="font-serif-editorial mb-3 text-[14px] font-semibold text-[var(--tv-muted)]">
              Sub-pane oscillators
            </h3>
            <div className="space-y-2.5">
              {/* AO */}
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] font-semibold">Awesome Oscillator (AO)</span>
                  <ToggleSwitch
                    checked={ind.ao}
                    onChange={(v) => updatePaneIndicators(activePane.id, { ao: v })}
                    ariaLabel="Toggle Awesome Oscillator"
                  />
                </div>
                {ind.ao && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-5 border-t border-[var(--tv-border)] pt-3.5 text-[12px]">
                    <label className="flex items-center gap-2 text-[var(--tv-muted)]">
                      <span>Fast SMA</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={indicatorParams.aoFast}
                        onChange={(e) =>
                          updateIndicatorParams({
                            aoFast: parseParam(e.target.value, 5, 1, 100),
                          })
                        }
                        className="h-8 w-16 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[var(--tv-muted)]">
                      <span>Slow SMA</span>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        value={indicatorParams.aoSlow}
                        onChange={(e) =>
                          updateIndicatorParams({
                            aoSlow: parseParam(e.target.value, 34, 2, 200),
                          })
                        }
                        className="h-8 w-16 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Stoch RSI */}
              <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)] p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[13px] font-semibold">Stochastic RSI</span>
                  <ToggleSwitch
                    checked={ind.stochRsi}
                    onChange={(v) => updatePaneIndicators(activePane.id, { stochRsi: v })}
                    ariaLabel="Toggle Stochastic RSI"
                  />
                </div>
                {ind.stochRsi && (
                  <div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-[var(--tv-border)] pt-3.5 text-[12px] sm:grid-cols-4">
                    <label className="flex flex-col gap-1.5 text-[var(--tv-muted)]">
                      <span>K</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={indicatorParams.stochSmoothK}
                        onChange={(e) =>
                          updateIndicatorParams({
                            stochSmoothK: parseParam(e.target.value, 3, 1, 50),
                          })
                        }
                        className="h-8 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[var(--tv-muted)]">
                      <span>D</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={indicatorParams.stochSmoothD}
                        onChange={(e) =>
                          updateIndicatorParams({
                            stochSmoothD: parseParam(e.target.value, 3, 1, 50),
                          })
                        }
                        className="h-8 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[var(--tv-muted)]">
                      <span>RSI Len</span>
                      <input
                        type="number"
                        min={2}
                        max={100}
                        value={indicatorParams.stochRsiLength}
                        onChange={(e) =>
                          updateIndicatorParams({
                            stochRsiLength: parseParam(e.target.value, 14, 2, 100),
                          })
                        }
                        className="h-8 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[var(--tv-muted)]">
                      <span>Stoch Len</span>
                      <input
                        type="number"
                        min={2}
                        max={100}
                        value={indicatorParams.stochLength}
                        onChange={(e) =>
                          updateIndicatorParams({
                            stochLength: parseParam(e.target.value, 14, 2, 100),
                          })
                        }
                        className="h-8 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[12px] text-[var(--tv-text)] tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--tv-border)] bg-[var(--tv-sidebar)]/40 px-6 py-4">
          <button
            type="button"
            onClick={() => {
              resetPaneIndicators(activePane.id);
              resetIndicatorParams();
            }}
            className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--tv-border-strong)] px-3.5 text-[12px] font-medium text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset defaults
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-9 rounded-xl border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] px-5 text-[12px] font-semibold text-[var(--tv-cta-fg)] transition-colors hover:bg-[var(--tv-cta-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
