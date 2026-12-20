import type { IndicatorFigure, IndicatorTemplate, KLineData, OverlayTemplate } from 'klinecharts';
import { formatPrice } from '@/lib/format';
import type { AssetType } from '@/types/market';

const EMA_COLORS = ['#34A87C', '#D9A441', '#5AA9E6', '#E07A5F', '#B388EB', '#F2CC8F'];

function calcEmaSeries(dataList: KLineData[], period: number): Array<number | undefined> {
  const p = Math.max(1, Math.floor(period));
  const len = dataList.length;
  const out = new Array<number | undefined>(len);
  if (len < p) return out;

  let sum = 0;
  for (let i = 0; i < p; i++) {
    sum += dataList[i].close;
  }
  let ema = sum / p;
  out[p - 1] = ema;

  const mult = 2 / (p + 1);
  for (let i = p; i < len; i++) {
    ema = (dataList[i].close - ema) * mult + ema;
    out[i] = ema;
  }
  return out;
}

function buildEmaFigures(calcParams: unknown[]): Array<IndicatorFigure<Record<string, number | undefined>>> {
  return calcParams.map((raw, idx) => {
    const period = Math.max(1, Math.floor(Number(raw) || 20));
    const color = EMA_COLORS[idx % EMA_COLORS.length];
    return {
      key: `ema_${period}`,
      title: `EMA${period}: `,
      type: 'line',
      styles: () => ({
        color,
        size: 1.5,
      }),
    };
  });
}

export function createEmaLineTemplate(): IndicatorTemplate<Record<string, number | undefined>> {
  return {
    name: 'EMA_LINE',
    shortName: 'EMA',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [20, 50],
    figures: buildEmaFigures([20, 50]),
    regenerateFigures: (calcParams) => buildEmaFigures(calcParams),
    calc: (dataList, indicator) => {
      const periods = indicator.calcParams.map((p) => Math.max(1, Math.floor(Number(p) || 20)));
      const seriesMap: Record<string, Array<number | undefined>> = {};
      for (const p of periods) {
        seriesMap[`ema_${p}`] = calcEmaSeries(dataList, p);
      }
      return dataList.map((_, i) => {
        const row: Record<string, number | undefined> = {};
        for (const key of Object.keys(seriesMap)) {
          row[key] = seriesMap[key][i];
        }
        return row;
      });
    },
  };
}

export interface VwapResult {
  vwap?: number;
}

export function createVwapTemplate(): IndicatorTemplate<VwapResult> {
  return {
    name: 'CUSTOM_VWAP',
    shortName: 'VWAP',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [],
    figures: [
      {
        key: 'vwap',
        title: 'VWAP: ',
        type: 'line',
        styles: () => ({
          color: '#D9A441',
          size: 1.5,
        }),
      },
    ],
    calc: (dataList) => {
      const len = dataList.length;
      const result: VwapResult[] = new Array(len);
      if (len === 0) return result;

      let isIntraday = false;
      if (len >= 3) {
        const gap = dataList[len - 1].timestamp - dataList[len - 2].timestamp;
        isIntraday = gap > 0 && gap < 12 * 3600 * 1000;
      }

      let cumPV = 0;
      let cumVol = 0;
      let prevDayKey = '';

      for (let i = 0; i < len; i++) {
        const bar = dataList[i];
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
        const vol = Number.isFinite(bar.volume) ? (bar.volume ?? 0) : 0;
        cumPV += typical * vol;
        cumVol += vol;
        result[i] = { vwap: cumVol > 0 ? cumPV / cumVol : typical };
      }

      return result;
    },
  };
}

