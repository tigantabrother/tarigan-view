import type { IndicatorTemplate, KLineData, LineType } from 'klinecharts';

export interface StochRsiResult {
  k?: number;
  d?: number;
}

const K_COLOR = '#5AA9E6';
const D_COLOR = '#D9A441';

function calcSma(values: Array<number | undefined>, period: number): Array<number | undefined> {
  const len = values.length;
  const out = new Array<number | undefined>(len);
  const p = Math.max(1, Math.floor(period));

  for (let i = 0; i < len; i++) {
    if (i < p - 1) continue;
    let sum = 0;
    let valid = true;
    for (let j = i - p + 1; j <= i; j++) {
      const v = values[j];
      if (v === undefined || !Number.isFinite(v)) {
        valid = false;
        break;
      }
      sum += v;
    }
    if (valid) {
      out[i] = sum / p;
    }
  }
  return out;
}

/**
 * Stochastic RSI — exact TradingView formula (3, 3, 14, 14, close):
 * 1. RSI(lengthRSI) using Wilder's Smoothing (RMA), seeded with SMA over first lengthRSI bars.
 * 2. StochRSI = (RSI - min(RSI, lengthStoch)) / (max(RSI, lengthStoch) - min(RSI, lengthStoch)) * 100
 *    (returns 0 when denominator is 0).
 * 3. %K = SMA(StochRSI, smoothK)
 * 4. %D = SMA(%K, smoothD)
 */
export function calcStochRsi(
  dataList: KLineData[],
  smoothK = 3,
  smoothD = 3,
  lengthRSI = 14,
  lengthStoch = 14,
): StochRsiResult[] {
  const sK = Math.max(1, Math.floor(smoothK));
  const sD = Math.max(1, Math.floor(smoothD));
  const lenRsi = Math.max(1, Math.floor(lengthRSI));
  const lenStoch = Math.max(1, Math.floor(lengthStoch));
  const len = dataList.length;

  const rsi = new Array<number | undefined>(len);
  if (len > lenRsi) {
    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= lenRsi; i++) {
      const diff = dataList[i].close - dataList[i - 1].close;
      if (diff >= 0) gainSum += diff;
      else lossSum += -diff;
    }

    let avgGain = gainSum / lenRsi;
    let avgLoss = lossSum / lenRsi;

    const toRsi = (ag: number, al: number): number => {
      if (al === 0) return ag === 0 ? 50 : 100;
      const rs = ag / al;
      return 100 - 100 / (1 + rs);
    };

    rsi[lenRsi] = toRsi(avgGain, avgLoss);

    for (let i = lenRsi + 1; i < len; i++) {
      const diff = dataList[i].close - dataList[i - 1].close;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (lenRsi - 1) + gain) / lenRsi;
      avgLoss = (avgLoss * (lenRsi - 1) + loss) / lenRsi;
      rsi[i] = toRsi(avgGain, avgLoss);
    }
  }

  // Raw Stochastic of RSI
  const rawStoch = new Array<number | undefined>(len);
  for (let i = 0; i < len; i++) {
    if (i < lenStoch - 1) continue;
    let lowest = Infinity;
    let highest = -Infinity;
    let valid = true;
    for (let j = i - lenStoch + 1; j <= i; j++) {
      const v = rsi[j];
      if (v === undefined || !Number.isFinite(v)) {
        valid = false;
        break;
      }
      if (v < lowest) lowest = v;
      if (v > highest) highest = v;
    }
    if (!valid) continue;
    const cur = rsi[i]!;
    const denom = highest - lowest;
    rawStoch[i] = denom === 0 ? 0 : ((cur - lowest) / denom) * 100;
  }

  const kSeries = calcSma(rawStoch, sK);
  const dSeries = calcSma(kSeries, sD);

  const results: StochRsiResult[] = new Array(len);
  for (let i = 0; i < len; i++) {
    results[i] = {
      k: kSeries[i],
      d: dSeries[i],
    };
  }
  return results;
}

export function createStochRsiTemplate(): IndicatorTemplate<StochRsiResult> {
  return {
    name: 'CUSTOM_STOCH_RSI',
    shortName: 'Stoch RSI',
    calcParams: [3, 3, 14, 14],
    precision: 2,
    minValue: 0,
    maxValue: 100,
    shouldOhlc: false,
    figures: [
      {
        key: 'k',
        title: '%K: ',
        type: 'line',
        styles: () => ({
          color: K_COLOR,
          size: 1.5,
        }),
      },
      {
        key: 'd',
        title: '%D: ',
        type: 'line',
        styles: () => ({
          color: D_COLOR,
          size: 1.5,
        }),
      },
    ],
    styles: {
      lines: [
        { color: K_COLOR, size: 1.5, smooth: false, style: 'solid' as LineType, dashedValue: [2, 2] },
        { color: D_COLOR, size: 1.5, smooth: false, style: 'solid' as LineType, dashedValue: [2, 2] },
      ],
      lastValueMark: {
        show: true,
        text: {
          show: true,
          color: '#FFFFFF',
          size: 11,
          family: 'var(--font-jetbrains-mono), monospace',
          weight: 'normal',
          paddingLeft: 4,
          paddingRight: 4,
          paddingTop: 2,
          paddingBottom: 2,
          borderRadius: 2,
          borderSize: 0,
          borderColor: 'transparent',
          borderStyle: 'solid' as LineType,
          borderDashedValue: [2, 2],
          style: 'fill' as never,
        },
      },
    },
    calc: (dataList, indicator) => {
      const smoothK = Number(indicator.calcParams[0] ?? 3);
      const smoothD = Number(indicator.calcParams[1] ?? 3);
      const lengthRSI = Number(indicator.calcParams[2] ?? 14);
      const lengthStoch = Number(indicator.calcParams[3] ?? 14);
      return calcStochRsi(dataList, smoothK, smoothD, lengthRSI, lengthStoch);
    },
    draw: ({ ctx, bounding, yAxis }) => {
      const y80 = Math.round(yAxis.convertToPixel(80)) + 0.5;
      const y50 = Math.round(yAxis.convertToPixel(50)) + 0.5;
      const y20 = Math.round(yAxis.convertToPixel(20)) + 0.5;

      ctx.save();
      // Shaded band between 20 and 80
      const topY = Math.min(y80, y20);
      const bandHeight = Math.abs(y20 - y80);
      ctx.fillStyle = 'rgba(52, 168, 124, 0.09)';
      ctx.fillRect(0, topY, bounding.width, bandHeight);

      // Dashed lines at 20 and 80
      ctx.strokeStyle = 'rgba(147, 168, 158, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      for (const y of [y80, y20]) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(bounding.width, y);
        ctx.stroke();
      }

      // Faint midline at 50
      ctx.strokeStyle = 'rgba(147, 168, 158, 0.22)';
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y50);
      ctx.lineTo(bounding.width, y50);
      ctx.stroke();

      ctx.restore();
      return false; // Continue rendering %K and %D lines
    },
  };
}
