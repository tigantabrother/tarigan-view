import type { Candle, TickerQuote, Timeframe } from '@/types/market';
import { fetchBinanceKlines, fetchBinanceTickers } from './binance';

const INDODAX_TF_MAP: Record<Timeframe, string> = {
  '5m': '5',
  '15m': '15',
  '1H': '60',
  '4H': '240',
  '1D': '1D',
  '1W': '1W',
  '1M': '1M',
};

const LOOKBACK_DAYS_MAP: Record<Timeframe, number> = {
  '5m': 5,
  '15m': 14,
  '1H': 45,
  '4H': 180,
  '1D': 730,
  '1W': 1825,
  '1M': 3650,
};

interface IndodaxSummaryTicker {
  buy?: string;
  high?: string;
  last?: string;
  low?: string;
  name?: string;
  sell?: string;
  server_time?: number;
  vol_idr?: string;
  [key: string]: string | number | undefined;
}

interface IndodaxSummariesPayload {
  tickers?: Record<string, IndodaxSummaryTicker>;
  prices_24h?: Record<string, string | number>;
  prices_7d?: Record<string, string | number>;
}

interface IndodaxHistoryBar {
  Time?: number;
  Open?: number | string;
  High?: number | string;
  Low?: number | string;
  Close?: number | string;
  Volume?: number | string;
}

interface IndodaxUdfPayload {
  s?: string;
  t?: number[];
  o?: Array<number | string>;
  h?: Array<number | string>;
  l?: Array<number | string>;
  c?: Array<number | string>;
  v?: Array<number | string>;
}

let cachedSummaries: { expiresAt: number; data: IndodaxSummariesPayload } | null = null;
const SUMMARY_TTL_MS = 5000;
const FALLBACK_USDT_IDR_RATE = 16800;

async function fetchWithTimeout(url: string, timeoutMs = 7000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 TariganView/1.0',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchIndodaxSummaries(): Promise<IndodaxSummariesPayload> {
  const now = Date.now();
  if (cachedSummaries && cachedSummaries.expiresAt > now) {
    return cachedSummaries.data;
  }

  const res = await fetchWithTimeout('https://indodax.com/api/summaries', 6000);
  if (!res.ok) {
    throw new Error(`Indodax summaries HTTP ${res.status}`);
  }
  const data = (await res.json()) as IndodaxSummariesPayload;
  cachedSummaries = { expiresAt: now + SUMMARY_TTL_MS, data };
  return data;
}

async function getUsdtIdrRate(): Promise<number> {
  try {
    const summaries = await fetchIndodaxSummaries();
    const rate = Number(summaries.tickers?.usdt_idr?.last);
    if (Number.isFinite(rate) && rate > 1000) return rate;
  } catch {
    // Use fallback constant if Indodax summary is unreachable
  }
  return FALLBACK_USDT_IDR_RATE;
}

function normalizeIndodaxHistory(payload: unknown): Candle[] {
  const rawCandles: Candle[] = [];

  if (Array.isArray(payload)) {
    for (const item of payload as IndodaxHistoryBar[]) {
      const timeSec = Number(item.Time);
      const open = Number(item.Open);
      const high = Number(item.High);
      const low = Number(item.Low);
      const close = Number(item.Close);
      const volume = Number(item.Volume ?? 0);
      if (
        Number.isFinite(timeSec) &&
        Number.isFinite(open) &&
        Number.isFinite(high) &&
        Number.isFinite(low) &&
        Number.isFinite(close)
      ) {
        rawCandles.push({
          timestamp: timeSec > 1e12 ? timeSec : timeSec * 1000,
          open,
          high,
          low,
          close,
          volume: Number.isFinite(volume) ? volume : 0,
        });
      }
    }
  } else if (payload && typeof payload === 'object') {
    const udf = payload as IndodaxUdfPayload;
    if (Array.isArray(udf.t) && Array.isArray(udf.o) && Array.isArray(udf.h) && Array.isArray(udf.l) && Array.isArray(udf.c)) {
      const len = udf.t.length;
      for (let i = 0; i < len; i++) {
        const timeSec = Number(udf.t[i]);
        const open = Number(udf.o[i]);
        const high = Number(udf.h[i]);
        const low = Number(udf.l[i]);
        const close = Number(udf.c[i]);
        const volume = Number(udf.v?.[i] ?? 0);
        if (
          Number.isFinite(timeSec) &&
          Number.isFinite(open) &&
          Number.isFinite(high) &&
          Number.isFinite(low) &&
          Number.isFinite(close)
        ) {
          rawCandles.push({
            timestamp: timeSec > 1e12 ? timeSec : timeSec * 1000,
            open,
            high,
            low,
            close,
            volume: Number.isFinite(volume) ? volume : 0,
          });
        }
      }
    }
  }

  // Sort and deduplicate by timestamp
  rawCandles.sort((a, b) => a.timestamp - b.timestamp);
  const deduped: Candle[] = [];
  for (const c of rawCandles) {
    if (deduped.length > 0 && deduped[deduped.length - 1].timestamp === c.timestamp) {
      deduped[deduped.length - 1] = c;
    } else {
      deduped.push(c);
    }
  }
  return deduped;
}

