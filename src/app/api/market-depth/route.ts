import { NextRequest, NextResponse } from 'next/server';
import type {
  AssetKeyStats,
  AssetType,
  MarketDepthApiResponse,
  OrderbookLevel,
  RunningTradeItem,
} from '@/types/market';
import { inferAssetType, normalizeSymbol } from '@/lib/format';
import { fetchIndodaxSummaries } from '@/lib/datafeed/indodax';
import { computeIdxLimits } from '@/lib/idxRules';

export const dynamic = 'force-dynamic';

const VALID_ASSET_TYPES = new Set<AssetType>(['CRYPTO_USDT', 'CRYPTO_IDR', 'IDX_STOCK']);
const BINANCE_BASES = ['https://data-api.binance.vision', 'https://api.binance.com'] as const;

const depthCache = new Map<string, { expiresAt: number; data: MarketDepthApiResponse }>();

async function fetchJson<T>(url: string, timeoutMs = 5500, headers?: Record<string, string>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...headers,
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function buildCumulativeLevels(
  raw: Array<{ price: number; volume: number }>,
  limit = 15,
): OrderbookLevel[] {
  const sliced = raw.slice(0, limit);
  let running = 0;
  return sliced.map((lv) => {
    running += lv.volume;
    return {
      price: lv.price,
      volume: lv.volume,
      total: running,
      quoteValue: lv.price * lv.volume,
    };
  });
}

function finalizeDepth(
  base: Omit<
    MarketDepthApiResponse,
    'bidTotalVol' | 'askTotalVol' | 'bidRatioPct' | 'spread' | 'spreadPct'
  >,
): MarketDepthApiResponse {
  const bidTotalVol = base.bids.reduce((sum, l) => sum + l.volume, 0);
  const askTotalVol = base.asks.reduce((sum, l) => sum + l.volume, 0);
  const combined = bidTotalVol + askTotalVol;
  const bidRatioPct = combined > 0 ? Number(((bidTotalVol / combined) * 100).toFixed(1)) : 50;

  const bestBid = base.bids[0]?.price ?? base.stats?.bestBid ?? null;
  const bestAsk = base.asks[0]?.price ?? base.stats?.bestAsk ?? null;
  const spread =
    bestBid !== null && bestAsk !== null && bestAsk >= bestBid ? bestAsk - bestBid : null;
  const spreadPct =
    spread !== null && bestAsk !== null && bestAsk > 0
      ? Number(((spread / bestAsk) * 100).toFixed(3))
      : null;

  return {
    ...base,
    bidTotalVol,
    askTotalVol,
    bidRatioPct,
    spread,
    spreadPct,
  };
}

interface BinanceDepthPayload {
  bids?: Array<[string, string]>;
  asks?: Array<[string, string]>;
}

interface BinanceTradePayload {
  id: number;
  price: string;
  qty: string;
  quoteQty: string;
  time: number;
  isBuyerMaker: boolean;
}

interface BinanceTicker24hFull {
  symbol: string;
  priceChange: string;
  priceChangePercent: string;
  weightedAvgPrice: string;
  prevClosePrice: string;
  lastPrice: string;
  bidPrice: string;
  askPrice: string;
  openPrice: string;
  highPrice: string;
  lowPrice: string;
  volume: string;
  quoteVolume: string;
  count: number;
}

async function fetchBinanceJson<T>(pathAndQuery: string): Promise<T> {
  let lastErr: unknown = null;
  for (const base of BINANCE_BASES) {
    try {
      return await fetchJson<T>(`${base}${pathAndQuery}`, 5500);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Binance endpoint failed');
}

async function loadBinanceDepth(symbol: string): Promise<MarketDepthApiResponse> {
  const sym = symbol.toUpperCase();
  const [depthRes, tradesRes, tickerRes] = await Promise.allSettled([
    fetchBinanceJson<BinanceDepthPayload>(`/api/v3/depth?symbol=${encodeURIComponent(sym)}&limit=15`),
    fetchBinanceJson<BinanceTradePayload[]>(`/api/v3/trades?symbol=${encodeURIComponent(sym)}&limit=30`),
    fetchBinanceJson<BinanceTicker24hFull>(`/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`),
  ]);

  const rawBids =
    depthRes.status === 'fulfilled' && Array.isArray(depthRes.value.bids)
      ? depthRes.value.bids
          .map(([p, v]) => ({ price: Number(p), volume: Number(v) }))
          .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.volume) && l.volume > 0)
      : [];

  const rawAsks =
    depthRes.status === 'fulfilled' && Array.isArray(depthRes.value.asks)
      ? depthRes.value.asks
          .map(([p, v]) => ({ price: Number(p), volume: Number(v) }))
          .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.volume) && l.volume > 0)
      : [];

  const bids = buildCumulativeLevels(rawBids, 15);
  const asks = buildCumulativeLevels(rawAsks, 15);

  const trades: RunningTradeItem[] =
    tradesRes.status === 'fulfilled' && Array.isArray(tradesRes.value)
      ? tradesRes.value
          .map((t) => {
            const price = Number(t.price);
            const qty = Number(t.qty);
            const quoteValue = Number(t.quoteQty);
            return {
              id: String(t.id),
              price,
              qty,
              quoteValue: Number.isFinite(quoteValue) ? quoteValue : price * qty,
              side: (t.isBuyerMaker ? 'sell' : 'buy') as 'buy' | 'sell',
              timestamp: Number(t.time),
            };
          })
          .filter((t) => Number.isFinite(t.price) && Number.isFinite(t.qty))
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 30)
      : [];

  let stats: AssetKeyStats | null = null;
  if (tickerRes.status === 'fulfilled' && tickerRes.value) {
    const t = tickerRes.value;
    const last = Number(t.lastPrice);
    if (Number.isFinite(last)) {
      stats = {
        name: sym,
        exchange: 'Binance',
        last,
        prevClose: Number.isFinite(Number(t.prevClosePrice)) ? Number(t.prevClosePrice) : null,
        open: Number.isFinite(Number(t.openPrice)) ? Number(t.openPrice) : null,
        high: Number.isFinite(Number(t.highPrice)) ? Number(t.highPrice) : null,
        low: Number.isFinite(Number(t.lowPrice)) ? Number(t.lowPrice) : null,
        avgPrice: Number.isFinite(Number(t.weightedAvgPrice)) ? Number(t.weightedAvgPrice) : null,
        change: Number.isFinite(Number(t.priceChange)) ? Number(t.priceChange) : 0,
        changePercent: Number.isFinite(Number(t.priceChangePercent)) ? Number(t.priceChangePercent) : 0,
        volume: Number.isFinite(Number(t.volume)) ? Number(t.volume) : null,
        quoteVolume: Number.isFinite(Number(t.quoteVolume)) ? Number(t.quoteVolume) : null,
        tradeCount: Number.isFinite(Number(t.count)) ? Number(t.count) : null,
        bestBid: Number.isFinite(Number(t.bidPrice)) ? Number(t.bidPrice) : null,
        bestAsk: Number.isFinite(Number(t.askPrice)) ? Number(t.askPrice) : null,
      };
    }
  }

  return finalizeDepth({
    symbol: sym,
    assetType: 'CRYPTO_USDT',
    source: 'binance',
    orderbookAvailable: bids.length > 0 || asks.length > 0,
    orderbookNote:
      bids.length === 0 && asks.length === 0
        ? 'Orderbook Binance sementara tidak tersedia.'
        : undefined,
    bids,
    asks,
    trades,
    stats,
    fetchedAt: Date.now(),
  });
}

