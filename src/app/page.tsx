'use client';

import React, { useEffect } from 'react';
import { Activity, List, MessageSquareText } from 'lucide-react';
import { TopToolbar } from '@/components/layout/TopToolbar';
import { DrawingSidebar, FloatingMobileDrawBar } from '@/components/layout/DrawingSidebar';
import { WatchlistPanel } from '@/components/layout/WatchlistPanel';
import { MarketOverviewPanel } from '@/components/layout/MarketOverviewPanel';
import { TariganBuddyPanel } from '@/components/layout/TariganBuddyPanel';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { SymbolSearchModal } from '@/components/layout/SymbolSearchModal';
import { PriceAlertToast } from '@/components/alerts/PriceAlertToast';
import { CloudAutoSync } from '@/components/sync/CloudAutoSync';
import { ChartGrid } from '@/components/chart/ChartGrid';
import { IndicatorSettings } from '@/components/chart/IndicatorSettings';
import { useTerminalStore } from '@/store/useTerminalStore';

export default function HomePage() {
  const theme = useTerminalStore((s) => s.theme);
  const watchlistOpen = useTerminalStore((s) => s.watchlistOpen);
  const rightPanelTab = useTerminalStore((s) => s.rightPanelTab);
  const setRightPanelTab = useTerminalStore((s) => s.setRightPanelTab);
  const mobileTab = useTerminalStore((s) => s.mobileTab);
  const hasHydrated = useTerminalStore((s) => s.hasHydrated);
  const setSearchOpen = useTerminalStore((s) => s.setSearchOpen);
  const setIndicatorModalOpen = useTerminalStore((s) => s.setIndicatorModalOpen);
  const setActiveDrawingTool = useTerminalStore((s) => s.setActiveDrawingTool);
  const setPickTickMode = useTerminalStore((s) => s.setPickTickMode);
  const setMobileDrawTrayOpen = useTerminalStore((s) => s.setMobileDrawTrayOpen);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const current = useTerminalStore.getState().searchOpen;
        setSearchOpen(!current);
        return;
      }

      if (e.key === 'Escape') {
        const st = useTerminalStore.getState();
        if (st.searchOpen) {
          setSearchOpen(false);
          return;
        }
        if (st.indicatorModalOpen) {
          setIndicatorModalOpen(false);
          return;
        }
        if (st.pickTickMode) {
          setPickTickMode(false);
          return;
        }
        if (st.mobileDrawTrayOpen) {
          setMobileDrawTrayOpen(false);
          return;
        }
        if (st.activeDrawingTool !== null) {
          setActiveDrawingTool(null);
        }
        return;
      }

      if (inInput) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 't') {
          e.preventDefault();
          setActiveDrawingTool('segment');
        } else if (k === 'r') {
          e.preventDefault();
          setActiveDrawingTool('rayLine');
        } else if (k === 'h') {
          e.preventDefault();
          setActiveDrawingTool('horizontalStraightLine');
        } else if (k === 'f') {
          e.preventDefault();
          setActiveDrawingTool('fibonacciLine');
        } else if (k === 'e') {
          e.preventDefault();
          setActiveDrawingTool('trendBasedFib');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setSearchOpen,
    setIndicatorModalOpen,
    setActiveDrawingTool,
    setPickTickMode,
    setMobileDrawTrayOpen,
  ]);

  return (
    <div
      className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[var(--tv-canvas)] text-[var(--tv-text)]"
      data-hydrated={hasHydrated ? 'true' : 'false'}
    >
      <TopToolbar />

      <main className="relative flex min-h-0 flex-1 overflow-hidden p-0 min-[480px]:gap-2.5 min-[480px]:p-2.5 min-[480px]:pt-2">
        {/* Always-inline Floating Left Drawing Rail (only visible on Chart tab when < md, always visible on md+) */}
        <div
          className={`shrink-0 ${
            mobileTab === 'chart' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <DrawingSidebar />
        </div>

        {/* Center Chart Workspace (kept mounted on mobile for zero flicker) */}
        <div
          className={`relative min-h-0 min-w-0 flex-1 overflow-hidden ${
            mobileTab === 'chart' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <ChartGrid />
          <FloatingMobileDrawBar />
        </div>

        {/* Mobile Watchlist View */}
        {mobileTab === 'watchlist' && (
          <div className="flex min-h-0 flex-1 overflow-hidden min-[480px]:rounded-2xl min-[480px]:border min-[480px]:border-[var(--tv-border)] min-[480px]:shadow-[var(--tv-shadow)] md:hidden">
            <WatchlistPanel isMobileView />
          </div>
        )}

        {/* Mobile Market Overview View */}
        {mobileTab === 'market' && (
          <div className="flex min-h-0 flex-1 overflow-hidden min-[480px]:rounded-2xl min-[480px]:border min-[480px]:border-[var(--tv-border)] min-[480px]:shadow-[var(--tv-shadow)] md:hidden">
            <MarketOverviewPanel isMobileView />
          </div>
        )}

        {/* Mobile Tarigan Buddy View */}
        {mobileTab === 'buddy' && (
          <div className="flex min-h-0 flex-1 overflow-hidden min-[480px]:rounded-2xl min-[480px]:border min-[480px]:border-[var(--tv-border)] min-[480px]:shadow-[var(--tv-shadow)] md:hidden">
            <TariganBuddyPanel isMobileView />
          </div>
        )}

        {/* Floating Right Tabbed Sidebar: Watchlist | Market | Tarigan Buddy (Desktop) */}
        {watchlistOpen && (
          <div className="tv-panel hidden min-h-0 w-[344px] shrink-0 flex-col overflow-hidden bg-[var(--tv-sidebar)] md:flex xl:w-[360px]">
            <div className="shrink-0 p-2.5 pb-2">
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-canvas)]/55 p-1">
                <button
                  type="button"
                  onClick={() => setRightPanelTab('watchlist')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg text-[11.5px] font-semibold transition-colors ${
                    rightPanelTab === 'watchlist'
                      ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                      : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  Watchlist
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('market')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg text-[11.5px] font-semibold transition-colors ${
                    rightPanelTab === 'market'
                      ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                      : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  Market
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('buddy')}
                  className={`flex h-8 items-center justify-center gap-1 rounded-lg text-[11.5px] font-semibold transition-colors ${
                    rightPanelTab === 'buddy'
                      ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)] shadow-sm'
                      : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                  }`}
                >
                  <MessageSquareText
                    className={`h-3.5 w-3.5 ${rightPanelTab === 'buddy' ? '' : 'text-[var(--tv-gold)]'}`}
                  />
                  Buddy
                </button>
              </div>
            </div>

            {rightPanelTab === 'watchlist' ? (
              <WatchlistPanel embeddedInRightPanel />
            ) : rightPanelTab === 'market' ? (
              <MarketOverviewPanel embeddedInRightPanel />
            ) : (
              <TariganBuddyPanel embeddedInRightPanel />
            )}
          </div>
        )}
      </main>

      <MobileBottomNav />

      <SymbolSearchModal />
      <IndicatorSettings />
      <PriceAlertToast />
      <CloudAutoSync />
    </div>
  );
}
