import type {
  AssetType,
  Candle,
  ChartPaneIndicators,
  ChartViewConfig,
  IndicatorParams,
  MtfBias,
  MtfContextResponse,
  MtfTimeframeSnapshot,
  TickIndicatorSnapshot,
  Timeframe,
} from '@/types/market';
import { ALL_TIMEFRAMES, normalizeSymbol } from '@/lib/format';
import { fetchBinanceKlines } from '@/lib/datafeed/binance';
import { fetchIndodaxKlines } from '@/lib/datafeed/indodax';
import { fetchYahooKlines } from '@/lib/datafeed/yahoo';
import { extractTickSnapshot } from './extractTickSnapshot';

const DEFAULT_VIEW_FALLBACK: ChartViewConfig = {
  yAxisType: 'normal',
  yAxisReverse: false,
  lockRatio: false,
  lockedPricePerBar: null,
};

const MTF_TTL_MS: Record<Timeframe, number> = {
  '5m': 15_000,
  '15m': 15_000,
  '1H': 30_000,
  '4H': 30_000,
  '1D': 90_000,
  '1W': 90_000,
  '1M': 90_000,
};

const MAX_CACHE_ENTRIES = 200;
const mtfCandleCache = new Map<string, { expiresAt: number; candles: Candle[] }>();

function setCachedCandles(key: string, candles: Candle[], ttlMs: number): void {
  if (mtfCandleCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = mtfCandleCache.keys().next().value;
    if (firstKey !== undefined) {
      mtfCandleCache.delete(firstKey);
    }
  }
  mtfCandleCache.set(key, { expiresAt: Date.now() + ttlMs, candles });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function fetchCandlesForMtf(
  symbol: string,
  assetType: AssetType,
  timeframe: Timeframe,
): Promise<Candle[]> {
  const key = `${assetType}:${symbol}:${timeframe}`;
  const now = Date.now();
  const cached = mtfCandleCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.candles;
  }

  let candles: Candle[];
  if (assetType === 'CRYPTO_USDT') {
    candles = await withTimeout(fetchBinanceKlines(symbol, timeframe, 300), 5500, `Binance ${timeframe}`);
  } else if (assetType === 'CRYPTO_IDR') {
    const res = await withTimeout(fetchIndodaxKlines(symbol, timeframe), 5500, `Indodax ${timeframe}`);
    candles = res.candles;
  } else {
    candles = await withTimeout(fetchYahooKlines(symbol, timeframe), 5500, `Yahoo ${timeframe}`);
  }

  if (candles.length > 0) {
    setCachedCandles(key, candles, MTF_TTL_MS[timeframe]);
  }
  return candles;
}

/**
 * Strictly scores bullish vs bearish bias using ONLY indicators present in `activeIndicators`.
 */
export function deriveBiasFromActiveIndicators(
  activeIndicators: TickIndicatorSnapshot['activeIndicators'],
): MtfBias {
  let bull = 0;
  let bear = 0;

  if (activeIndicators.stochRsi) {
    const sr = activeIndicators.stochRsi;
    if (sr.zone === 'oversold' || sr.crossover === 'bullish_cross') bull += 1;
    if (sr.zone === 'overbought' || sr.crossover === 'bearish_cross') bear += 1;
  }

  if (activeIndicators.ao) {
    const ao = activeIndicators.ao;
    if (ao.aboveZero && ao.color === 'green') bull += 1;
    if (!ao.aboveZero && ao.color === 'red') bear += 1;
    if (ao.zeroCross === 'bullish_cross') bull += 1;
    if (ao.zeroCross === 'bearish_cross') bear += 1;
  }

  if (activeIndicators.ema && activeIndicators.ema.length > 0) {
    let aboveCount = 0;
    let belowCount = 0;
    for (const e of activeIndicators.ema) {
      if (e.closeRelation === 'above') aboveCount += 1;
      else belowCount += 1;
    }
    if (aboveCount > belowCount) bull += 1;
    else if (belowCount > aboveCount) bear += 1;
  }

  if (activeIndicators.vwap) {
    if (activeIndicators.vwap.closeRelation === 'above') bull += 1;
    else bear += 1;
  }

  if (activeIndicators.volumeProfile) {
    if (activeIndicators.volumeProfile.position === 'above_VAH') bull += 1;
    else if (activeIndicators.volumeProfile.position === 'below_VAL') bear += 1;
  }

  if (bull === 0 && bear === 0) return 'neutral';
  if (bull === bear) return 'mixed';
  return bull > bear ? 'bullish' : 'bearish';
}

