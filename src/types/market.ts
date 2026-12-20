export type AssetType = 'CRYPTO_USDT' | 'CRYPTO_IDR' | 'IDX_STOCK';

export type Timeframe = '5m' | '15m' | '1H' | '4H' | '1D' | '1W' | '1M';

export type LayoutType = '1x1' | '1x2' | '2x1' | '2x2';

export type ThemeMode = 'light' | 'dark';

export type RightPanelTab = 'watchlist' | 'buddy';

export type YAxisScaleType = 'normal' | 'log' | 'percentage';

export type DrawingToolType =
  | null
  | 'segment'
  | 'rayLine'
  | 'horizontalStraightLine'
  | 'horizontalRayLine'
  | 'fibonacciLine'
  | 'trendBasedFib'
  | 'priceRange';

export type ConnectionStatus =
  | 'live'
  | 'polling'
  | 'reconnecting'
  | 'error'
  | 'delayed';

export interface Candle {
  timestamp: number; // Unix ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface WatchlistItem {
  symbol: string;       // e.g. "ARBIDR", "BTCUSDT", "BBCA.JK"
  displayName: string;  // e.g. "ARB / IDR"
  assetType: AssetType;
  price?: number;
  change?: number;
  changePercent?: number;
}

export interface TickerQuote {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  updatedAt: number;
}

export interface ChartPaneIndicators {
  ao: boolean;
  stochRsi: boolean;
  autoFib: boolean;
  highLowMarker: boolean;
  volumeProfile: boolean;
  vwap: boolean;
  volume: boolean;
  ema: number[];        // e.g. [20, 50, 200]
}

export interface ChartViewConfig {
  yAxisType: YAxisScaleType;
  yAxisReverse: boolean;
  lockRatio: boolean;
  lockedPricePerBar: number | null;
}

export interface ChartPaneConfig {
  id: string;
  symbol: string;
  assetType: AssetType;
  timeframe: Timeframe;
  indicators: ChartPaneIndicators;
  view: ChartViewConfig;
}

export interface IndicatorParams {
  aoFast: number;
  aoSlow: number;
  stochSmoothK: number;
  stochSmoothD: number;
  stochRsiLength: number;
  stochLength: number;
  autoFibLookback: number;
  autoFibUseVisibleRange: boolean;
  vpRows: number;
  vpValueAreaPct: number;
}

export interface SyncConfig {
  crosshair: boolean;
  timeframe: boolean;
  symbol: boolean;
}

export interface DrawingStyleConfig {
  color: string;
  size: number;
  style: 'solid' | 'dashed';
}

export interface SavedDrawing {
  id: string;
  symbol: string;
  name: string;         // klinecharts overlay name
  points: Array<{ timestamp?: number; value?: number }>;
  styles?: Record<string, unknown>;
}

export type PinnedTickState = {
  paneId: string;
  symbol: string;
  timeframe: Timeframe;
  timestamp: number;
  index: number;
} | null;

export interface TickAoSnapshot {
  fast: number;
  slow: number;
  value: number;
  prevValue: number | null;
  color: 'green' | 'red';
  aboveZero: boolean;
  zeroCross: 'bullish_cross' | 'bearish_cross' | 'none';
  recent5: number[];
}

export interface TickStochRsiSnapshot {
  params: [number, number, number, number];
  k: number;
  d: number;
  prevK: number | null;
  prevD: number | null;
  zone: 'oversold' | 'overbought' | 'neutral';
  crossover: 'bullish_cross' | 'bearish_cross' | 'none';
}

export interface TickAutoFibSnapshot {
  lookbackMode: 'visible_range' | 'fixed_lookback';
  lookbackBars: number;
  swingHigh: number;
  swingLow: number;
  levels: Array<{ ratio: string; price: number }>;
  nearestSupport: { ratio: string; price: number; distancePct: number } | null;
  nearestResistance: { ratio: string; price: number; distancePct: number } | null;
}

export interface TickHighLowSnapshot {
  visibleHigh: number;
  visibleLow: number;
  distanceFromHighPct: number;
  distanceFromLowPct: number;
}

export interface TickVolumeProfileSnapshot {
  rows: number;
  valueAreaPct: number;
  poc: number;
  vah: number;
  val: number;
  position: 'above_VAH' | 'inside_VA' | 'below_VAL';
  distanceToPocPct: number;
}

export interface TickEmaSnapshot {
  period: number;
  value: number;
  closeRelation: 'above' | 'below';
  distancePct: number;
}

export interface TickVwapSnapshot {
  value: number;
  closeRelation: 'above' | 'below';
  distancePct: number;
}

export interface TickVolumeSnapshot {
  value: number;
  sma20: number | null;
  ratio: number | null;
}

export interface TickDrawingSnapshot {
  name: string;
  prices: number[];
}

export interface TickIndicatorSnapshot {
  symbol: string;
  assetType: AssetType;
  timeframe: Timeframe;
  tickIndex: number;
  totalBars: number;
  tickTimestamp: number;
  tickIso: string;
  isLatest: boolean;
  ohlcv: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  };
  prevClose: number | null;
  barChangePct: number | null;
  activeIndicatorNames: string[];
  disabledIndicatorNames: string[];
  activeIndicators: {
    ao?: TickAoSnapshot;
    stochRsi?: TickStochRsiSnapshot;
    autoFib?: TickAutoFibSnapshot;
    highLowMarker?: TickHighLowSnapshot;
    volumeProfile?: TickVolumeProfileSnapshot;
    ema?: TickEmaSnapshot[];
    vwap?: TickVwapSnapshot;
    volume?: TickVolumeSnapshot;
  };
  drawings: TickDrawingSnapshot[];
}

export interface BuddyMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: number;
  tickIso?: string;
  symbol?: string;
  timeframe?: Timeframe;
  durationMs?: number;
  needsLogin?: boolean;
  cliCommand?: string;
}

export interface KlinesApiResponse {
  symbol: string;
  assetType: AssetType;
  timeframe: Timeframe;
  source: string;
  candles: Candle[];
  delayed?: boolean;
  fetchedAt: number;
  error?: string;
}

export interface TickerApiResponse {
  tickers: Record<string, TickerQuote>;
  fetchedAt: number;
}
