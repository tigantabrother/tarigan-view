'use client';

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type {
  AssetType,
  BuddyMessage,
  ChartPaneConfig,
  ChartPaneIndicators,
  ChartViewConfig,
  DrawingStyleConfig,
  DrawingToolType,
  IndicatorParams,
  LayoutType,
  MobileTab,
  PinnedTickState,
  PriceAlert,
  RightPanelTab,
  SyncConfig,
  ThemeMode,
  TickerQuote,
  Timeframe,
  TradePlanNote,
  WatchlistItem,
} from '@/types/market';

let idSeq = 0;
function createId(prefix: string): string {
  idSeq += 1;
  return `${prefix}-${Date.now()}-${idSeq}`;
}
import { formatDisplayName, normalizeSymbol } from '@/lib/format';

export const DEFAULT_VIEW: ChartViewConfig = {
  yAxisType: 'normal',
  yAxisReverse: false,
  autoScale: true,
  lockRatio: false,
  lockedPricePerBar: null,
};

export const DEFAULT_INDICATORS: ChartPaneIndicators = {
  ao: true,
  stochRsi: true,
  autoFib: true,
  highLowMarker: true,
  volumeProfile: true,
  vwap: false,
  volume: true,
  ema: [],
};

export const DEFAULT_INDICATOR_PARAMS: IndicatorParams = {
  aoFast: 5,
  aoSlow: 34,
  stochSmoothK: 3,
  stochSmoothD: 3,
  stochRsiLength: 14,
  stochLength: 14,
  autoFibLookback: 100,
  autoFibUseVisibleRange: false,
  vpRows: 24,
  vpValueAreaPct: 70,
};

export const DEFAULT_PANES: ChartPaneConfig[] = [
  {
    id: 'pane-1',
    symbol: 'BTCUSDT',
    assetType: 'CRYPTO_USDT',
    timeframe: '1D',
    indicators: { ...DEFAULT_INDICATORS, ema: [] },
    view: { ...DEFAULT_VIEW },
  },
  {
    id: 'pane-2',
    symbol: 'ARBIDR',
    assetType: 'CRYPTO_IDR',
    timeframe: '1D',
    indicators: { ...DEFAULT_INDICATORS, ema: [] },
    view: { ...DEFAULT_VIEW },
  },
  {
    id: 'pane-3',
    symbol: 'BBCA.JK',
    assetType: 'IDX_STOCK',
    timeframe: '1D',
    indicators: { ...DEFAULT_INDICATORS, ema: [] },
    view: { ...DEFAULT_VIEW },
  },
  {
    id: 'pane-4',
    symbol: 'ETHUSDT',
    assetType: 'CRYPTO_USDT',
    timeframe: '4H',
    indicators: { ...DEFAULT_INDICATORS, ema: [] },
    view: { ...DEFAULT_VIEW },
  },
];