export interface ComputeMtfContextInput {
  symbol: string;
  assetType: AssetType;
  primaryTimeframe: Timeframe;
  indicators: ChartPaneIndicators;
  indicatorParams: IndicatorParams;
  asOfTimestamp?: number | null;
  compactLevels?: boolean;
}

export async function computeMtfContext(
  input: ComputeMtfContextInput,
): Promise<MtfContextResponse> {
  const symbol = normalizeSymbol(input.symbol, input.assetType);
  const asOf =
    typeof input.asOfTimestamp === 'number' && Number.isFinite(input.asOfTimestamp)
      ? input.asOfTimestamp
      : null;

  const settled = await Promise.allSettled(
    ALL_TIMEFRAMES.map(async (tf) => {
      const candles = await fetchCandlesForMtf(symbol, input.assetType, tf);
      return { tf, candles };
    }),
  );

  const timeframes: MtfTimeframeSnapshot[] = [];
  const unavailableTimeframes: Array<{ timeframe: Timeframe; reason: string }> = [];
  let activeIndicatorNames: string[] = [];
  let disabledIndicatorNames: string[] = [];

  for (let i = 0; i < ALL_TIMEFRAMES.length; i++) {
    const tf = ALL_TIMEFRAMES[i];
    const outcome = settled[i];

    if (outcome.status === 'rejected') {
      unavailableTimeframes.push({
        timeframe: tf,
        reason: outcome.reason instanceof Error ? outcome.reason.message : 'Gagal mengambil data candle',
      });
      continue;
    }

    const rawCandles = outcome.value.candles;
    if (!rawCandles || rawCandles.length === 0) {
      unavailableTimeframes.push({
        timeframe: tf,
        reason: 'Data candle kosong',
      });
      continue;
    }

    const alignedCandles =
      asOf !== null ? rawCandles.filter((c) => c.timestamp <= asOf) : rawCandles;

    if (alignedCandles.length === 0) {
      unavailableTimeframes.push({
        timeframe: tf,
        reason: 'Belum ada candle sebelum timestamp target',
      });
      continue;
    }

    const snap = extractTickSnapshot({
      candles: alignedCandles,
      targetIndex: alignedCandles.length - 1,
      pane: {
        id: 'mtf',
        symbol,
        assetType: input.assetType,
        timeframe: tf,
        indicators: input.indicators,
        view: DEFAULT_VIEW_FALLBACK,
      },
      indicatorParams: input.indicatorParams,
      visibleRange: {
        from: Math.max(0, alignedCandles.length - 120),
        to: alignedCandles.length,
      },
      savedDrawings: [],
    });

    if (!snap) {
      unavailableTimeframes.push({
        timeframe: tf,
        reason: 'Gagal menghitung snapshot indikator',
      });
      continue;
    }

    if (tf === input.primaryTimeframe || activeIndicatorNames.length === 0) {
      activeIndicatorNames = snap.activeIndicatorNames;
      disabledIndicatorNames = snap.disabledIndicatorNames;
    }

    const activeIndicators: TickIndicatorSnapshot['activeIndicators'] = {
      ...snap.activeIndicators,
    };

    if (
      input.compactLevels &&
      tf !== input.primaryTimeframe &&
      activeIndicators.autoFib
    ) {
      activeIndicators.autoFib = {
        ...activeIndicators.autoFib,
        levels: [],
      };
    }

    timeframes.push({
      timeframe: tf,
      tickTimestamp: snap.tickTimestamp,
      tickIso: snap.tickIso,
      totalBars: snap.totalBars,
      ohlcv: snap.ohlcv,
      barChangePct: snap.barChangePct,
      bias: deriveBiasFromActiveIndicators(activeIndicators),
      activeIndicators,
    });
  }

  return {
    symbol,
    assetType: input.assetType,
    primaryTimeframe: input.primaryTimeframe,
    asOfTimestamp: asOf,
    activeIndicatorNames,
    disabledIndicatorNames,
    timeframes,
    unavailableTimeframes,
    computedAt: Date.now(),
  };
}
