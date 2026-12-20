import type { AssetType, Timeframe } from '@/types/market';

export const ALL_TIMEFRAMES: Timeframe[] = ['5m', '15m', '1H', '4H', '1D', '1W', '1M'];

export const TIMEFRAME_MS: Record<Timeframe, number> = {
  '5m': 5 * 60 * 1000,
  '15m': 15 * 60 * 1000,
  '1H': 60 * 60 * 1000,
  '4H': 4 * 60 * 60 * 1000,
  '1D': 24 * 60 * 60 * 1000,
  '1W': 7 * 24 * 60 * 60 * 1000,
  '1M': 30 * 24 * 60 * 60 * 1000,
};

export function getPricePrecision(price: number, assetType: AssetType): number {
  const abs = Math.abs(price);
  if (assetType === 'IDX_STOCK') return 0;
  if (assetType === 'CRYPTO_IDR') return abs >= 100 ? 0 : 2;
  // CRYPTO_USDT
  if (abs >= 1000) return 2;
  if (abs >= 10) return 2;
  if (abs >= 0.1) return 4;
  if (abs >= 0.001) return 5;
  return 6;
}

export function getVolumePrecision(assetType: AssetType): number {
  if (assetType === 'IDX_STOCK') return 0;
  return 2;
}

export function formatPrice(price: number | undefined | null, assetType: AssetType): string {
  if (price === undefined || price === null || !Number.isFinite(price)) return '—';
  const precision = getPricePrecision(price, assetType);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  }).format(price);
}

export function formatChange(change: number | undefined | null, assetType: AssetType): string {
  if (change === undefined || change === null || !Number.isFinite(change)) return '—';
  const sign = change > 0 ? '+' : change < 0 ? '-' : '';
  return `${sign}${formatPrice(Math.abs(change), assetType)}`;
}

export function formatPercent(pct: number | undefined | null): string {
  if (pct === undefined || pct === null || !Number.isFinite(pct)) return '—';
  const sign = pct > 0 ? '+' : pct < 0 ? '-' : '';
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
}

export function formatCompactVolume(vol: number | undefined | null): string {
  if (vol === undefined || vol === null || !Number.isFinite(vol)) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(2)}K`;
  return vol.toFixed(2);
}

export function inferAssetType(rawSymbol: string): AssetType {
  const sym = rawSymbol.trim().toUpperCase();
  if (sym.endsWith('.JK')) return 'IDX_STOCK';
  if (sym.endsWith('IDR') && sym.length > 3) return 'CRYPTO_IDR';
  if (sym.endsWith('USDT') && sym.length > 4) return 'CRYPTO_USDT';
  if (/^[A-Z]{4}$/.test(sym)) return 'IDX_STOCK';
  return 'CRYPTO_USDT';
}

export function normalizeSymbol(rawSymbol: string, assetType: AssetType): string {
  const cleaned = rawSymbol.trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');
  if (assetType === 'IDX_STOCK') {
    return cleaned.endsWith('.JK') ? cleaned : `${cleaned}.JK`;
  }
  return cleaned.replace(/\.JK$/, '');
}

export function formatDisplayName(symbol: string, assetType: AssetType): string {
  const sym = symbol.toUpperCase();
  if (assetType === 'IDX_STOCK') {
    return sym.replace(/\.JK$/, '');
  }
  if (assetType === 'CRYPTO_IDR' && sym.endsWith('IDR')) {
    return `${sym.slice(0, -3)} / IDR`;
  }
  if (assetType === 'CRYPTO_USDT' && sym.endsWith('USDT')) {
    return `${sym.slice(0, -4)} / USDT`;
  }
  return sym;
}

export function getCandleCloseTimestamp(lastCandleTs: number, timeframe: Timeframe): number {
  if (timeframe === '1M') {
    const d = new Date(lastCandleTs);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0);
  }
  return lastCandleTs + TIMEFRAME_MS[timeframe];
}

export function getCandleCountdown(
  lastCandleTs: number | undefined | null,
  timeframe: Timeframe,
  nowMs: number = Date.now(),
): string {
  if (!lastCandleTs || !Number.isFinite(lastCandleTs)) return '--:--';
  const closeTs = getCandleCloseTimestamp(lastCandleTs, timeframe);
  // If chart is showing a closed historical candle far behind now, keep rolling to next period cleanly or show 00:00
  const remainingMs = closeTs - nowMs;
  if (remainingMs <= 0) {
    return '00:00';
  }

  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}:${pad(mins)}`;
  }
  if (hours > 0) {
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function isIdxMarketOpen(now: Date = new Date()): boolean {
  // IDX trades Mon–Fri, 09:00–16:15 WIB (UTC+7)
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000;
  const wib = new Date(wibMs);
  const day = wib.getUTCDay(); // 0 = Sun, 6 = Sat
  if (day === 0 || day === 6) return false;
  const mins = wib.getUTCHours() * 60 + wib.getUTCMinutes();
  return mins >= 9 * 60 && mins <= 16 * 60 + 15;
}

export function getAssetCategoryLabel(assetType: AssetType): string {
  switch (assetType) {
    case 'CRYPTO_IDR':
      return 'Crypto IDR';
    case 'CRYPTO_USDT':
      return 'Crypto USDT';
    case 'IDX_STOCK':
      return 'IDX';
  }
}

export function getBucketStart(timestampMs: number, timeframe: Timeframe): number {
  if (timeframe === '1M') {
    const d = new Date(timestampMs);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 0, 0, 0, 0);
  }
  if (timeframe === '1W') {
    const d = new Date(timestampMs);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day; // Monday start UTC
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff, 0, 0, 0, 0);
  }
  const step = TIMEFRAME_MS[timeframe];
  return Math.floor(timestampMs / step) * step;
}
