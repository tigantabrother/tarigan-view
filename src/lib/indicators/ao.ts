import type { IndicatorTemplate, KLineData, PolygonType } from 'klinecharts';

export interface AoResult {
  ao?: number;
}

const UP_COLOR = '#22B07D';
const DOWN_COLOR = '#E55353';

/**
 * Awesome Oscillator (AO) — exact TradingView formula:
 * MP_i = (High_i + Low_i) / 2
 * AO_i = SMA_fast(MP)_i - SMA_slow(MP)_i
 */
export function calcAO(
  dataList: KLineData[],
  fast = 5,
  slow = 34,
): AoResult[] {
  const fastPeriod = Math.max(1, Math.floor(fast));
  const slowPeriod = Math.max(fastPeriod + 1, Math.floor(slow));
  const len = dataList.length;
  const results: AoResult[] = new Array(len);

  const mp = new Array<number>(len);
  for (let i = 0; i < len; i++) {
    mp[i] = (dataList[i].high + dataList[i].low) / 2;
  }

  let fastSum = 0;
  let slowSum = 0;

  for (let i = 0; i < len; i++) {
    fastSum += mp[i];
    slowSum += mp[i];
    if (i >= fastPeriod) fastSum -= mp[i - fastPeriod];
    if (i >= slowPeriod) slowSum -= mp[i - slowPeriod];

    if (i >= slowPeriod - 1) {
      const smaFast = fastSum / fastPeriod;
      const smaSlow = slowSum / slowPeriod;
      results[i] = { ao: smaFast - smaSlow };
    } else {
      results[i] = {};
    }
  }

  return results;
}

export function createAoTemplate(): IndicatorTemplate<AoResult> {
  return {
    name: 'CUSTOM_AO',
    shortName: 'AO',
    calcParams: [5, 34],
    precision: 4,
    shouldOhlc: false,
    shouldFormatBigNumber: true,
    figures: [
      {
        key: 'ao',
        title: 'AO: ',
        type: 'bar',
        baseValue: 0,
        styles: (data) => {
          const curVal = data.current.indicatorData?.ao;
          const prevVal = data.prev.indicatorData?.ao;
          const isRising =
            curVal !== undefined && prevVal !== undefined
              ? curVal >= prevVal
              : (curVal ?? 0) >= 0;
          const color = isRising ? UP_COLOR : DOWN_COLOR;
          return {
            style: 'fill' as PolygonType,
            color,
            borderColor: color,
          };
        },
      },
    ],
    calc: (dataList, indicator) => {
      const fast = Number(indicator.calcParams[0] ?? 5);
      const slow = Number(indicator.calcParams[1] ?? 34);
      return calcAO(dataList, fast, slow);
    },
    draw: ({ ctx, bounding, yAxis }) => {
      const zeroY = Math.round(yAxis.convertToPixel(0)) + 0.5;
      if (zeroY >= 0 && zeroY <= bounding.height) {
        ctx.save();
        ctx.strokeStyle = 'rgba(120, 123, 134, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, zeroY);
        ctx.lineTo(bounding.width, zeroY);
        ctx.stroke();
        ctx.restore();
      }
      return false; // Continue rendering bar figures
    },
  };
}