export function createVolumeOverlayTemplate(): IndicatorTemplate<Record<string, never>> {
  return {
    name: 'VOL_OVERLAY',
    shortName: 'Vol',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [],
    shouldOhlc: false,
    figures: [],
    calc: (dataList) => dataList.map(() => ({})),
    draw: ({ ctx, kLineDataList, visibleRange, bounding, barSpace, xAxis }) => {
      try {
        if (kLineDataList.length === 0) return true;
        const from = Math.max(0, visibleRange.from);
        const to = Math.min(kLineDataList.length - 1, visibleRange.to - 1);
        if (to < from) return true;

        let maxVol = 0;
        for (let i = from; i <= to; i++) {
          const v = kLineDataList[i]?.volume ?? 0;
          if (v > maxVol) maxVol = v;
        }
        if (maxVol <= 0) return true;

        const maxBarHeight = bounding.height * 0.16;
        const barWidth = Math.max(1, barSpace.bar * 0.8);

        ctx.save();
        try {
          for (let i = from; i <= to; i++) {
            const bar = kLineDataList[i];
            if (!bar) continue;
            const vol = bar.volume ?? 0;
            if (vol <= 0) continue;
            const h = (vol / maxVol) * maxBarHeight;
            const x = xAxis.convertToPixel(i) - barWidth / 2;
            const y = bounding.height - h;
            const isUp = bar.close >= bar.open;
            ctx.fillStyle = isUp ? 'rgba(34, 176, 125, 0.25)' : 'rgba(229, 83, 83, 0.25)';
            ctx.fillRect(x, y, barWidth, h);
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

function getOverlayLineColor(overlayStyles: unknown, defaultColor = '#34A87C'): string {
  const s = overlayStyles as { line?: { color?: string } } | null | undefined;
  return s?.line?.color ?? defaultColor;
}

function formatOverlayPrice(value: number | undefined, precision: number, extendData: unknown): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  if (extendData && typeof extendData === 'object' && 'assetType' in extendData) {
    const assetType = (extendData as { assetType?: AssetType }).assetType;
    if (assetType === 'CRYPTO_IDR' || assetType === 'CRYPTO_USDT' || assetType === 'IDX_STOCK') {
      return formatPrice(value, assetType);
    }
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: Math.max(0, precision),
    maximumFractionDigits: Math.max(0, precision),
  }).format(value);
}

function buildYAxisPriceFigure(
  y: number,
  priceText: string,
  color: string,
  boundingWidth: number,
) {
  return {
    type: 'text',
    ignoreEvent: true,
    attrs: {
      x: 2,
      y,
      text: priceText,
      align: 'left' as const,
      baseline: 'middle' as const,
      width: Math.max(boundingWidth - 4, 48),
    },
    styles: {
      style: 'fill' as const,
      color: '#F6F0E3',
      backgroundColor: color,
      borderColor: color,
      borderSize: 0,
      borderRadius: 2,
      paddingLeft: 5,
      paddingRight: 5,
      paddingTop: 2,
      paddingBottom: 2,
      size: 11,
      weight: 'normal',
      family: '"JetBrains Mono", ui-monospace, monospace',
    },
  };
}

export function createHorizontalStraightLineOverlay(): OverlayTemplate {
  return {
    name: 'horizontalStraightLine',
    totalStep: 2,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding }) => {
      if (coordinates.length === 0) return [];
      return [
        {
          type: 'line',
          attrs: {
            coordinates: [
              { x: 0, y: coordinates[0].y },
              { x: bounding.width, y: coordinates[0].y },
            ],
          },
        },
      ];
    },
    createYAxisFigures: ({ coordinates, overlay, precision, bounding }) => {
      if (coordinates.length === 0) return [];
      const val = overlay.points[0]?.value;
      const text = formatOverlayPrice(val, precision.price, overlay.extendData);
      if (!text) return [];
      const color = getOverlayLineColor(overlay.styles);
      return [buildYAxisPriceFigure(coordinates[0].y, text, color, bounding.width)];
    },
  };
}

export function createHorizontalRayLineOverlay(): OverlayTemplate {
  return {
    name: 'horizontalRayLine',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: false,
    createPointFigures: ({ coordinates, bounding }) => {
      if (coordinates.length === 0) return [];
      const endPoint = { x: bounding.width, y: coordinates[0].y };
      if (coordinates[1] && coordinates[1].x < coordinates[0].x) {
        endPoint.x = 0;
      }
      return [
        {
          type: 'line',
          attrs: { coordinates: [coordinates[0], endPoint] },
        },
      ];
    },
    createYAxisFigures: ({ coordinates, overlay, precision, bounding }) => {
      if (coordinates.length === 0) return [];
      const val = overlay.points[0]?.value;
      const text = formatOverlayPrice(val, precision.price, overlay.extendData);
      if (!text) return [];
      const color = getOverlayLineColor(overlay.styles);
      return [buildYAxisPriceFigure(coordinates[0].y, text, color, bounding.width)];
    },
    performEventPressedMove: ({ points, performPoint }) => {
      if (points[0]) points[0].value = performPoint.value;
      if (points[1]) points[1].value = performPoint.value;
    },
    performEventMoveForDrawing: ({ currentStep, points, performPoint }) => {
      if (currentStep === 2 && points[0]) {
        points[0].value = performPoint.value;
      }
    },
  };
}

const MANUAL_FIB_RATIOS = [
  { ratio: -0.272, label: '-0.272', color: '#B388EB' },
  { ratio: 0, label: '0', color: '#93A89E' },
  { ratio: 0.236, label: '0.236', color: '#E55353' },
  { ratio: 0.382, label: '0.382', color: '#D9A441' },
  { ratio: 0.5, label: '0.5', color: '#22B07D' },
  { ratio: 0.618, label: '0.618', color: '#5AA9E6' },
  { ratio: 0.786, label: '0.786', color: '#38B2AC' },
  { ratio: 1, label: '1', color: '#93A89E' },
];

export function createFibonacciLineOverlay(): OverlayTemplate {
  return {
    name: 'fibonacciLine',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, overlay, precision }) => {
      if (coordinates.length === 0) return [];
      const points = overlay.points;
      const p0Val = points[0]?.value;
      const p1Val = points[1]?.value;

      if (coordinates.length < 2 || typeof p0Val !== 'number' || typeof p1Val !== 'number') {
        return [];
      }

      const startX = Math.min(coordinates[0].x, coordinates[1].x);
      const endX = bounding.width;
      const yDiff = coordinates[1].y - coordinates[0].y;
      const vDiff = p1Val - p0Val;

      const figures = [];
      figures.push({
        type: 'line',
        attrs: { coordinates: [coordinates[0], coordinates[1]] },
        styles: { style: 'dashed', size: 1, dashedValue: [3, 3], color: 'rgba(147, 168, 158, 0.55)' },
      });

      for (const def of MANUAL_FIB_RATIOS) {
        const y = coordinates[0].y + yDiff * def.ratio;
        const price = p0Val + vDiff * def.ratio;
        const priceText = formatOverlayPrice(price, precision.price, overlay.extendData);

        figures.push({
          type: 'line',
          attrs: {
            coordinates: [
              { x: startX, y },
              { x: endX, y },
            ],
          },
          styles: {
            style: 'dashed',
            size: def.ratio === 0.618 ? 1.5 : 1,
            dashedValue: [5, 4],
            color: def.color,
          },
        });

        figures.push({
          type: 'text',
          ignoreEvent: true,
          attrs: {
            x: startX + 4,
            y: y - 3,
            text: `${def.label} (${priceText})`,
            baseline: 'bottom',
            align: 'left',
          },
          styles: {
            color: def.color,
            size: 11,
            family: '"JetBrains Mono", ui-monospace, monospace',
            backgroundColor: 'transparent',
          },
        });
      }

      return figures;
    },
  };
}

