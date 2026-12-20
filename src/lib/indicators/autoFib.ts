import type { IndicatorTemplate, KLineData } from 'klinecharts';
import { formatPrice } from '@/lib/format';
import type { AssetType } from '@/types/market';

export interface FibLevel {
  ratio: number;
  label: string;
  price: number;
  color: string;
}

export interface AutoFibComputation {
  high: number;
  low: number;
  highIndex: number;
  lowIndex: number;
  levels: FibLevel[];
}

export const FIB_LEVEL_DEFS: Array<{ ratio: number; label: string; color: string }> = [
  { ratio: -0.272, label: '-0.272', color: '#B388EB' },
  { ratio: 0, label: '0', color: '#93A89E' },
  { ratio: 0.236, label: '0.236', color: '#E55353' },
  { ratio: 0.382, label: '0.382', color: '#D9A441' },
  { ratio: 0.5, label: '0.5', color: '#22B07D' },
  { ratio: 0.618, label: '0.618', color: '#5AA9E6' },
  { ratio: 0.786, label: '0.786', color: '#38B2AC' },
  { ratio: 1.0, label: '1', color: '#93A89E' },
];

/**
 * Exact spec formula:
 * Level_r = P_high - (P_high - P_low) * r
 */
export function computeAutoFibLevels(
  candles: KLineData[],
  startIdx: number,
  endIdx: number,
): AutoFibComputation | null {
  if (!candles || candles.length === 0) return null;
  const from = Math.max(0, Math.min(startIdx, candles.length - 1));
  const to = Math.max(from, Math.min(endIdx, candles.length - 1));

  let high = -Infinity;
  let low = Infinity;
  let highIndex = from;
  let lowIndex = from;

  for (let i = from; i <= to; i++) {
    const bar = candles[i];
    if (!bar) continue;
    if (bar.high > high) {
      high = bar.high;
      highIndex = i;
    }
    if (bar.low < low) {
      low = bar.low;
      lowIndex = i;
    }
  }

  if (!Number.isFinite(high) || !Number.isFinite(low) || high <= low) {
    return null;
  }

  const diff = high - low;
  const levels: FibLevel[] = FIB_LEVEL_DEFS.map((def) => ({
    ratio: def.ratio,
    label: def.label,
    price: high - diff * def.ratio,
    color: def.color,
  }));

  return { high, low, highIndex, lowIndex, levels };
}

function getAssetTypeFromExtend(extendData: unknown): AssetType {
  if (extendData && typeof extendData === 'object' && 'assetType' in extendData) {
    const t = (extendData as { assetType?: string }).assetType;
    if (t === 'CRYPTO_IDR' || t === 'CRYPTO_USDT' || t === 'IDX_STOCK') return t;
  }
  return 'CRYPTO_USDT';
}

function isDarkFromExtend(extendData: unknown): boolean {
  if (extendData && typeof extendData === 'object' && 'theme' in extendData) {
    return (extendData as { theme?: string }).theme === 'dark';
  }
  return false;
}

export function createAutoFibTemplate(): IndicatorTemplate<Record<string, never>> {
  return {
    name: 'AUTO_FIB',
    shortName: 'AutoFib',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [100, 0], // [lookback, useVisibleRange (1 | 0)]
    shouldOhlc: false,
    figures: [],
    calc: (dataList) => dataList.map(() => ({})),
    draw: ({ ctx, kLineDataList, indicator, visibleRange, bounding, xAxis, yAxis }) => {
      try {
        if (kLineDataList.length < 2) return true;

        const lookback = Math.max(10, Math.floor(Number(indicator.calcParams[0] ?? 100)));
        const useVisibleRange = Number(indicator.calcParams[1] ?? 0) === 1;

        const startIdx = useVisibleRange
          ? Math.max(0, visibleRange.from)
          : Math.max(0, kLineDataList.length - lookback);
        const endIdx = useVisibleRange
          ? Math.min(kLineDataList.length - 1, visibleRange.to - 1)
          : kLineDataList.length - 1;

        const fib = computeAutoFibLevels(kLineDataList, startIdx, endIdx);
        if (!fib) return true;

        const assetType = getAssetTypeFromExtend(indicator.extendData);
        const isDark = isDarkFromExtend(indicator.extendData);
        const isNarrow = bounding.width < 460;
        const anchorIdx = Math.min(fib.highIndex, fib.lowIndex);
        const startX = Math.max(0, Math.min(bounding.width - 60, xAxis.convertToPixel(anchorIdx)));
        const endX = bounding.width;

        ctx.save();
        try {
          ctx.font = isNarrow
            ? '9.5px "JetBrains Mono", ui-monospace, monospace'
            : '11px "JetBrains Mono", ui-monospace, monospace';
          ctx.textBaseline = 'middle';

          // Subtle diagonal anchor line connecting swing high and swing low
          const highX = xAxis.convertToPixel(fib.highIndex);
          const highY = yAxis.convertToPixel(fib.high);
          const lowX = xAxis.convertToPixel(fib.lowIndex);
          const lowY = yAxis.convertToPixel(fib.low);
          ctx.strokeStyle = isDark ? 'rgba(246, 240, 227, 0.24)' : 'rgba(16, 46, 36, 0.22)';
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(highX, highY);
          ctx.lineTo(lowX, lowY);
          ctx.stroke();

          // Golden pocket fill between 0.5 and 0.618
          const level05 = fib.levels.find((l) => l.ratio === 0.5);
          const level618 = fib.levels.find((l) => l.ratio === 0.618);
          if (level05 && level618) {
            const y05 = yAxis.convertToPixel(level05.price);
            const y618 = yAxis.convertToPixel(level618.price);
            ctx.fillStyle = 'rgba(52, 168, 124, 0.08)';
            ctx.fillRect(startX, Math.min(y05, y618), endX - startX, Math.abs(y618 - y05));
          }

          // Draw each horizontal dashed Fib line and right-aligned pill label
          ctx.setLineDash([5, 4]);
          for (const level of fib.levels) {
            const y = Math.round(yAxis.convertToPixel(level.price)) + 0.5;
            if (y < -20 || y > bounding.height + 20) continue;

            ctx.strokeStyle = level.color;
            ctx.globalAlpha = level.ratio === 0.618 || level.ratio === 0.5 ? 0.92 : 0.72;
            ctx.lineWidth = level.ratio === 0.618 ? 1.25 : 1;
            ctx.beginPath();
            ctx.moveTo(startX, y);
            ctx.lineTo(endX, y);
            ctx.stroke();

            ctx.globalAlpha = 1;
            const labelText = isNarrow
              ? `${level.label} ${formatPrice(level.price, assetType)}`
              : `${level.label} (${formatPrice(level.price, assetType)})`;
            const metrics = ctx.measureText(labelText);
            const pillW = metrics.width + (isNarrow ? 8 : 10);
            const pillH = isNarrow ? 13 : 16;
            const pillX = endX - pillW - (isNarrow ? 4 : 6);
            const pillY = y - pillH / 2;

            ctx.fillStyle = isDark ? 'rgba(24, 40, 32, 0.88)' : 'rgba(252, 249, 242, 0.92)';
            ctx.fillRect(pillX, pillY, pillW, pillH);
            ctx.strokeStyle = level.color;
            ctx.setLineDash([]);
            ctx.lineWidth = 0.75;
            ctx.strokeRect(pillX, pillY, pillW, pillH);

            ctx.fillStyle = level.color;
            ctx.textAlign = 'left';
            ctx.fillText(labelText, pillX + (isNarrow ? 4 : 5), y + 0.5);
            ctx.setLineDash([5, 4]);
          }
        } finally {
          ctx.restore();
        }
      } catch {
        // Prevent any indicator draw error from stalling klinecharts rAF loop
      }
      return true;
    },
  };
}

