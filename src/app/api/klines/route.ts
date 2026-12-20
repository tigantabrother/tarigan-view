import { NextRequest, NextResponse } from 'next/server';
import type { AssetType, KlinesApiResponse, Timeframe } from '@/types/market';
import { ALL_TIMEFRAMES, inferAssetType, normalizeSymbol } from '@/lib/format';
import { fetchBinanceKlines } from '@/lib/datafeed/binance';
import { fetchIndodaxKlines } from '@/lib/datafeed/indodax';
import { fetchYahooKlines } from '@/lib/datafeed/yahoo';

export const dynamic = 'force-dynamic';

const VALID_ASSET_TYPES = new Set<AssetType>(['CRYPTO_USDT', 'CRYPTO_IDR', 'IDX_STOCK']);
const VALID_TIMEFRAMES = new Set<Timeframe>(ALL_TIMEFRAMES);

function getCacheHeader(timeframe: Timeframe): string {
  if (timeframe === '5m' || timeframe === '15m') {
    return 'public, s-maxage=5, stale-while-revalidate=15';
  }
  if (timeframe === '1H' || timeframe === '4H') {
    return 'public, s-maxage=15, stale-while-revalidate=45';
  }
  return 'public, s-maxage=60, stale-while-revalidate=300';
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawSymbol = searchParams.get('symbol')?.trim() ?? '';
  const rawAssetType = searchParams.get('assetType')?.trim() as AssetType | undefined;
  const rawTimeframe = (searchParams.get('timeframe')?.trim() ?? '1D') as Timeframe;

  if (!rawSymbol) {
    return NextResponse.json(
      { error: 'Missing required query parameter: symbol' },
      { status: 400 },
    );
  }

  const assetType: AssetType =
    rawAssetType && VALID_ASSET_TYPES.has(rawAssetType)
      ? rawAssetType
      : inferAssetType(rawSymbol);

  const timeframe: Timeframe = VALID_TIMEFRAMES.has(rawTimeframe) ? rawTimeframe : '1D';
  const symbol = normalizeSymbol(rawSymbol, assetType);
  const fetchedAt = Date.now();

  try {
    let payload: KlinesApiResponse;

    if (assetType === 'CRYPTO_USDT') {
      const candles = await fetchBinanceKlines(symbol, timeframe, 500);
      payload = {
        symbol,
        assetType,
        timeframe,
        source: 'binance',
        candles,
        delayed: false,
        fetchedAt,
      };
    } else if (assetType === 'CRYPTO_IDR') {
      const { candles, source } = await fetchIndodaxKlines(symbol, timeframe);
      payload = {
        symbol,
        assetType,
        timeframe,
        source,
        candles,
        delayed: false,
        fetchedAt,
      };
    } else {
      const candles = await fetchYahooKlines(symbol, timeframe);
      payload = {
        symbol,
        assetType,
        timeframe,
        source: 'yahoo',
        candles,
        delayed: true,
        fetchedAt,
      };
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: { 'Cache-Control': getCacheHeader(timeframe) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load market candles';
    return NextResponse.json(
      {
        symbol,
        assetType,
        timeframe,
        source: 'error',
        candles: [],
        fetchedAt,
        error: message,
      },
      { status: 502 },
    );
  }
}