const TREND_FIB_RATIOS = [
  { ratio: 0, label: '0', color: '#93A89E' },
  { ratio: 0.236, label: '0.236', color: '#E55353' },
  { ratio: 0.382, label: '0.382', color: '#D9A441' },
  { ratio: 0.5, label: '0.5', color: '#22B07D' },
  { ratio: 0.618, label: '0.618', color: '#5AA9E6' },
  { ratio: 0.786, label: '0.786', color: '#38B2AC' },
  { ratio: 1, label: '1', color: '#F6F0E3' },
  { ratio: 1.272, label: '1.272', color: '#B388EB' },
  { ratio: 1.414, label: '1.414', color: '#E07A5F' },
  { ratio: 1.618, label: '1.618', color: '#D9A441' },
  { ratio: 2.618, label: '2.618', color: '#34A87C' },
];

/**
 * 3-Point Trend-Based Fibonacci Retracement / Extension:
 * A = swing start, B = swing end, C = retracement origin.
 * Level_r = C + (B - A) * r
 */
export function createTrendBasedFibOverlay(): OverlayTemplate {
  return {
    name: 'trendBasedFib',
    totalStep: 4,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, overlay, precision }) => {
      if (coordinates.length < 2) return [];

      const figures = [];
      // Anchor leg A -> B
      figures.push({
        type: 'line',
        attrs: { coordinates: [coordinates[0], coordinates[1]] },
        styles: { style: 'dashed', size: 1.2, dashedValue: [4, 3], color: '#93A89E' },
      });

      if (coordinates.length < 3) return figures;

      // Anchor leg B -> C
      figures.push({
        type: 'line',
        attrs: { coordinates: [coordinates[1], coordinates[2]] },
        styles: { style: 'dashed', size: 1.2, dashedValue: [4, 3], color: '#93A89E' },
      });

      const p0 = overlay.points[0]?.value;
      const p1 = overlay.points[1]?.value;
      const p2 = overlay.points[2]?.value;
      if (typeof p0 !== 'number' || typeof p1 !== 'number' || typeof p2 !== 'number') {
        return figures;
      }

      const startX = coordinates[2].x;
      const endX = bounding.width;
      const ySwing = coordinates[1].y - coordinates[0].y;
      const vSwing = p1 - p0;

      // Subtle translucent highlight band between 0.618 and 1.0
      const y618 = coordinates[2].y + ySwing * 0.618;
      const y100 = coordinates[2].y + ySwing * 1.0;
      figures.push({
        type: 'rect',
        ignoreEvent: true,
        attrs: {
          x: Math.min(startX, endX),
          y: Math.min(y618, y100),
          width: Math.max(0, endX - startX),
          height: Math.abs(y100 - y618),
        },
        styles: {
          style: 'fill',
          color: 'rgba(52, 168, 124, 0.08)',
        },
      });

      for (const def of TREND_FIB_RATIOS) {
        const y = coordinates[2].y + ySwing * def.ratio;
        const price = p2 + vSwing * def.ratio;
        const priceText = formatOverlayPrice(price, precision.price, overlay.extendData);
        const lineColor = def.ratio === 1 ? '#D9A441' : def.color;

        figures.push({
          type: 'line',
          attrs: {
            coordinates: [
              { x: startX, y },
              { x: endX, y },
            ],
          },
          styles: {
            style: def.ratio === 1 || def.ratio === 1.618 ? 'solid' : 'dashed',
            size: def.ratio === 0.618 || def.ratio === 1 || def.ratio === 1.618 ? 1.4 : 1,
            dashedValue: [5, 4],
            color: lineColor,
          },
        });

        figures.push({
          type: 'text',
          ignoreEvent: true,
          attrs: {
            x: startX + 4,
            y: y - 3,
            text: `${def.label} (${priceText})`,
            baseline: 'bottom',
            align: 'left',
          },
          styles: {
            color: lineColor,
            size: 11,
            family: '"JetBrains Mono", ui-monospace, monospace',
            backgroundColor: 'transparent',
          },
        });
      }

      return figures;
    },
  };
}

