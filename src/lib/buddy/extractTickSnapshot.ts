import type {
  Candle,
  ChartPaneConfig,
  IndicatorParams,
  SavedDrawing,
  TickIndicatorSnapshot,
} from '@/types/market';
import { calcAO } from '@/lib/indicators/ao';
import { calcStochRsi } from '@/lib/indicators/stochRsi';
import { computeAutoFibLevels } from '@/lib/indicators/autoFib';
import { computeVolumeProfile } from '@/lib/indicators/volumeProfile';

export interface ExtractTickSnapshotInput {
  candles: Candle[];
  targetIndex: number;
  pane: ChartPaneConfig;
  indicatorParams: IndicatorParams;
  visibleRange: { from: number; to: number };
  savedDrawings?: SavedDrawing[];
}

function roundNum(val: number, decimals = 6): number {
  if (!Number.isFinite(val)) return 0;
  const abs = Math.abs(val);
  if (abs >= 1000) return Number(val.toFixed(2));
  if (abs >= 1) return Number(val.toFixed(Math.min(4, decimals)));
  return Number(val.toFixed(decimals));
}

function pctDiff(a: number, b: number): number {
  if (!Number.isFinite(b) || b === 0) return 0;
  return Number((((a - b) / b) * 100).toFixed(2));
}

function computeEmaAt(candles: Candle[], period: number, targetIndex: number): number | null {
  const p = Math.max(1, Math.floor(period));
  if (targetIndex < p - 1) return null;
  let sum = 0;
  for (let i = 0; i < p; i++) {
    sum += candles[i].close;
  }
  let ema = sum / p;
  const mult = 2 / (p + 1);
  for (let i = p; i <= targetIndex; i++) {
    ema = (candles[i].close - ema) * mult + ema;
  }
  return ema;
}

