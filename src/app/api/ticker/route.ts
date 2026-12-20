import { NextRequest, NextResponse } from 'next/server';
import type { AssetType, TickerApiResponse, TickerQuote } from '@/types/market';
import { inferAssetType, normalizeSymbol } from '@/lib/format';
import { fetchBinanceTickers } from '@/lib/datafeed/binance';
import { fetchIndodaxTickers } from '@/lib/datafeed/indodax';
import { fetchYahooTickers } from '@/lib/datafeed/yahoo';

export const dynamic = 'force-dynamic';

const VALID_ASSET_TYPES = new Set<AssetType>(['CRYPTO_USDT', 'CRYPTO_IDR', 'IDX_STOCK']);

export async function GET(request: NextRequest) {
  const rawItems = request.nextUrl.searchParams.get('items')?.trim() ?? '';
  if (!rawItems) {
    const empty: TickerApiResponse = { tickers: {}, fetchedAt: Date.now() };
    return NextResponse.json(empty, { status: 200 });
  }

  const binanceSymbols: string[] = [];
  const indodaxSymbols: string[] = [];
  const yahooSymbols: string[] = [];

  for (const part of rawItems.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [rawSym, rawType] = trimmed.split(':');
    if (!rawSym) continue;
    const assetType: AssetType =
      rawType && VALID_ASSET_TYPES.has(rawType as AssetType)
        ? (rawType as AssetType)
        : inferAssetType(rawSym);
    const symbol = normalizeSymbol(rawSym, assetType);
    if (assetType === 'CRYPTO_USDT') binanceSymbols.push(symbol);
    else if (assetType === 'CRYPTO_IDR') indodaxSymbols.push(symbol);
    else yahooSymbols.push(symbol);
  }

  const [binanceRes, indodaxRes, yahooRes] = await Promise.allSettled([
    binanceSymbols.length > 0 ? fetchBinanceTickers(binanceSymbols) : Promise.resolve({}),
    indodaxSymbols.length > 0 ? fetchIndodaxTickers(indodaxSymbols) : Promise.resolve({}),
    yahooSymbols.length > 0 ? fetchYahooTickers(yahooSymbols) : Promise.resolve({}),
  ]);

  const tickers: Record<string, TickerQuote> = {};
  if (binanceRes.status === 'fulfilled') Object.assign(tickers, binanceRes.value);
  if (indodaxRes.status === 'fulfilled') Object.assign(tickers, indodaxRes.value);
  if (yahooRes.status === 'fulfilled') Object.assign(tickers, yahooRes.value);

  const payload: TickerApiResponse = {
    tickers,
    fetchedAt: Date.now(),
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { 'Cache-Control': 'public, s-maxage=3, stale-while-revalidate=10' },
  });
}
