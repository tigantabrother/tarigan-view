import type { IdxLimitsInfo } from '@/types/market';

/**
 * Official BEI (IDX) Fraksi Harga (tick size) table.
 */
export function getIdxTickSize(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return 1;
  if (price < 200) return 1;
  if (price < 500) return 2;
  if (price < 2000) return 5;
  if (price < 5000) return 10;
  return 25;
}

export function roundDownToIdxTick(price: number): number {
  const tick = getIdxTickSize(price);
  return Math.floor(price / tick) * tick;
}

export function roundUpToIdxTick(price: number): number {
  const tick = getIdxTickSize(price);
  return Math.ceil(price / tick) * tick;
}

/**
 * Compute daily Auto Rejection Atas (ARA) and Auto Rejection Bawah (ARB)
 * using BEI asymmetric limits (ARB 15% floor; minimum Rp50 for regular board).
 */
export function computeIdxLimits(prevClose: number): IdxLimitsInfo | null {
  if (!Number.isFinite(prevClose) || prevClose <= 0) return null;

  const araPct = prevClose <= 200 ? 0.35 : prevClose <= 5000 ? 0.25 : 0.20;
  const ara = roundDownToIdxTick(prevClose * (1 + araPct));

  const arb =
    prevClose < 50
      ? Math.max(1, Math.floor(prevClose * 0.9))
      : Math.max(50, roundUpToIdxTick(prevClose * (1 - 0.15)));

  return {
    ara,
    arb,
    tickSize: getIdxTickSize(prevClose),
    lotSize: 100,
  };
}