export const DEFAULT_WATCHLIST: WatchlistItem[] = [
  // Crypto IDR
  { symbol: 'BTCIDR', displayName: 'BTC / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'ARBIDR', displayName: 'ARB / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'HBARIDR', displayName: 'HBAR / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'ETHIDR', displayName: 'ETH / IDR', assetType: 'CRYPTO_IDR' },
  { symbol: 'SOLIDR', displayName: 'SOL / IDR', assetType: 'CRYPTO_IDR' },
  // Crypto USDT
  { symbol: 'BTCUSDT', displayName: 'BTC / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'ETHUSDT', displayName: 'ETH / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'SOLUSDT', displayName: 'SOL / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'ARBUSDT', displayName: 'ARB / USDT', assetType: 'CRYPTO_USDT' },
  { symbol: 'HBARUSDT', displayName: 'HBAR / USDT', assetType: 'CRYPTO_USDT' },
  // IDX Stocks
  { symbol: 'BBCA.JK', displayName: 'BBCA', assetType: 'IDX_STOCK' },
  { symbol: 'BBRI.JK', displayName: 'BBRI', assetType: 'IDX_STOCK' },
  { symbol: 'BMRI.JK', displayName: 'BMRI', assetType: 'IDX_STOCK' },
  { symbol: 'TLKM.JK', displayName: 'TLKM', assetType: 'IDX_STOCK' },
  { symbol: 'WOWS.JK', displayName: 'WOWS', assetType: 'IDX_STOCK' },
];

export interface TerminalState {
  theme: ThemeMode;
  layout: LayoutType;
  panes: ChartPaneConfig[];
  activePaneId: string;
  sync: SyncConfig;
  indicatorParams: IndicatorParams;
  watchlist: WatchlistItem[];
  watchlistOpen: boolean;
  rightPanelTab: RightPanelTab;
  activeDrawingTool: DrawingToolType;
  magnetMode: boolean;
  defaultDrawingStyle: DrawingStyleConfig;
  mobileTab: MobileTab;
  mobileDrawTrayOpen: boolean;
  pickTickMode: boolean;
  pinnedTick: PinnedTickState;
  buddyMessages: BuddyMessage[];
  priceAlerts: PriceAlert[];
  tradePlans: TradePlanNote[];
  searchOpen: boolean;
  indicatorModalOpen: boolean;
  selectedOverlayInfo: { paneId: string; overlayId: string } | null;
  hasHydrated: boolean;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLayout: (layout: LayoutType) => void;
  setActivePane: (paneId: string) => void;
  setPaneSymbol: (paneId: string, symbol: string, assetType: AssetType) => void;
  setPaneTimeframe: (paneId: string, timeframe: Timeframe) => void;
  updatePaneIndicators: (paneId: string, patch: Partial<ChartPaneIndicators>) => void;
  resetPaneIndicators: (paneId: string) => void;
  updatePaneView: (paneId: string, patch: Partial<ChartViewConfig>) => void;
  resetPaneView: (paneId: string) => void;
  updateIndicatorParams: (patch: Partial<IndicatorParams>) => void;
  resetIndicatorParams: () => void;
  toggleSync: (key: keyof SyncConfig) => void;
  addWatchlistItem: (symbol: string, assetType: AssetType, displayName?: string) => void;
  removeWatchlistItem: (symbol: string) => void;
  updateWatchlistQuotes: (quotes: Record<string, TickerQuote>) => void;
  setActiveDrawingTool: (tool: DrawingToolType) => void;
  toggleMagnetMode: () => void;
  setDefaultDrawingStyle: (patch: Partial<DrawingStyleConfig>) => void;
  setWatchlistOpen: (open: boolean) => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  openMarket: () => void;
  openBuddy: () => void;
  setMobileTab: (tab: MobileTab) => void;
  setMobileDrawTrayOpen: (open: boolean) => void;
  toggleMobileDrawTray: () => void;
  setPickTickMode: (enabled: boolean) => void;
  setPinnedTick: (tick: PinnedTickState) => void;
  addBuddyMessage: (msg: BuddyMessage) => void;
  setBuddyMessages: (msgs: BuddyMessage[]) => void;
  clearBuddyMessages: (symbol?: string) => void;
  addPriceAlert: (alert: Omit<PriceAlert, 'id' | 'createdAt' | 'active'>) => void;
  removePriceAlert: (id: string) => void;
  togglePriceAlert: (id: string) => void;
  markAlertTriggered: (id: string, triggeredAt: number) => void;
  resetPriceAlert: (id: string) => void;
  setPriceAlerts: (alerts: PriceAlert[]) => void;
  addTradePlan: (plan: Omit<TradePlanNote, 'id' | 'createdAt' | 'updatedAt'>) => void;
  removeTradePlan: (id: string) => void;
  setTradePlans: (plans: TradePlanNote[]) => void;
  setSearchOpen: (open: boolean) => void;
  setIndicatorModalOpen: (open: boolean) => void;
  setSelectedOverlayInfo: (info: { paneId: string; overlayId: string } | null) => void;
  setHasHydrated: (hydrated: boolean) => void;
}

export function getVisiblePaneCount(layout: LayoutType): number {
  switch (layout) {
    case '1x1':
      return 1;
    case '1x2':
    case '2x1':
      return 2;
    case '2x2':
      return 4;
  }
}

const noopStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function sanitizePane(raw: Partial<ChartPaneConfig>, fallback: ChartPaneConfig): ChartPaneConfig {
  return {
    id: raw.id ?? fallback.id,
    symbol: raw.symbol ?? fallback.symbol,
    assetType: raw.assetType ?? fallback.assetType,
    timeframe: raw.timeframe ?? fallback.timeframe,
    indicators: {
      ...DEFAULT_INDICATORS,
      ...(raw.indicators ?? {}),
      ema: Array.isArray(raw.indicators?.ema) ? raw.indicators.ema : [],
    },
    view: {
      ...DEFAULT_VIEW,
      ...(raw.view ?? {}),
    },
  };
}

export const useTerminalStore = create<TerminalState>()(
  persist(
    (set) => ({
      theme: 'dark',
      layout: '1x1',
      panes: DEFAULT_PANES,
      activePaneId: 'pane-1',
      sync: { crosshair: true, timeframe: false, symbol: false },
      indicatorParams: DEFAULT_INDICATOR_PARAMS,
      watchlist: DEFAULT_WATCHLIST,
      watchlistOpen: true,
      rightPanelTab: 'watchlist',
      activeDrawingTool: null,
      magnetMode: false,
      defaultDrawingStyle: { color: '#34A87C', size: 1.5, style: 'solid' },
      mobileTab: 'chart',
      mobileDrawTrayOpen: false,
      pickTickMode: false,
      pinnedTick: null,
      buddyMessages: [],
      priceAlerts: [],
      tradePlans: [],
      searchOpen: false,
      indicatorModalOpen: false,
      selectedOverlayInfo: null,
      hasHydrated: false,

      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'light' ? 'dark' : 'light' })),

      setLayout: (layout) =>
        set((s) => {
          const count = getVisiblePaneCount(layout);
          const visibleIds = s.panes.slice(0, count).map((p) => p.id);
          const nextActive = visibleIds.includes(s.activePaneId)
            ? s.activePaneId
            : visibleIds[0];
          return { layout, activePaneId: nextActive };
        }),

      setActivePane: (paneId) => set({ activePaneId: paneId }),

      setPaneSymbol: (paneId, rawSymbol, assetType) =>
        set((s) => {
          const symbol = normalizeSymbol(rawSymbol, assetType);
          const panes = s.panes.map((pane) => {
            if (s.sync.symbol || pane.id === paneId) {
              return {
                ...pane,
                symbol,
                assetType,
                view: { ...pane.view, autoScale: true, lockRatio: false, lockedPricePerBar: null },
              };
            }
            return pane;
          });
          const pinnedTick =
            s.pinnedTick && (s.sync.symbol || s.pinnedTick.paneId === paneId)
              ? null
              : s.pinnedTick;
          return { panes, pinnedTick };
        }),

      setPaneTimeframe: (paneId, timeframe) =>
        set((s) => {
          const panes = s.panes.map((pane) => {
            if (s.sync.timeframe || pane.id === paneId) {
              return { ...pane, timeframe };
            }
            return pane;
          });
          const pinnedTick =
            s.pinnedTick && (s.sync.timeframe || s.pinnedTick.paneId === paneId)
              ? null
              : s.pinnedTick;
          return { panes, pinnedTick };
        }),

      updatePaneIndicators: (paneId, patch) =>
        set((s) => ({
          panes: s.panes.map((pane) =>
            pane.id === paneId
              ? { ...pane, indicators: { ...pane.indicators, ...patch } }
              : pane,
          ),
        })),

      resetPaneIndicators: (paneId) =>
        set((s) => ({
          panes: s.panes.map((pane) =>
            pane.id === paneId
              ? { ...pane, indicators: { ...DEFAULT_INDICATORS, ema: [] } }
              : pane,
          ),
        })),

      updatePaneView: (paneId, patch) =>
        set((s) => ({
          panes: s.panes.map((pane) =>
            pane.id === paneId
              ? { ...pane, view: { ...DEFAULT_VIEW, ...pane.view, ...patch } }
              : pane,
          ),
        })),

      resetPaneView: (paneId) =>
        set((s) => ({
          panes: s.panes.map((pane) =>
            pane.id === paneId ? { ...pane, view: { ...DEFAULT_VIEW } } : pane,
          ),
        })),

      updateIndicatorParams: (patch) =>
        set((s) => ({
          indicatorParams: { ...s.indicatorParams, ...patch },
        })),

      resetIndicatorParams: () => set({ indicatorParams: DEFAULT_INDICATOR_PARAMS }),

      toggleSync: (key) =>
        set((s) => ({ sync: { ...s.sync, [key]: !s.sync[key] } })),

      addWatchlistItem: (rawSymbol, assetType, displayName) =>
        set((s) => {
          const symbol = normalizeSymbol(rawSymbol, assetType);
          if (!symbol || s.watchlist.some((w) => w.symbol === symbol)) {
            return s;
          }
          return {
            watchlist: [
              ...s.watchlist,
              {
                symbol,
                assetType,
                displayName: displayName ?? formatDisplayName(symbol, assetType),
              },
            ],
          };
        }),

      removeWatchlistItem: (symbol) =>
        set((s) => ({
          watchlist: s.watchlist.filter((w) => w.symbol !== symbol),
        })),

      updateWatchlistQuotes: (quotes) =>
        set((s) => ({
          watchlist: s.watchlist.map((item) => {
            const q = quotes[item.symbol];
            if (!q) return item;
            return {
              ...item,
              price: q.price,
              change: q.change,
              changePercent: q.changePercent,
            };
          }),
        })),

      setActiveDrawingTool: (tool) => set({ activeDrawingTool: tool }),
      toggleMagnetMode: () => set((s) => ({ magnetMode: !s.magnetMode })),
      setDefaultDrawingStyle: (patch) =>
        set((s) => ({
          defaultDrawingStyle: { ...s.defaultDrawingStyle, ...patch },
        })),
      setWatchlistOpen: (open) => set({ watchlistOpen: open }),
      setRightPanelTab: (tab) => set({ rightPanelTab: tab }),
      openMarket: () =>
        set({
          watchlistOpen: true,
          rightPanelTab: 'market',
          mobileTab: 'market',
        }),
      openBuddy: () =>
        set({
          watchlistOpen: true,
          rightPanelTab: 'buddy',
          mobileTab: 'buddy',
        }),
      setMobileTab: (tab) => set({ mobileTab: tab }),
      setMobileDrawTrayOpen: (open) => set({ mobileDrawTrayOpen: open }),
      toggleMobileDrawTray: () =>
        set((s) => ({ mobileDrawTrayOpen: !s.mobileDrawTrayOpen })),
      setPickTickMode: (enabled) => set({ pickTickMode: enabled }),
      setPinnedTick: (tick) => set({ pinnedTick: tick }),
      addBuddyMessage: (msg) =>
        set((s) => ({
          buddyMessages: [...s.buddyMessages, msg].slice(-100),
        })),
      setBuddyMessages: (msgs) =>
        set({
          buddyMessages: msgs.slice(-100),
        }),
      clearBuddyMessages: (symbol) =>
        set((s) => ({
          buddyMessages: symbol
            ? s.buddyMessages.filter((m) => m.symbol !== symbol)
            : [],
        })),
      addPriceAlert: (alert) =>
        set((s) => {
          const item: PriceAlert = {
            ...alert,
            id: createId('al'),
            active: true,
            createdAt: Date.now(),
          };
          return { priceAlerts: [item, ...s.priceAlerts].slice(0, 50) };
        }),
      removePriceAlert: (id) =>
        set((s) => ({
          priceAlerts: s.priceAlerts.filter((a) => a.id !== id),
        })),
      togglePriceAlert: (id) =>
        set((s) => ({
          priceAlerts: s.priceAlerts.map((a) =>
            a.id === id ? { ...a, active: !a.active, triggeredAt: !a.active ? undefined : a.triggeredAt } : a,
          ),
        })),
      markAlertTriggered: (id, triggeredAt) =>
        set((s) => ({
          priceAlerts: s.priceAlerts.map((a) =>
            a.id === id ? { ...a, active: false, triggeredAt } : a,
          ),
        })),
      resetPriceAlert: (id) =>
        set((s) => ({
          priceAlerts: s.priceAlerts.map((a) =>
            a.id === id ? { ...a, active: true, triggeredAt: undefined } : a,
          ),
        })),
      setPriceAlerts: (alerts) => set({ priceAlerts: alerts.slice(0, 50) }),
      addTradePlan: (plan) =>
        set((s) => {
          const now = Date.now();
          const item: TradePlanNote = {
            ...plan,
            id: createId('tp'),
            createdAt: now,
            updatedAt: now,
          };
          return { tradePlans: [item, ...s.tradePlans].slice(0, 100) };
        }),
      removeTradePlan: (id) =>
        set((s) => ({
          tradePlans: s.tradePlans.filter((p) => p.id !== id),
        })),
      setTradePlans: (plans) => set({ tradePlans: plans.slice(0, 100) }),
      setSearchOpen: (open) => set({ searchOpen: open }),
      setIndicatorModalOpen: (open) => set({ indicatorModalOpen: open }),
      setSelectedOverlayInfo: (info) => set({ selectedOverlayInfo: info }),
      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),
    }),
    {
      name: 'tariganview-terminal-v1',
      version: 5,
      storage: createJSONStorage(() =>
        typeof window !== 'undefined' ? window.localStorage : noopStorage,
      ),
      migrate: (persistedState: unknown, version: number) => {
        const prev = (persistedState ?? {}) as Partial<TerminalState>;
        const prevPanes = Array.isArray(prev.panes) ? prev.panes : [];
        const panes = DEFAULT_PANES.map((def, idx) => {
          const sanitized = sanitizePane(prevPanes[idx] ?? {}, def);
          if (version < 5) {
            return {
              ...sanitized,
              view: {
                ...sanitized.view,
                autoScale: true,
                lockRatio: false,
                lockedPricePerBar: null,
              },
            };
          }
          return sanitized;
        });
        return {
          ...prev,
          theme: version < 2 ? 'dark' : (prev.theme ?? 'dark'),
          panes,
          indicatorParams: {
            ...DEFAULT_INDICATOR_PARAMS,
            ...(prev.indicatorParams ?? {}),
          },
          defaultDrawingStyle:
            version < 2
              ? { color: '#34A87C', size: 1.5, style: 'solid' as const }
              : (prev.defaultDrawingStyle ?? { color: '#34A87C', size: 1.5, style: 'solid' as const }),
          rightPanelTab: prev.rightPanelTab ?? 'watchlist',
          buddyMessages: Array.isArray(prev.buddyMessages) ? prev.buddyMessages.slice(-100) : [],
          priceAlerts: Array.isArray(prev.priceAlerts) ? prev.priceAlerts.slice(0, 50) : [],
          tradePlans: Array.isArray(prev.tradePlans) ? prev.tradePlans.slice(0, 100) : [],
        };
      },
      partialize: (state) => ({
        theme: state.theme,
        layout: state.layout,
        panes: state.panes,
        activePaneId: state.activePaneId,
        sync: state.sync,
        indicatorParams: state.indicatorParams,
        watchlist: state.watchlist.map(({ symbol, displayName, assetType }) => ({
          symbol,
          displayName,
          assetType,
        })),
        watchlistOpen: state.watchlistOpen,
        rightPanelTab: state.rightPanelTab,
        magnetMode: state.magnetMode,
        defaultDrawingStyle: state.defaultDrawingStyle,
        buddyMessages: state.buddyMessages.slice(-100),
        priceAlerts: state.priceAlerts.slice(0, 50),
        tradePlans: state.tradePlans.slice(0, 100),
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
