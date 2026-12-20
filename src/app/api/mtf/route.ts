import { NextRequest, NextResponse } from 'next/server';
import type {
  AssetType,
  ChartPaneIndicators,
  IndicatorParams,
  Timeframe,
} from '@/types/market';
import { ALL_TIMEFRAMES, inferAssetType, normalizeSymbol } from '@/lib/format';
import { computeMtfContext } from '@/lib/buddy/computeMtfContext';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ASSET_TYPES = new Set<AssetType>(['CRYPTO_USDT', 'CRYPTO_IDR', 'IDX_STOCK']);
const VALID_TIMEFRAMES = new Set<Timeframe>(ALL_TIMEFRAMES);

const DEFAULT_INDICATORS: ChartPaneIndicators = {
  ao: true,
  stochRsi: true,
  autoFib: true,
  highLowMarker: true,
  volumeProfile: true,
  vwap: false,
  volume: true,
  ema: [],
};

const DEFAULT_PARAMS: IndicatorParams = {
  aoFast: 5,
  aoSlow: 34,
  stochSmoothK: 3,
  stochSmoothD: 3,
  stochRsiLength: 14,
  stochLength: 14,
  autoFibLookback: 100,
  autoFibUseVisibleRange: false,
  vpRows: 24,
  vpValueAreaPct: 70,
};

interface MtfRequestBody {
  symbol?: string;
  assetType?: AssetType;
  primaryTimeframe?: Timeframe;
  indicators?: Partial<ChartPaneIndicators>;
  indicatorParams?: Partial<IndicatorParams>;
  asOfTimestamp?: number | null;
}

export async function POST(request: NextRequest) {
  let body: MtfRequestBody;
  try {
    body = (await request.json()) as MtfRequestBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const rawSymbol = body.symbol?.trim() ?? '';
  if (!rawSymbol) {
    return NextResponse.json({ error: 'Missing required field: symbol' }, { status: 400 });
  }

  const assetType: AssetType =
    body.assetType && VALID_ASSET_TYPES.has(body.assetType)
      ? body.assetType
      : inferAssetType(rawSymbol);

  const primaryTimeframe: Timeframe =
    body.primaryTimeframe && VALID_TIMEFRAMES.has(body.primaryTimeframe)
      ? body.primaryTimeframe
      : '1D';

  const symbol = normalizeSymbol(rawSymbol, assetType);

  const indicators: ChartPaneIndicators = {
    ...DEFAULT_INDICATORS,
    ...(body.indicators ?? {}),
    ema: Array.isArray(body.indicators?.ema)
      ? body.indicators.ema.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
      : [],
  };

  const indicatorParams: IndicatorParams = {
    ...DEFAULT_PARAMS,
    ...(body.indicatorParams ?? {}),
  };

  try {
    const result = await computeMtfContext({
      symbol,
      assetType,
      primaryTimeframe,
      indicators,
      indicatorParams,
      asOfTimestamp:
        typeof body.asOfTimestamp === 'number' && Number.isFinite(body.asOfTimestamp)
          ? body.asOfTimestamp
          : null,
      compactLevels: true,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compute MTF context.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