interface IndodaxDepthPayload {
  buy?: Array<[string | number, string | number]>;
  sell?: Array<[string | number, string | number]>;
}

interface IndodaxTradePayload {
  date?: string | number;
  price?: string | number;
  amount?: string | number;
  tid?: string | number;
  type?: string;
}

async function loadIndodaxDepth(symbol: string): Promise<MarketDepthApiResponse> {
  const sym = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pair = sym.toLowerCase();
  const base = sym.endsWith('IDR') ? sym.slice(0, -3).toLowerCase() : pair;

  const [depthRes, tradesRes, summaryRes] = await Promise.allSettled([
    fetchJson<IndodaxDepthPayload>(`https://indodax.com/api/depth/${encodeURIComponent(pair)}`, 6000, {
      'User-Agent': 'Mozilla/5.0 TariganView/1.0',
    }),
    fetchJson<IndodaxTradePayload[]>(`https://indodax.com/api/trades/${encodeURIComponent(pair)}`, 6000, {
      'User-Agent': 'Mozilla/5.0 TariganView/1.0',
    }),
    fetchIndodaxSummaries(),
  ]);

  const rawBids =
    depthRes.status === 'fulfilled' && Array.isArray(depthRes.value.buy)
      ? depthRes.value.buy
          .map((row) => ({ price: Number(row[0]), volume: Number(row[1]) }))
          .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.volume) && l.volume > 0)
          .sort((a, b) => b.price - a.price)
      : [];

  const rawAsks =
    depthRes.status === 'fulfilled' && Array.isArray(depthRes.value.sell)
      ? depthRes.value.sell
          .map((row) => ({ price: Number(row[0]), volume: Number(row[1]) }))
          .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.volume) && l.volume > 0)
          .sort((a, b) => a.price - b.price)
      : [];

  const bids = buildCumulativeLevels(rawBids, 15);
  const asks = buildCumulativeLevels(rawAsks, 15);

  const trades: RunningTradeItem[] =
    tradesRes.status === 'fulfilled' && Array.isArray(tradesRes.value)
      ? tradesRes.value
          .map((t, idx) => {
            const price = Number(t.price);
            const qty = Number(t.amount);
            const tsSec = Number(t.date);
            return {
              id: String(t.tid ?? `${tsSec}-${idx}`),
              price,
              qty,
              quoteValue: price * qty,
              side: (t.type === 'sell' ? 'sell' : 'buy') as 'buy' | 'sell',
              timestamp: Number.isFinite(tsSec) ? (tsSec > 1e12 ? tsSec : tsSec * 1000) : Date.now(),
            };
          })
          .filter((t) => Number.isFinite(t.price) && Number.isFinite(t.qty) && t.price > 0)
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 30)
      : [];

  let stats: AssetKeyStats | null = null;
  if (summaryRes.status === 'fulfilled' && summaryRes.value) {
    const tickerKey = `${base}_idr`;
    const priceKey = `${base}idr`;
    const ticker = summaryRes.value.tickers?.[tickerKey];
    const last = Number(ticker?.last);
    if (ticker && Number.isFinite(last) && last > 0) {
      const prev24h = Number(summaryRes.value.prices_24h?.[priceKey]);
      const hasPrev = Number.isFinite(prev24h) && prev24h > 0;
      const change = hasPrev ? last - prev24h : 0;
      const changePercent = hasPrev ? (change / prev24h) * 100 : 0;

      const prev7d = Number(summaryRes.value.prices_7d?.[priceKey]);
      const change7dPct =
        Number.isFinite(prev7d) && prev7d > 0
          ? Number((((last - prev7d) / prev7d) * 100).toFixed(2))
          : null;

      const volBase = Number(ticker[`vol_${base}`]);
      const volIdr = Number(ticker.vol_idr);
      const bestBid = Number(ticker.buy);
      const bestAsk = Number(ticker.sell);
      const high = Number(ticker.high);
      const low = Number(ticker.low);

      stats = {
        name: ticker.name ?? sym,
        exchange: 'Indodax',
        last,
        prevClose: hasPrev ? prev24h : null,
        open: hasPrev ? prev24h : null,
        high: Number.isFinite(high) && high > 0 ? high : null,
        low: Number.isFinite(low) && low > 0 ? low : null,
        avgPrice:
          Number.isFinite(high) && Number.isFinite(low) && high > 0 && low > 0
            ? Number(((high + low + last) / 3).toFixed(2))
            : null,
        change,
        changePercent,
        volume: Number.isFinite(volBase) ? volBase : null,
        quoteVolume: Number.isFinite(volIdr) ? volIdr : null,
        change7dPct,
        bestBid: Number.isFinite(bestBid) && bestBid > 0 ? bestBid : null,
        bestAsk: Number.isFinite(bestAsk) && bestAsk > 0 ? bestAsk : null,
      };
    }
  }

  const orderbookAvailable = bids.length > 0 || asks.length > 0;

  return finalizeDepth({
    symbol: sym,
    assetType: 'CRYPTO_IDR',
    source: 'indodax',
    orderbookAvailable,
    orderbookNote: orderbookAvailable
      ? undefined
      : 'Orderbook tidak tersedia untuk pair IDR ini (mungkin pair sintetis).',
    bids,
    asks,
    trades,
    stats,
    fetchedAt: Date.now(),
  });
}

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      meta?: {
        longName?: string;
        shortName?: string;
        exchangeName?: string;
        regularMarketPrice?: number;
        previousClose?: number;
        chartPreviousClose?: number;
        regularMarketDayHigh?: number;
        regularMarketDayLow?: number;
        regularMarketVolume?: number;
        fiftyTwoWeekHigh?: number;
        fiftyTwoWeekLow?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }> | null;
  };
}

