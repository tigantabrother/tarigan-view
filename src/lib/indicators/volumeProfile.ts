import type { IndicatorTemplate, KLineData } from 'klinecharts';
import { formatPrice } from '@/lib/format';
import type { AssetType } from '@/types/market';

export interface VolumeProfileBin {
  priceLow: number;
  priceHigh: number;
  priceMid: number;
  upVol: number;
  downVol: number;
  totalVol: number;
  inValueArea: boolean;
}

export interface VolumeProfileResult {
  bins: VolumeProfileBin[];
  pocPrice: number;
  pocIndex: number;
  vahPrice: number;
  valPrice: number;
  maxBinVol: number;
  totalVol: number;
}

/**
 * Visible Range Volume Profile (VRVP) computation.
 * Distributes each candle's volume proportionally across price bins overlapping [low, high].
 */
export function computeVolumeProfile(
  candles: KLineData[],
  startIdx: number,
  endIdx: number,
  rowCount = 24,
  valueAreaPct = 70,
): VolumeProfileResult | null {
  if (!candles || candles.length === 0) return null;
  const rows = Math.max(12, Math.min(60, Math.floor(rowCount || 24)));
  const vaPct = Math.max(50, Math.min(90, Number(valueAreaPct || 70)));
  const from = Math.max(0, Math.min(startIdx, candles.length - 1));
  const to = Math.max(from, Math.min(endIdx, candles.length - 1));

  let minLow = Infinity;
  let maxHigh = -Infinity;
  for (let i = from; i <= to; i++) {
    const bar = candles[i];
    if (!bar) continue;
    if (bar.low < minLow) minLow = bar.low;
    if (bar.high > maxHigh) maxHigh = bar.high;
  }

  if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh) || maxHigh < minLow) {
    return null;
  }

  // Handle completely flat range cleanly
  const priceSpan = maxHigh - minLow;
  const step = priceSpan === 0 ? 1 : priceSpan / rows;

  const bins: VolumeProfileBin[] = Array.from({ length: rows }, (_, idx) => {
    const priceLow = priceSpan === 0 ? minLow : minLow + idx * step;
    const priceHigh = priceSpan === 0 ? maxHigh : minLow + (idx + 1) * step;
    return {
      priceLow,
      priceHigh,
      priceMid: (priceLow + priceHigh) / 2,
      upVol: 0,
      downVol: 0,
      totalVol: 0,
      inValueArea: false,
    };
  });

  let totalVol = 0;

  for (let i = from; i <= to; i++) {
    const bar = candles[i];
    if (!bar) continue;
    const vol = Number.isFinite(bar.volume) && (bar.volume ?? 0) > 0 ? (bar.volume ?? 0) : 0;
    if (vol <= 0) continue;

    const isUp = bar.close >= bar.open;
    const barRange = bar.high - bar.low;

    if (priceSpan === 0 || barRange <= 0) {
      const idx =
        priceSpan === 0
          ? 0
          : Math.max(0, Math.min(rows - 1, Math.floor((bar.close - minLow) / step)));
      if (isUp) bins[idx].upVol += vol;
      else bins[idx].downVol += vol;
      bins[idx].totalVol += vol;
      totalVol += vol;
      continue;
    }

    const firstBin = Math.max(0, Math.min(rows - 1, Math.floor((bar.low - minLow) / step)));
    const lastBin = Math.max(firstBin, Math.min(rows - 1, Math.floor((bar.high - minLow) / step)));

    for (let b = firstBin; b <= lastBin; b++) {
      const overlapLow = Math.max(bar.low, bins[b].priceLow);
      const overlapHigh = Math.min(bar.high, bins[b].priceHigh);
      const overlap = Math.max(0, overlapHigh - overlapLow);
      const portion = vol * (overlap / barRange);
      if (portion <= 0) continue;
      if (isUp) bins[b].upVol += portion;
      else bins[b].downVol += portion;
      bins[b].totalVol += portion;
      totalVol += portion;
    }
  }

  if (totalVol <= 0) {
    return null;
  }

  let pocIndex = 0;
  let maxBinVol = 0;
  for (let b = 0; b < rows; b++) {
    if (bins[b].totalVol > maxBinVol) {
      maxBinVol = bins[b].totalVol;
      pocIndex = b;
    }
  }

  // Expand Value Area outward from POC
  let lowIdx = pocIndex;
  let highIdx = pocIndex;
  bins[pocIndex].inValueArea = true;
  let accVol = bins[pocIndex].totalVol;
  const targetVol = totalVol * (vaPct / 100);

  while (accVol < targetVol && (lowIdx > 0 || highIdx < rows - 1)) {
    const upVol = highIdx < rows - 1 ? bins[highIdx + 1].totalVol : -1;
    const dnVol = lowIdx > 0 ? bins[lowIdx - 1].totalVol : -1;
    if (upVol >= dnVol && highIdx < rows - 1) {
      highIdx += 1;
      bins[highIdx].inValueArea = true;
      accVol += bins[highIdx].totalVol;
    } else if (lowIdx > 0) {
      lowIdx -= 1;
      bins[lowIdx].inValueArea = true;
      accVol += bins[lowIdx].totalVol;
    } else {
      break;
    }
  }

  return {
    bins,
    pocPrice: bins[pocIndex].priceMid,
    pocIndex,
    vahPrice: bins[highIdx].priceHigh,
    valPrice: bins[lowIdx].priceLow,
    maxBinVol,
    totalVol,
  };
}

function getAssetType(extendData: unknown): AssetType {
  if (extendData && typeof extendData === 'object' && 'assetType' in extendData) {
    const t = (extendData as { assetType?: string }).assetType;
    if (t === 'CRYPTO_IDR' || t === 'CRYPTO_USDT' || t === 'IDX_STOCK') return t;
  }
  return 'CRYPTO_USDT';
}