export function createPriceRangeOverlay(): OverlayTemplate {
  return {
    name: 'priceRange',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, overlay, precision }) => {
      if (coordinates.length < 2) return [];
      const p0 = overlay.points[0];
      const p1 = overlay.points[1];
      if (typeof p0?.value !== 'number' || typeof p1?.value !== 'number') return [];

      const c0 = coordinates[0];
      const c1 = coordinates[1];
      const left = Math.min(c0.x, c1.x);
      const top = Math.min(c0.y, c1.y);
      const width = Math.abs(c1.x - c0.x);
      const height = Math.abs(c1.y - c0.y);

      const diff = p1.value - p0.value;
      const pct = p0.value !== 0 ? (diff / p0.value) * 100 : 0;
      const isUp = diff >= 0;
      const mainColor = isUp ? '#22B07D' : '#E55353';
      const fillColor = isUp ? 'rgba(34, 176, 125, 0.14)' : 'rgba(229, 83, 83, 0.14)';

      const barsDiff =
        typeof p0.dataIndex === 'number' && typeof p1.dataIndex === 'number'
          ? Math.abs(p1.dataIndex - p0.dataIndex)
          : 0;
      const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
      const diffText = `${sign}${formatOverlayPrice(Math.abs(diff), precision.price, overlay.extendData)}`;
      const pctText = `${sign}${Math.abs(pct).toFixed(2)}%`;
      const label = `${diffText} (${pctText}) · ${barsDiff} bar${barsDiff === 1 ? '' : 's'}`;

      const midX = left + width / 2;
      const midY = top + height / 2;

      return [
        {
          type: 'rect',
          attrs: { x: left, y: top, width, height },
          styles: {
            style: 'stroke_fill',
            color: fillColor,
            borderColor: mainColor,
            borderSize: 1,
            borderStyle: 'dashed',
            borderDashedValue: [4, 3],
          },
        },
        {
          type: 'line',
          ignoreEvent: true,
          attrs: {
            coordinates: [
              { x: midX, y: top },
              { x: midX, y: top + height },
            ],
          },
          styles: { color: mainColor, size: 1, style: 'solid' },
        },
        {
          type: 'line',
          ignoreEvent: true,
          attrs: {
            coordinates: [
              { x: left, y: midY },
              { x: left + width, y: midY },
            ],
          },
          styles: { color: mainColor, size: 1, style: 'solid' },
        },
        {
          type: 'text',
          ignoreEvent: true,
          attrs: {
            x: midX,
            y: isUp ? top - 8 : top + height + 8,
            text: label,
            align: 'center',
            baseline: isUp ? 'bottom' : 'top',
          },
          styles: {
            style: 'fill',
            color: '#F6F0E3',
            backgroundColor: mainColor,
            borderColor: mainColor,
            borderRadius: 3,
            paddingLeft: 8,
            paddingRight: 8,
            paddingTop: 4,
            paddingBottom: 4,
            size: 11,
            weight: 'bold',
            family: '"JetBrains Mono", ui-monospace, monospace',
          },
        },
      ];
    },
  };
}
