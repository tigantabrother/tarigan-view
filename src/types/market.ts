export type AssetType = 'CRYPTO_USDT' | 'CRYPTO_IDR' | 'IDX_STOCK';

export type Timeframe = '5m' | '15m' | '1H' | '4H' | '1D' | '1W' | '1M';

export type LayoutType = '1x1' | '1x2' | '2x1' | '2x2';

export type ThemeMode = 'light' | 'dark';

export type RightPanelTab = 'watchlist' | 'market' | 'buddy';

export type MobileTab = 'watchlist' | 'chart' | 'market' | 'buddy';

export type MtfBias = 'bullish' | 'bearish' | 'mixed' | 'neutral';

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
  autoScale?: boolean;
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

export interface MtfTimeframeSnapshot {
  timeframe: Timeframe;
  tickTimestamp: number;
  tickIso: string;
  totalBars: number;
  ohlcv: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  };
  barChangePct: number | null;
  bias: MtfBias;
  activeIndicators: TickIndicatorSnapshot['activeIndicators'];
}

export interface MtfContextResponse {
  symbol: string;
  assetType: AssetType;
  primaryTimeframe: Timeframe;
  asOfTimestamp: number | null;
  activeIndicatorNames: string[];
  disabledIndicatorNames: string[];
  timeframes: MtfTimeframeSnapshot[];
  unavailableTimeframes: Array<{ timeframe: Timeframe; reason: string }>;
  computedAt: number;
}

export interface OrderbookLevel {
  price: number;
  volume: number;
  total: number;
  quoteValue: number;
}

export interface RunningTradeItem {
  id: string;
  price: number;
  qty: number;
  quoteValue: number;
  side: 'buy' | 'sell';
  timestamp: number;
}

export interface IdxLimitsInfo {
  ara: number;
  arb: number;
  tickSize: number;
  lotSize: 100;
}

export interface AssetKeyStats {
  name?: string;
  exchange?: string;
  last: number;
  prevClose: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  avgPrice: number | null;
  change: number;
  changePercent: number;
  volume: number | null;
  quoteVolume: number | null;
  tradeCount?: number | null;
  week52High?: number | null;
  week52Low?: number | null;
  change7dPct?: number | null;
  bestBid?: number | null;
  bestAsk?: number | null;
  idxLimits?: IdxLimitsInfo | null;
}

export interface MarketDepthApiResponse {
  symbol: string;
  assetType: AssetType;
  source: string;
  orderbookAvailable: boolean;
  orderbookNote?: string;
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
  bidTotalVol: number;
  askTotalVol: number;
  bidRatioPct: number;
  spread: number | null;
  spreadPct: number | null;
  trades: RunningTradeItem[];
  stats: AssetKeyStats | null;
  fetchedAt: number;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  assetType: AssetType;
  condition: 'above' | 'below';
  targetPrice: number;
  note?: string;
  active: boolean;
  triggeredAt?: number;
  createdAt: number;
}

export interface TradePlanNote {
  id: string;
  symbol: string;
  assetType: AssetType;
  bias: 'bullish' | 'bearish' | 'neutral';
  entry?: number;
  targetPrice?: number;
  stopLoss?: number;
  note: string;
  createdAt: number;
  updatedAt: number;
}

export interface BuddyMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: number;
  tickIso?: string;
  symbol?: string;
  timeframe?: Timeframe;
  mtfTimeframes?: Timeframe[];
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