function computeVwapAt(candles: Candle[], targetIndex: number): number | null {
  if (targetIndex < 0 || candles.length === 0) return null;
  let isIntraday = false;
  if (candles.length >= 3) {
    const gap = candles[candles.length - 1].timestamp - candles[candles.length - 2].timestamp;
    isIntraday = gap > 0 && gap < 12 * 3600 * 1000;
  }

  let cumPV = 0;
  let cumVol = 0;
  let prevDayKey = '';

  for (let i = 0; i <= targetIndex; i++) {
    const bar = candles[i];
    if (isIntraday) {
      const d = new Date(bar.timestamp);
      const dayKey = `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
      if (dayKey !== prevDayKey) {
        cumPV = 0;
        cumVol = 0;
        prevDayKey = dayKey;
      }
    }
    const typical = (bar.high + bar.low + bar.close) / 3;
    const vol = Number.isFinite(bar.volume) ? bar.volume : 0;
    cumPV += typical * vol;
    cumVol += vol;
  }

  return cumVol > 0 ? cumPV / cumVol : (candles[targetIndex].high + candles[targetIndex].low + candles[targetIndex].close) / 3;
}

/**
 * Strictly extracts ONLY the indicators enabled on the given pane at the exact target tick.
 * Disabled indicators are omitted from `activeIndicators` and explicitly listed in `disabledIndicatorNames`.
 */
export function extractTickSnapshot({
  candles,
  targetIndex,
  pane,
  indicatorParams,
  visibleRange,
  savedDrawings = [],
}: ExtractTickSnapshotInput): TickIndicatorSnapshot | null {
  if (!candles || candles.length === 0) return null;
  const idx = Math.max(0, Math.min(candles.length - 1, Math.floor(targetIndex)));
  const bar = candles[idx];
  const prevBar = idx > 0 ? candles[idx - 1] : null;
  const close = bar.close;

  const ind = pane.indicators;
  const activeIndicatorNames: string[] = [];
  const disabledIndicatorNames: string[] = [];
  const activeIndicators: TickIndicatorSnapshot['activeIndicators'] = {};

  // 1. Awesome Oscillator
  if (ind.ao) {
    activeIndicatorNames.push(`Awesome Oscillator (${indicatorParams.aoFast}, ${indicatorParams.aoSlow})`);
    const aoSeries = calcAO(candles.slice(0, idx + 1), indicatorParams.aoFast, indicatorParams.aoSlow);
    const curAo = aoSeries[idx]?.ao;
    const prevAo = idx > 0 ? aoSeries[idx - 1]?.ao : undefined;
    if (curAo !== undefined && Number.isFinite(curAo)) {
      const recent5 = aoSeries
        .slice(Math.max(0, idx - 4), idx + 1)
        .map((r) => r.ao)
        .filter((v): v is number => v !== undefined && Number.isFinite(v))
        .map((v) => roundNum(v, 4));
      let zeroCross: 'bullish_cross' | 'bearish_cross' | 'none' = 'none';
      if (prevAo !== undefined && Number.isFinite(prevAo)) {
        if (prevAo <= 0 && curAo > 0) zeroCross = 'bullish_cross';
        else if (prevAo >= 0 && curAo < 0) zeroCross = 'bearish_cross';
      }
      activeIndicators.ao = {
        fast: indicatorParams.aoFast,
        slow: indicatorParams.aoSlow,
        value: roundNum(curAo, 4),
        prevValue: prevAo !== undefined && Number.isFinite(prevAo) ? roundNum(prevAo, 4) : null,
        color: prevAo !== undefined ? (curAo >= prevAo ? 'green' : 'red') : curAo >= 0 ? 'green' : 'red',
        aboveZero: curAo >= 0,
        zeroCross,
        recent5,
      };
    }
  } else {
    disabledIndicatorNames.push('Awesome Oscillator (AO)');
  }

  // 2. Stochastic RSI
  if (ind.stochRsi) {
    const paramsTuple: [number, number, number, number] = [
      indicatorParams.stochSmoothK,
      indicatorParams.stochSmoothD,
      indicatorParams.stochRsiLength,
      indicatorParams.stochLength,
    ];
    activeIndicatorNames.push(`Stochastic RSI (${paramsTuple.join(', ')})`);
    const srSeries = calcStochRsi(
      candles.slice(0, idx + 1),
      paramsTuple[0],
      paramsTuple[1],
      paramsTuple[2],
      paramsTuple[3],
    );
    const cur = srSeries[idx];
    const prev = idx > 0 ? srSeries[idx - 1] : undefined;
    if (cur?.k !== undefined && cur?.d !== undefined && Number.isFinite(cur.k) && Number.isFinite(cur.d)) {
      const k = Number(cur.k.toFixed(2));
      const d = Number(cur.d.toFixed(2));
      const prevK = prev?.k !== undefined && Number.isFinite(prev.k) ? Number(prev.k.toFixed(2)) : null;
      const prevD = prev?.d !== undefined && Number.isFinite(prev.d) ? Number(prev.d.toFixed(2)) : null;
      let crossover: 'bullish_cross' | 'bearish_cross' | 'none' = 'none';
      if (prevK !== null && prevD !== null) {
        if (prevK <= prevD && k > d) crossover = 'bullish_cross';
        else if (prevK >= prevD && k < d) crossover = 'bearish_cross';
      }
      const zone: 'oversold' | 'overbought' | 'neutral' =
        k <= 20 ? 'oversold' : k >= 80 ? 'overbought' : 'neutral';
      activeIndicators.stochRsi = {
        params: paramsTuple,
        k,
        d,
        prevK,
        prevD,
        zone,
        crossover,
      };
    }
  } else {
    disabledIndicatorNames.push('Stochastic RSI');
  }

  // 3. Auto Fib Retracement
  if (ind.autoFib) {
    activeIndicatorNames.push(
      indicatorParams.autoFibUseVisibleRange
        ? 'Auto Fib Retracement (visible range)'
        : `Auto Fib Retracement (${indicatorParams.autoFibLookback} bars)`,
    );
    const fibStart = indicatorParams.autoFibUseVisibleRange
      ? Math.max(0, visibleRange.from)
      : Math.max(0, idx + 1 - indicatorParams.autoFibLookback);
    const fibEnd = indicatorParams.autoFibUseVisibleRange
      ? Math.min(candles.length - 1, Math.max(0, visibleRange.to - 1))
      : idx;
    const fib = computeAutoFibLevels(candles, fibStart, fibEnd);
    if (fib) {
      const levels = fib.levels.map((l) => ({
        ratio: l.label,
        price: roundNum(l.price),
      }));
      const supports = levels
        .filter((l) => l.price <= close)
        .sort((a, b) => b.price - a.price);
      const resistances = levels
        .filter((l) => l.price > close)
        .sort((a, b) => a.price - b.price);
      activeIndicators.autoFib = {
        lookbackMode: indicatorParams.autoFibUseVisibleRange ? 'visible_range' : 'fixed_lookback',
        lookbackBars: Math.max(1, fibEnd - fibStart + 1),
        swingHigh: roundNum(fib.high),
        swingLow: roundNum(fib.low),
        levels,
        nearestSupport: supports[0]
          ? { ...supports[0], distancePct: pctDiff(close, supports[0].price) }
          : null,
        nearestResistance: resistances[0]
          ? { ...resistances[0], distancePct: pctDiff(resistances[0].price, close) }
          : null,
      };
    }
  } else {
    disabledIndicatorNames.push('Auto Fib Retracement');
  }

  // 4. High / Low Marker
  if (ind.highLowMarker) {
    activeIndicatorNames.push('High / Low Marker');
    const from = Math.max(0, Math.min(visibleRange.from, candles.length - 1));
    const to = Math.max(from, Math.min(Math.max(0, visibleRange.to - 1), candles.length - 1));
    let vHigh = -Infinity;
    let vLow = Infinity;
    for (let i = from; i <= to; i++) {
      if (candles[i].high > vHigh) vHigh = candles[i].high;
      if (candles[i].low < vLow) vLow = candles[i].low;
    }
    if (Number.isFinite(vHigh) && Number.isFinite(vLow)) {
      activeIndicators.highLowMarker = {
        visibleHigh: roundNum(vHigh),
        visibleLow: roundNum(vLow),
        distanceFromHighPct: pctDiff(close, vHigh),
        distanceFromLowPct: pctDiff(close, vLow),
      };
    }
  } else {
    disabledIndicatorNames.push('High / Low Marker');
  }

  // 5. Volume Profile (VRVP)
  if (ind.volumeProfile) {
    activeIndicatorNames.push(`Volume Profile (${indicatorParams.vpRows} rows, ${indicatorParams.vpValueAreaPct}% VA)`);
    const vp = computeVolumeProfile(
      candles,
      visibleRange.from,
      Math.max(0, visibleRange.to - 1),
      indicatorParams.vpRows,
      indicatorParams.vpValueAreaPct,
    );
    if (vp) {
      const position: 'above_VAH' | 'inside_VA' | 'below_VAL' =
        close > vp.vahPrice
          ? 'above_VAH'
          : close < vp.valPrice
            ? 'below_VAL'
            : 'inside_VA';
      activeIndicators.volumeProfile = {
        rows: indicatorParams.vpRows,
        valueAreaPct: indicatorParams.vpValueAreaPct,
        poc: roundNum(vp.pocPrice),
        vah: roundNum(vp.vahPrice),
        val: roundNum(vp.valPrice),
        position,
        distanceToPocPct: pctDiff(close, vp.pocPrice),
      };
    }
  } else {
    disabledIndicatorNames.push('Volume Profile (VRVP)');
  }

  // 6. EMA(s)
  if (Array.isArray(ind.ema) && ind.ema.length > 0) {
    const emaResults = [];
    for (const period of ind.ema) {
      const val = computeEmaAt(candles, period, idx);
      if (val !== null && Number.isFinite(val)) {
        emaResults.push({
          period,
          value: roundNum(val),
          closeRelation: (close >= val ? 'above' : 'below') as 'above' | 'below',
          distancePct: pctDiff(close, val),
        });
      }
    }
    if (emaResults.length > 0) {
      activeIndicatorNames.push(`EMA (${ind.ema.join(', ')})`);
      activeIndicators.ema = emaResults;
    }
  } else {
    disabledIndicatorNames.push('EMA');
  }

  // 7. VWAP
  if (ind.vwap) {
    activeIndicatorNames.push('VWAP');
    const vwapVal = computeVwapAt(candles, idx);
    if (vwapVal !== null && Number.isFinite(vwapVal)) {
      activeIndicators.vwap = {
        value: roundNum(vwapVal),
        closeRelation: close >= vwapVal ? 'above' : 'below',
        distancePct: pctDiff(close, vwapVal),
      };
    }
  } else {
    disabledIndicatorNames.push('VWAP');
  }

  // 8. Volume Histogram
  if (ind.volume) {
    activeIndicatorNames.push('Volume Histogram');
    const start20 = Math.max(0, idx - 19);
    const slice = candles.slice(start20, idx + 1);
    const sum = slice.reduce((acc, c) => acc + (Number.isFinite(c.volume) ? c.volume : 0), 0);
    const sma20 = slice.length > 0 ? sum / slice.length : null;
    activeIndicators.volume = {
      value: roundNum(bar.volume, 2),
      sma20: sma20 !== null ? roundNum(sma20, 2) : null,
      ratio: sma20 !== null && sma20 > 0 ? Number((bar.volume / sma20).toFixed(2)) : null,
    };
  } else {
    disabledIndicatorNames.push('Volume Histogram');
  }

  const drawings = savedDrawings
    .filter((d) => d.symbol.toUpperCase() === pane.symbol.toUpperCase())
    .map((d) => ({
      name: d.name,
      prices: d.points
        .map((p) => p.value)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        .map((v) => roundNum(v)),
    }))
    .filter((d) => d.prices.length > 0);

  return {
    symbol: pane.symbol,
    assetType: pane.assetType,
    timeframe: pane.timeframe,
    tickIndex: idx,
    totalBars: candles.length,
    tickTimestamp: bar.timestamp,
    tickIso: new Date(bar.timestamp).toISOString(),
    isLatest: idx === candles.length - 1,
    ohlcv: {
      open: roundNum(bar.open),
      high: roundNum(bar.high),
      low: roundNum(bar.low),
      close: roundNum(bar.close),
      volume: roundNum(bar.volume, 2),
    },
    prevClose: prevBar ? roundNum(prevBar.close) : null,
    barChangePct: prevBar ? pctDiff(close, prevBar.close) : null,
    activeIndicatorNames,
    disabledIndicatorNames,
    activeIndicators,
    drawings,
  };
}
