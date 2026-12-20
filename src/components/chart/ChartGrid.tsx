'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { RefreshCw } from 'lucide-react';
import { getVisiblePaneCount, useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewMark } from '@/components/brand/TariganViewLogo';
import { formatDisplayName } from '@/lib/format';

const ChartInstance = dynamic(() => import('./ChartInstance'), {
  ssr: false,
  loading: () => (
    <div className="tv-panel flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--tv-bg)] text-[13px] text-[var(--tv-muted)]">
      <TariganViewMark badge size={40} className="animate-pulse shadow-lg" />
      <span className="flex items-center gap-2">
        <RefreshCw className="h-4 w-4 animate-spin text-[var(--tv-accent)]" />
        Initializing chart engine...
      </span>
    </div>
  ),
});

export function ChartGrid() {
  const layout = useTerminalStore((s) => s.layout);
  const panes = useTerminalStore((s) => s.panes);
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const setActivePane = useTerminalStore((s) => s.setActivePane);

  const count = getVisiblePaneCount(layout);
  const visiblePanes = panes.slice(0, count);
  const activePane = visiblePanes.find((p) => p.id === activePaneId) ?? visiblePanes[0];

  const gridClass = (() => {
    switch (layout) {
      case '1x1':
        return 'grid-cols-1 grid-rows-1';
      case '1x2':
        return 'grid-cols-1 md:grid-cols-2 md:grid-rows-1';
      case '2x1':
        return 'grid-cols-1 md:grid-cols-1 md:grid-rows-2';
      case '2x2':
        return 'grid-cols-1 md:grid-cols-2 md:grid-rows-2';
    }
  })();

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden bg-transparent">
      {/* Mobile Pane Switcher when multi-chart layout is active */}
      {count > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--tv-border)] bg-[var(--tv-surface)] px-3 py-2 md:hidden">
          {visiblePanes.map((pane, idx) => {
            const selected = pane.id === activePane?.id;
            return (
              <button
                key={pane.id}
                type="button"
                onClick={() => setActivePane(pane.id)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  selected
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
                    : 'bg-[var(--tv-bg)] text-[var(--tv-muted)]'
                }`}
              >
                {idx + 1}. {formatDisplayName(pane.symbol, pane.assetType)}
              </button>
            );
          })}
        </div>
      )}

      <div className={`grid flex-1 min-h-0 min-w-0 gap-2.5 ${gridClass}`}>
        {visiblePanes.map((pane) => {
          const isActive = pane.id === activePane?.id;
          return (
            <div
              key={pane.id}
              className={`min-h-0 min-w-0 overflow-hidden min-[480px]:rounded-2xl ${
                isActive ? 'block' : 'hidden md:block'
              }`}
            >
              <ChartInstance
                pane={pane}
                isActive={isActive}
                showPaneHeader={count > 1}
                onSelect={() => setActivePane(pane.id)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
