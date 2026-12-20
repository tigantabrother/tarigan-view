'use client';

import React, { useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { clearDrawings } from '@/lib/storage/drawings';
import {
  CrosshairToolIcon,
  FibRetracementIcon,
  HorizontalLineIcon,
  HorizontalRayIcon,
  MagnetToolIcon,
  PriceRangeIcon,
  TrendBasedFibIcon,
  TrendRayIcon,
  TrendSegmentIcon,
} from '@/components/icons/ChartIcons';
import type { DrawingToolType } from '@/types/market';

interface ToolDef {
  id: DrawingToolType;
  label: string;
  shortLabel: string;
  shortcut?: string;
  icon: React.ReactNode;
}

const TOOLS: ToolDef[] = [
  {
    id: null,
    label: 'Cursor & Crosshair',
    shortLabel: 'Cursor',
    shortcut: 'Esc',
    icon: <CrosshairToolIcon />,
  },
  {
    id: 'segment',
    label: 'Trendline',
    shortLabel: 'Trend',
    shortcut: 'Alt+T',
    icon: <TrendSegmentIcon />,
  },
  {
    id: 'rayLine',
    label: 'Trendline Ray',
    shortLabel: 'Ray',
    shortcut: 'Alt+R',
    icon: <TrendRayIcon />,
  },
  {
    id: 'horizontalStraightLine',
    label: 'Horizontal Line',
    shortLabel: 'H-Line',
    shortcut: 'Alt+H',
    icon: <HorizontalLineIcon />,
  },
  {
    id: 'horizontalRayLine',
    label: 'Horizontal Ray',
    shortLabel: 'H-Ray',
    icon: <HorizontalRayIcon />,
  },
  {
    id: 'fibonacciLine',
    label: 'Fib Retracement',
    shortLabel: 'Fib',
    shortcut: 'Alt+F',
    icon: <FibRetracementIcon />,
  },
  {
    id: 'trendBasedFib',
    label: 'Trend-Based Fib Extension',
    shortLabel: 'T-Fib',
    shortcut: 'Alt+E',
    icon: <TrendBasedFibIcon />,
  },
  {
    id: 'priceRange',
    label: 'Price Range Measure',
    shortLabel: 'Range',
    icon: <PriceRangeIcon />,
  },
];

/**
 * Floating rounded-2xl inline left drawing rail (>= 480px) with custom technical icons & hover tooltips.
 */
export function DrawingSidebar() {
  const activeDrawingTool = useTerminalStore((s) => s.activeDrawingTool);
  const setActiveDrawingTool = useTerminalStore((s) => s.setActiveDrawingTool);
  const magnetMode = useTerminalStore((s) => s.magnetMode);
  const toggleMagnetMode = useTerminalStore((s) => s.toggleMagnetMode);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);

  const [confirmClear, setConfirmClear] = useState(false);
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const handleClear = () => {
    if (!activePane) return;
    clearDrawings(activePane.symbol);
    setConfirmClear(false);
  };

  return (
    <aside
      aria-label="Drawing tools"
      className="tv-panel relative z-20 hidden w-[54px] shrink-0 flex-col items-center gap-1.5 bg-[var(--tv-sidebar)] px-1.5 py-3 select-none min-[480px]:flex"
    >
      {TOOLS.map((tool) => {
        const active = activeDrawingTool === tool.id;
        return (
          <div key={tool.id ?? 'cursor'} className="group relative flex items-center">
            <button
              type="button"
              onClick={() => setActiveDrawingTool(tool.id)}
              aria-label={tool.label}
              aria-pressed={active}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                active
                  ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                  : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
              }`}
            >
              {tool.icon}
            </button>

            {/* Modern Floating Tooltip */}
            <div className="tv-glass pointer-events-none invisible absolute left-[calc(100%+10px)] z-40 flex items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[var(--tv-text)] opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
              <span>{tool.label}</span>
              {tool.shortcut && <kbd className="tv-kbd">{tool.shortcut}</kbd>}
            </div>
          </div>
        );
      })}

      <div className="my-1.5 h-px w-6 bg-[var(--tv-border-strong)]" />

      <div className="group relative flex items-center">
        <button
          type="button"
          onClick={toggleMagnetMode}
          aria-label="Toggle magnet mode"
          aria-pressed={magnetMode}
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
            magnetMode
              ? 'bg-[var(--tv-gold)]/20 text-[var(--tv-gold)] ring-1 ring-[var(--tv-gold)]/45'
              : 'text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]'
          }`}
        >
          <MagnetToolIcon />
        </button>
        <div className="tv-glass pointer-events-none invisible absolute left-[calc(100%+10px)] z-40 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[var(--tv-text)] opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
          Magnet Mode: {magnetMode ? 'On' : 'Off'}
        </div>
      </div>

      <div className="group relative mt-auto flex items-center">
        <button
          type="button"
          onClick={() => setConfirmClear((v) => !v)}
          aria-label="Clear drawings"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)]"
        >
          <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.65} />
        </button>

        {!confirmClear && (
          <div className="tv-glass pointer-events-none invisible absolute left-[calc(100%+10px)] z-40 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[var(--tv-text)] opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100">
            Clear {activePane?.symbol} drawings
          </div>
        )}

        {confirmClear && (
          <div className="tv-glass absolute bottom-0 left-[calc(100%+10px)] z-50 w-52 rounded-2xl p-3.5">
            <p className="mb-3 text-[12px] leading-snug text-[var(--tv-text)]">
              Remove all drawings on <span className="font-semibold">{activePane?.symbol}</span>?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClear}
                className="flex-1 rounded-lg bg-[var(--tv-down)] py-1.5 text-[12px] font-semibold text-[#F6F0E3] hover:opacity-90"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="flex-1 rounded-lg border border-[var(--tv-border-strong)] py-1.5 text-[12px] font-medium text-[var(--tv-text)] hover:bg-[var(--tv-hover)]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

/**
 * Glassmorphic floating drawing palette OVER the chart canvas for ultra-narrow screens (< 480px).
 */
export function FloatingMobileDrawBar() {
  const activeDrawingTool = useTerminalStore((s) => s.activeDrawingTool);
  const setActiveDrawingTool = useTerminalStore((s) => s.setActiveDrawingTool);
  const magnetMode = useTerminalStore((s) => s.magnetMode);
  const toggleMagnetMode = useTerminalStore((s) => s.toggleMagnetMode);
  const trayOpen = useTerminalStore((s) => s.mobileDrawTrayOpen);
  const toggleTray = useTerminalStore((s) => s.toggleMobileDrawTray);
  const setTrayOpen = useTerminalStore((s) => s.setMobileDrawTrayOpen);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  const [confirmClear, setConfirmClear] = useState(false);
  const activeDef = TOOLS.find((t) => t.id === activeDrawingTool);

  return (
    <div className="pointer-events-none fixed bottom-[114px] left-2.5 right-2.5 z-30 flex flex-col items-start gap-2 min-[480px]:hidden">
      {trayOpen && (
        <div
          role="dialog"
          aria-label="Floating drawing tools"
          className="tv-glass pointer-events-auto w-full max-w-[360px] rounded-2xl p-3.5 text-[var(--tv-text)]"
        >
          <div className="mb-2.5 flex items-center justify-between px-0.5">
            <span className="font-serif-editorial text-[14px] font-semibold">Drawing tools</span>
            <button
              type="button"
              onClick={() => {
                setConfirmClear(false);
                setTrayOpen(false);
              }}
              className="rounded-lg p-1 text-[var(--tv-muted)] hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
              aria-label="Close drawing tools"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {TOOLS.map((tool) => {
              const active = activeDrawingTool === tool.id;
              return (
                <button
                  key={tool.id ?? 'cursor'}
                  type="button"
                  onClick={() => {
                    setActiveDrawingTool(tool.id);
                    setTrayOpen(false);
                  }}
                  className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                      : 'border-[var(--tv-border)] bg-[var(--tv-bg)]/60 text-[var(--tv-text)] hover:bg-[var(--tv-hover)]'
                  }`}
                >
                  {tool.icon}
                  <span className="truncate">{tool.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-[var(--tv-border)] pt-3">
            <button
              type="button"
              onClick={toggleMagnetMode}
              className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-medium transition-colors ${
                magnetMode
                  ? 'border-[var(--tv-gold)]/50 bg-[var(--tv-gold)]/15 text-[var(--tv-gold)]'
                  : 'border-[var(--tv-border)] bg-[var(--tv-bg)]/60 text-[var(--tv-muted)]'
              }`}
            >
              <MagnetToolIcon className="h-4 w-4" />
              Magnet {magnetMode ? 'On' : 'Off'}
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--tv-down)]/40 bg-[var(--tv-down)]/10 text-[12px] font-medium text-[var(--tv-down)]"
              >
                <Trash2 className="h-4 w-4" />
                Clear
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (activePane) clearDrawings(activePane.symbol);
                  setConfirmClear(false);
                  setTrayOpen(false);
                }}
                className="flex h-9 flex-1 items-center justify-center rounded-xl bg-[var(--tv-down)] text-[12px] font-semibold text-[#F6F0E3]"
              >
                Confirm clear
              </button>
            )}
          </div>
        </div>
      )}

      <div className="pointer-events-auto flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTray}
          aria-expanded={trayOpen}
          aria-label="Toggle drawing tools"
          className={`flex h-10 items-center gap-2 rounded-full border px-4 text-[12px] font-semibold shadow-lg transition-colors ${
            trayOpen || activeDrawingTool !== null
              ? 'border-[var(--tv-active-bg)] bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
              : 'tv-glass text-[var(--tv-text)]'
          }`}
        >
          <Pencil className="h-4 w-4" />
          <span>{activeDrawingTool ? activeDef?.shortLabel : 'Draw'}</span>
        </button>

        {activeDrawingTool !== null && !trayOpen && (
          <button
            type="button"
            onClick={() => setActiveDrawingTool(null)}
            className="tv-glass flex h-10 w-10 items-center justify-center rounded-full text-[var(--tv-text)]"
            aria-label="Back to cursor"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