async function loadYahooDepth(symbol: string): Promise<MarketDepthApiResponse> {
  const sym = normalizeSymbol(symbol, 'IDX_STOCK');
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };

  const [dailyRes, intraRes] = await Promise.allSettled([
    fetchJson<YahooChartPayload>(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1y`,
      6500,
      headers,
    ),
    fetchJson<YahooChartPayload>(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=5m&range=1d`,
      6500,
      headers,
    ),
  ]);

  let stats: AssetKeyStats | null = null;
  if (dailyRes.status === 'fulfilled') {
    const result = dailyRes.value.chart?.result?.[0];
    const meta = result?.meta;
    const q = result?.indicators?.quote?.[0];
    const opens = q?.open ?? [];
    const highs = q?.high ?? [];
    const lows = q?.low ?? [];
    const closes = q?.close ?? [];
    const vols = q?.volume ?? [];

    const validBars: Array<{ open: number; high: number; low: number; close: number; volume: number }> = [];
    for (let i = 0; i < closes.length; i++) {
      const c = closes[i];
      if (c === null || c === undefined || !Number.isFinite(c)) continue;
      validBars.push({
        open: opens[i] ?? c,
        high: highs[i] ?? c,
        low: lows[i] ?? c,
        close: c,
        volume: vols[i] ?? 0,
      });
    }

    const latestBar = validBars[validBars.length - 1];
    const prevBar = validBars.length >= 2 ? validBars[validBars.length - 2] : undefined;
    const weekBar = validBars.length >= 6 ? validBars[validBars.length - 6] : undefined;

    const last =
      meta?.regularMarketPrice !== undefined && Number.isFinite(meta.regularMarketPrice)
        ? meta.regularMarketPrice
        : latestBar?.close;

    if (last !== undefined && Number.isFinite(last)) {
      const prevClose =
        meta?.previousClose !== undefined && Number.isFinite(meta.previousClose)
          ? meta.previousClose
          : prevBar?.close ?? meta?.chartPreviousClose ?? null;
      const change = prevClose !== null && prevClose > 0 ? last - prevClose : 0;
      const changePercent = prevClose !== null && prevClose > 0 ? (change / prevClose) * 100 : 0;

      const high =
        meta?.regularMarketDayHigh !== undefined && Number.isFinite(meta.regularMarketDayHigh)
          ? meta.regularMarketDayHigh
          : latestBar?.high ?? null;
      const low =
        meta?.regularMarketDayLow !== undefined && Number.isFinite(meta.regularMarketDayLow)
          ? meta.regularMarketDayLow
          : latestBar?.low ?? null;
      const volume =
        meta?.regularMarketVolume !== undefined && Number.isFinite(meta.regularMarketVolume)
          ? meta.regularMarketVolume
          : latestBar?.volume ?? null;
      const avgPrice =
        high !== null && low !== null ? Math.round((high + low + last) / 3) : null;
      const quoteVolume =
        volume !== null && avgPrice !== null ? volume * avgPrice : null;

      const change7dPct =
        weekBar && weekBar.close > 0
          ? Number((((last - weekBar.close) / weekBar.close) * 100).toFixed(2))
          : null;

      stats = {
        name: meta?.longName || meta?.shortName || sym.replace(/\.JK$/, ''),
        exchange: 'IDX (BEI)',
        last,
        prevClose,
        open: latestBar?.open ?? null,
        high,
        low,
        avgPrice,
        change,
        changePercent,
        volume,
        quoteVolume,
        week52High:
          meta?.fiftyTwoWeekHigh !== undefined && Number.isFinite(meta.fiftyTwoWeekHigh)
            ? meta.fiftyTwoWeekHigh
            : null,
        week52Low:
          meta?.fiftyTwoWeekLow !== undefined && Number.isFinite(meta.fiftyTwoWeekLow)
            ? meta.fiftyTwoWeekLow
            : null,
        change7dPct,
        idxLimits: prevClose !== null ? computeIdxLimits(prevClose) : null,
      };
    }
  }

  const trades: RunningTradeItem[] = [];
  if (intraRes.status === 'fulfilled') {
    const result = intraRes.value.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const q = result?.indicators?.quote?.[0];
    const opens = q?.open ?? [];
    const closes = q?.close ?? [];
    const vols = q?.volume ?? [];

    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      const o = opens[i];
      const c = closes[i];
      const v = vols[i] ?? 0;
      if (
        ts === undefined ||
        c === null ||
        c === undefined ||
        !Number.isFinite(c) ||
        c <= 0
      ) {
        continue;
      }
      const openVal = o !== null && o !== undefined && Number.isFinite(o) ? o : c;
      trades.push({
        id: `idx-5m-${ts}`,
        price: c,
        qty: Math.max(0, Math.round(v / 100)), // in IDX lots (1 lot = 100 shares)
        quoteValue: v * c,
        side: c >= openVal ? 'buy' : 'sell',
        timestamp: ts * 1000,
      });
    }
    trades.sort((a, b) => b.timestamp - a.timestamp);
  }

  return finalizeDepth({
    symbol: sym,
    assetType: 'IDX_STOCK',
    source: 'yahoo',
    orderbookAvailable: false,
    orderbookNote:
      'Orderbook Level-2 BEI memerlukan feed broker berlisensi. Menampilkan Key Stats, batas ARA/ARB, 52W Range & Tape 5m live.',
    bids: [],
    asks: [],
    trades: trades.slice(0, 25),
    stats,
    fetchedAt: Date.now(),
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawSymbol = searchParams.get('symbol')?.trim() ?? '';
  const rawAssetType = searchParams.get('assetType')?.trim() as AssetType | undefined;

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
  const symbol = normalizeSymbol(rawSymbol, assetType);
  const cacheKey = `${assetType}:${symbol}`;
  const now = Date.now();
  const cached = depthCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.data, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=3, stale-while-revalidate=10' },
    });
  }

  try {
    let data: MarketDepthApiResponse;
    let ttlMs = 3_000;
    if (assetType === 'CRYPTO_USDT') {
      data = await loadBinanceDepth(symbol);
    } else if (assetType === 'CRYPTO_IDR') {
      data = await loadIndodaxDepth(symbol);
    } else {
      data = await loadYahooDepth(symbol);
      ttlMs = 15_000;
    }

    if (depthCache.size >= 150) {
      const firstKey = depthCache.keys().next().value;
      if (firstKey !== undefined) depthCache.delete(firstKey);
    }
    depthCache.set(cacheKey, { expiresAt: now + ttlMs, data });

    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=3, stale-while-revalidate=10' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load market depth';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