export function createHighLowMarkerTemplate(): IndicatorTemplate<Record<string, never>> {
  return {
    name: 'HL_MARKER',
    shortName: 'H/L',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [],
    shouldOhlc: false,
    figures: [],
    calc: (dataList) => dataList.map(() => ({})),
    draw: ({ ctx, kLineDataList, indicator, visibleRange, bounding, xAxis, yAxis }) => {
      try {
        if (kLineDataList.length === 0) return true;
        const from = Math.max(0, visibleRange.from);
        const to = Math.min(kLineDataList.length - 1, visibleRange.to - 1);
        if (to < from) return true;

        let high = -Infinity;
        let low = Infinity;
        let highIdx = from;
        let lowIdx = from;

        for (let i = from; i <= to; i++) {
          const bar = kLineDataList[i];
          if (!bar) continue;
          if (bar.high > high) {
            high = bar.high;
            highIdx = i;
          }
          if (bar.low < low) {
            low = bar.low;
            lowIdx = i;
          }
        }

        if (!Number.isFinite(high) || !Number.isFinite(low)) return true;

        const assetType = getAssetTypeFromExtend(indicator.extendData);
        const isDark = isDarkFromExtend(indicator.extendData);
        const isNarrow = bounding.width < 460;
        const fg = isDark ? '#F6F0E3' : '#102E24';
        const bg = isDark ? 'rgba(24, 40, 32, 0.9)' : 'rgba(252, 249, 242, 0.94)';

        ctx.save();
        try {
          ctx.font = isNarrow
            ? '600 9.5px "Plus Jakarta Sans", sans-serif'
            : '600 11px "Plus Jakarta Sans", sans-serif';
          ctx.textBaseline = 'middle';

          const drawMarker = (idx: number, price: number, text: string, isHigh: boolean) => {
            const x = xAxis.convertToPixel(idx);
            const y = yAxis.convertToPixel(price);
            if (x < -10 || x > bounding.width + 10) return;

            const label = isNarrow ? text.replace('High ', 'H ').replace('Low ', 'L ') : text;
            const offset = isHigh ? -14 : 14;
            const labelY = Math.max(12, Math.min(bounding.height - 12, y + offset));
            const pillH = isNarrow ? 14 : 17;
            const textW = ctx.measureText(label).width + (isNarrow ? 8 : 10);
            const rectX = Math.max(4, Math.min(bounding.width - textW - 4, x - textW / 2));
            const rectY = labelY - pillH / 2;

            // Tick connector
            ctx.strokeStyle = isHigh ? '#22B07D' : '#E55353';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x, isHigh ? rectY + pillH : rectY);
            ctx.stroke();

            // Badge pill
            ctx.fillStyle = bg;
            ctx.fillRect(rectX, rectY, textW, pillH);
            ctx.strokeStyle = isHigh ? 'rgba(34, 176, 125, 0.65)' : 'rgba(229, 83, 83, 0.65)';
            ctx.lineWidth = 1;
            ctx.strokeRect(rectX, rectY, textW, pillH);

            ctx.fillStyle = fg;
            ctx.textAlign = 'center';
            ctx.fillText(label, rectX + textW / 2, labelY + 0.5);
          };

          drawMarker(highIdx, high, `High ${formatPrice(high, assetType)}`, true);
          drawMarker(lowIdx, low, `Low ${formatPrice(low, assetType)}`, false);
        } finally {
          ctx.restore();
        }
      } catch {
        // Prevent any indicator draw error from stalling klinecharts rAF loop
      }
      return true;
    },
  };
}