function isDarkMode(extendData: unknown): boolean {
  if (extendData && typeof extendData === 'object' && 'theme' in extendData) {
    return (extendData as { theme?: string }).theme === 'dark';
  }
  return true;
}

const vpDrawCache = new WeakMap<
  object,
  { key: string; result: VolumeProfileResult | null }
>();

export function createVolumeProfileTemplate(): IndicatorTemplate<Record<string, never>> {
  return {
    name: 'VOL_PROFILE',
    shortName: 'VRVP',
    series: 'price' as IndicatorTemplate['series'],
    calcParams: [24, 70],
    shouldOhlc: false,
    figures: [],
    calc: (dataList) => dataList.map(() => ({})),
    draw: ({ ctx, kLineDataList, indicator, visibleRange, bounding, yAxis }) => {
      try {
        if (kLineDataList.length === 0) return true;
        const rows = Number(indicator.calcParams[0] ?? 24);
        const vaPct = Number(indicator.calcParams[1] ?? 70);
        const last = kLineDataList[kLineDataList.length - 1];
        const cacheKey = `${kLineDataList.length}:${last?.timestamp ?? 0}:${last?.close ?? 0}:${last?.volume ?? 0}:${visibleRange.from}:${visibleRange.to}:${rows}:${vaPct}`;
        const cached = vpDrawCache.get(indicator);
        let profile: VolumeProfileResult | null;
        if (cached && cached.key === cacheKey) {
          profile = cached.result;
        } else {
          profile = computeVolumeProfile(
            kLineDataList,
            visibleRange.from,
            visibleRange.to - 1,
            rows,
            vaPct,
          );
          vpDrawCache.set(indicator, { key: cacheKey, result: profile });
        }
        if (!profile) return true;

        const assetType = getAssetType(indicator.extendData);
        const isDark = isDarkMode(indicator.extendData);
        const maxBarWidth = Math.min(200, bounding.width * 0.22);
        const rightEdge = bounding.width;

        const upVaColor = isDark ? 'rgba(34, 176, 125, 0.45)' : 'rgba(15, 143, 101, 0.42)';
        const dnVaColor = isDark ? 'rgba(229, 83, 83, 0.42)' : 'rgba(217, 61, 73, 0.38)';
        const upOutColor = isDark ? 'rgba(34, 176, 125, 0.2)' : 'rgba(15, 143, 101, 0.18)';
        const dnOutColor = isDark ? 'rgba(229, 83, 83, 0.18)' : 'rgba(217, 61, 73, 0.16)';
        const pocColor = '#D9A441';
        const vaLineColor = isDark ? 'rgba(246, 240, 227, 0.45)' : 'rgba(16, 46, 36, 0.45)';

        ctx.save();
        try {
          // Right-anchored horizontal stacked histogram
          for (const bin of profile.bins) {
            const yTop = yAxis.convertToPixel(bin.priceHigh);
            const yBottom = yAxis.convertToPixel(bin.priceLow);
            const h = Math.max(1, Math.abs(yBottom - yTop) - 1);
            const drawY = Math.min(yTop, yBottom) + 0.5;
            if (drawY > bounding.height + 20 || drawY + h < -20) continue;

            const totalW = (bin.totalVol / profile.maxBinVol) * maxBarWidth;
            const upW = totalW * (bin.upVol / bin.totalVol);
            const dnW = totalW - upW;

            // Draw down segment closer to right edge, up segment extending left (clean TradingView-style)
            if (dnW > 0) {
              ctx.fillStyle = bin.inValueArea ? dnVaColor : dnOutColor;
              ctx.fillRect(rightEdge - dnW, drawY, dnW, h);
            }
            if (upW > 0) {
              ctx.fillStyle = bin.inValueArea ? upVaColor : upOutColor;
              ctx.fillRect(rightEdge - dnW - upW, drawY, upW, h);
            }
          }

          // VAH & VAL dashed reference lines
          ctx.font = '10px "JetBrains Mono", ui-monospace, monospace';
          ctx.textBaseline = 'middle';
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 1;
          ctx.strokeStyle = vaLineColor;

          const drawRefLine = (price: number, label: string, color: string, solid = false) => {
            const y = Math.round(yAxis.convertToPixel(price)) + 0.5;
            if (y < -15 || y > bounding.height + 15) return;
            ctx.save();
            try {
              ctx.setLineDash(solid ? [] : [4, 4]);
              ctx.strokeStyle = color;
              ctx.lineWidth = solid ? 1.5 : 1;
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(rightEdge, y);
              ctx.stroke();

              const text = `${label} ${formatPrice(price, assetType)}`;
              const w = ctx.measureText(text).width + 8;
              const px = Math.max(4, rightEdge - w - 6);
              const py = y - 7.5;
              ctx.fillStyle = solid
                ? pocColor
                : isDark
                  ? 'rgba(24, 40, 32, 0.9)'
                  : 'rgba(252, 249, 242, 0.92)';
              ctx.fillRect(px, py, w, 15);
              if (!solid) {
                ctx.setLineDash([]);
                ctx.strokeStyle = color;
                ctx.lineWidth = 0.75;
                ctx.strokeRect(px, py, w, 15);
              }
              ctx.fillStyle = solid ? '#101B17' : isDark ? '#F6F0E3' : '#102E24';
              ctx.textAlign = 'left';
              ctx.fillText(text, px + 4, y + 0.5);
            } finally {
              ctx.restore();
            }
          };

          drawRefLine(profile.vahPrice, 'VAH', vaLineColor, false);
          drawRefLine(profile.valPrice, 'VAL', vaLineColor, false);
          drawRefLine(profile.pocPrice, 'POC', pocColor, true);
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