function extractBaseFromIdr(symbol: string): string {
  const upper = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return upper.endsWith('IDR') ? upper.slice(0, -3) : upper;
}

export async function fetchIndodaxKlines(
  symbol: string,
  timeframe: Timeframe,
): Promise<{ candles: Candle[]; source: 'indodax' | 'indodax_synthetic' }> {
  const cleanSymbol = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pairParam = cleanSymbol.toLowerCase();
  const tf = INDODAX_TF_MAP[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const fromSec = nowSec - LOOKBACK_DAYS_MAP[timeframe] * 86400;

  try {
    const url = `https://indodax.com/tradingview/history_v2?symbol=${encodeURIComponent(pairParam)}&tf=${encodeURIComponent(tf)}&from=${fromSec}&to=${nowSec}`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) {
      throw new Error(`Indodax history HTTP ${res.status}`);
    }
    const json: unknown = await res.json();
    const candles = normalizeIndodaxHistory(json);
    if (candles.length > 0) {
      return { candles, source: 'indodax' };
    }
  } catch {
    // Fall through to synthetic fallback (Binance USDT * live Indodax USDT/IDR)
  }

  // Option B: Synthetic fallback
  const base = extractBaseFromIdr(cleanSymbol);
  const [usdtCandles, usdtIdrRate] = await Promise.all([
    fetchBinanceKlines(`${base}USDT`, timeframe, 500),
    getUsdtIdrRate(),
  ]);

  const roundPrice = (val: number) => (val >= 100 ? Math.round(val) : Number(val.toFixed(2)));
  const syntheticCandles: Candle[] = usdtCandles.map((c) => ({
    timestamp: c.timestamp,
    open: roundPrice(c.open * usdtIdrRate),
    high: roundPrice(c.high * usdtIdrRate),
    low: roundPrice(c.low * usdtIdrRate),
    close: roundPrice(c.close * usdtIdrRate),
    volume: c.volume,
  }));

  return { candles: syntheticCandles, source: 'indodax_synthetic' };
}

export async function fetchIndodaxTickers(
  symbols: string[],
): Promise<Record<string, TickerQuote>> {
  const unique = Array.from(
    new Set(symbols.map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean)),
  );
  if (unique.length === 0) return {};

  const now = Date.now();
  const out: Record<string, TickerQuote> = {};
  const missing: string[] = [];
  let usdtIdrRate = FALLBACK_USDT_IDR_RATE;

  try {
    const summaries = await fetchIndodaxSummaries();
    const rate = Number(summaries.tickers?.usdt_idr?.last);
    if (Number.isFinite(rate) && rate > 1000) {
      usdtIdrRate = rate;
    }

    for (const sym of unique) {
      const base = extractBaseFromIdr(sym).toLowerCase();
      const tickerKey = `${base}_idr`;
      const prev24hKey = `${base}idr`;
      const ticker = summaries.tickers?.[tickerKey];
      const last = Number(ticker?.last);

      if (ticker && Number.isFinite(last) && last > 0) {
        const prev24h = Number(summaries.prices_24h?.[prev24hKey]);
        const hasPrev = Number.isFinite(prev24h) && prev24h > 0;
        const change = hasPrev ? last - prev24h : 0;
        const changePercent = hasPrev ? (change / prev24h) * 100 : 0;
        out[sym] = {
          symbol: sym,
          price: last,
          change,
          changePercent,
          updatedAt: now,
        };
      } else {
        missing.push(sym);
      }
    }
  } catch {
    missing.push(...unique);
  }

  // Synthetic fallback for IDR symbols not present on Indodax or if summary failed
  if (missing.length > 0) {
    const usdtSymbols = missing.map((sym) => `${extractBaseFromIdr(sym)}USDT`);
    const binanceQuotes = await fetchBinanceTickers(usdtSymbols);
    for (const sym of missing) {
      const usdtKey = `${extractBaseFromIdr(sym)}USDT`;
      const q = binanceQuotes[usdtKey];
      if (!q) continue;
      const price = q.price * usdtIdrRate;
      const change = q.change * usdtIdrRate;
      out[sym] = {
        symbol: sym,
        price: price >= 100 ? Math.round(price) : Number(price.toFixed(2)),
        change: Math.abs(price) >= 100 ? Math.round(change) : Number(change.toFixed(2)),
        changePercent: q.changePercent,
        updatedAt: now,
      };
    }
  }

  return out;
}
