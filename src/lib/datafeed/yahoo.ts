import type { Candle, TickerQuote, Timeframe } from '@/types/market';

interface YahooChartMeta {
  regularMarketPrice?: number;
  previousClose?: number;
  chartPreviousClose?: number;
  regularMarketChangePercent?: number;
  regularMarketChange?: number;
  fulldayChange?: number;
  fulldayChangePercent?: number;
  regularMarketTime?: number;
}

interface YahooChartResult {
  meta?: YahooChartMeta;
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
}

interface YahooChartResponse {
  chart?: {
    result?: YahooChartResult[] | null;
    error?: { code?: string; description?: string } | null;
  };
}

const klineCache = new Map<string, { expiresAt: number; data: Candle[] }>();
const tickerCache = new Map<string, { expiresAt: number; data: TickerQuote }>();

const YAHOO_PARAM_MAP: Record<Timeframe, { interval: string; range: string; aggregate4h: boolean; ttlMs: number }> = {
  '5m': { interval: '5m', range: '5d', aggregate4h: false, ttlMs: 30_000 },
  '15m': { interval: '15m', range: '1mo', aggregate4h: false, ttlMs: 30_000 },
  '1H': { interval: '60m', range: '3mo', aggregate4h: false, ttlMs: 30_000 },
  '4H': { interval: '60m', range: '6mo', aggregate4h: true, ttlMs: 60_000 },
  '1D': { interval: '1d', range: '2y', aggregate4h: false, ttlMs: 120_000 },
  '1W': { interval: '1wk', range: '5y', aggregate4h: false, ttlMs: 120_000 },
  '1M': { interval: '1mo', range: '10y', aggregate4h: false, ttlMs: 120_000 },
};

function normalizeIdxSymbol(symbol: string): string {
  const sym = symbol.trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');
  return sym.endsWith('.JK') ? sym : `${sym}.JK`;
}

async function fetchYahooChart(symbol: string, interval: string, range: string): Promise<YahooChartResult> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Yahoo Finance HTTP ${res.status} for ${symbol}`);
    }
    const json = (await res.json()) as YahooChartResponse;
    const result = json.chart?.result?.[0];
    if (!result) {
      const desc = json.chart?.error?.description ?? 'Empty Yahoo chart response';
      throw new Error(desc);
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function aggregateTo4HWib(hourlyCandles: Candle[]): Candle[] {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
  const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
  const buckets = new Map<number, Candle>();

  for (const c of hourlyCandles) {
    const bucketIdx = Math.floor((c.timestamp + WIB_OFFSET_MS) / FOUR_HOURS_MS);
    const bucketStart = bucketIdx * FOUR_HOURS_MS - WIB_OFFSET_MS;
    const existing = buckets.get(bucketStart);
    if (!existing) {
      buckets.set(bucketStart, {
        timestamp: bucketStart,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.timestamp - b.timestamp);
}

export async function fetchYahooKlines(
  symbol: string,
  timeframe: Timeframe,
): Promise<Candle[]> {
  const sym = normalizeIdxSymbol(symbol);
  const cfg = YAHOO_PARAM_MAP[timeframe];
  const cacheKey = `${sym}:${timeframe}`;
  const now = Date.now();

  const cached = klineCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const result = await fetchYahooChart(sym, cfg.interval, cfg.range);
  const timestamps = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0];
  const opens = quote?.open ?? [];
  const highs = quote?.high ?? [];
  const lows = quote?.low ?? [];
  const closes = quote?.close ?? [];
  const volumes = quote?.volume ?? [];

  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    const v = volumes[i];

    if (
      ts === undefined ||
      o === null || o === undefined ||
      h === null || h === undefined ||
      l === null || l === undefined ||
      c === null || c === undefined
    ) {
      continue;
    }

    if (
      Number.isFinite(ts) &&
      Number.isFinite(o) &&
      Number.isFinite(h) &&
      Number.isFinite(l) &&
      Number.isFinite(c)
    ) {
      candles.push({
        timestamp: ts * 1000,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: v !== null && v !== undefined && Number.isFinite(v) ? v : 0,
      });
    }
  }

  candles.sort((a, b) => a.timestamp - b.timestamp);
  const deduped: Candle[] = [];
  for (const bar of candles) {
    if (deduped.length > 0 && deduped[deduped.length - 1].timestamp === bar.timestamp) {
      deduped[deduped.length - 1] = bar;
    } else {
      deduped.push(bar);
    }
  }

  const finalCandles = cfg.aggregate4h ? aggregateTo4HWib(deduped) : deduped;
  klineCache.set(cacheKey, { expiresAt: now + cfg.ttlMs, data: finalCandles });
  return finalCandles;
}

export async function fetchYahooTickers(
  symbols: string[],
): Promise<Record<string, TickerQuote>> {
  const unique = Array.from(new Set(symbols.map(normalizeIdxSymbol).filter(Boolean)));
  if (unique.length === 0) return {};

  const now = Date.now();
  const out: Record<string, TickerQuote> = {};
  const toFetch: string[] = [];

  for (const sym of unique) {
    const cached = tickerCache.get(sym);
    if (cached && cached.expiresAt > now) {
      out[sym] = cached.data;
    } else {
      toFetch.push(sym);
    }
  }

  const results = await Promise.allSettled(
    toFetch.map(async (sym) => {
      const result = await fetchYahooChart(sym, '1d', '5d');
      const meta = result.meta;
      const price = meta?.regularMarketPrice;
      if (price === undefined || !Number.isFinite(price)) return null;

      // Prefer previous day's close from daily bars if available for accurate 1D change
      const closes = result.indicators?.quote?.[0]?.close?.filter(
        (v): v is number => v !== null && v !== undefined && Number.isFinite(v),
      ) ?? [];
      const barPrevClose = closes.length >= 2 ? closes[closes.length - 2] : undefined;
      const prevClose = meta?.previousClose ?? barPrevClose ?? meta?.chartPreviousClose;

      const change =
        meta?.fulldayChange !== undefined && Number.isFinite(meta.fulldayChange)
          ? meta.fulldayChange
          : meta?.regularMarketChange !== undefined && Number.isFinite(meta.regularMarketChange)
            ? meta.regularMarketChange
            : prevClose !== undefined && Number.isFinite(prevClose) && prevClose > 0
              ? price - prevClose
              : 0;

      const changePercent =
        meta?.fulldayChangePercent !== undefined && Number.isFinite(meta.fulldayChangePercent)
          ? meta.fulldayChangePercent
          : meta?.regularMarketChangePercent !== undefined && Number.isFinite(meta.regularMarketChangePercent)
            ? meta.regularMarketChangePercent
            : prevClose !== undefined && Number.isFinite(prevClose) && prevClose > 0
              ? (change / prevClose) * 100
              : 0;

      const quote: TickerQuote = {
        symbol: sym,
        price,
        change,
        changePercent,
        updatedAt: now,
      };
      tickerCache.set(sym, { expiresAt: now + 30_000, data: quote });
      return quote;
    }),
  );

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) {
      out[r.value.symbol] = r.value;
    }
  }

  return out;
}
