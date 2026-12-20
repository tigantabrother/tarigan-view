import type { Candle, ConnectionStatus, TickerQuote, Timeframe } from '@/types/market';

const BINANCE_REST_BASES = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
] as const;

const BINANCE_WS_BASES = [
  'wss://data-stream.binance.vision/ws',
  'wss://stream.binance.com:9443/ws',
] as const;

export const BINANCE_INTERVAL_MAP: Record<Timeframe, string> = {
  '5m': '5m',
  '15m': '15m',
  '1H': '1h',
  '4H': '4h',
  '1D': '1d',
  '1W': '1w',
  '1M': '1M',
};

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Binance HTTP ${res.status}: ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchBinanceKlines(
  symbol: string,
  timeframe: Timeframe,
  limit = 500,
): Promise<Candle[]> {
  const sym = symbol.trim().toUpperCase();
  const interval = BINANCE_INTERVAL_MAP[timeframe];
  let lastError: unknown = null;

  for (const base of BINANCE_REST_BASES) {
    const url = `${base}/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&limit=${limit}`;
    try {
      const raw = await fetchJsonWithTimeout<Array<Array<string | number>>>(url, 6000);
      if (!Array.isArray(raw)) {
        throw new Error('Unexpected Binance klines payload');
      }
      const candles: Candle[] = raw
        .map((row) => ({
          timestamp: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
        }))
        .filter(
          (c) =>
            Number.isFinite(c.timestamp) &&
            Number.isFinite(c.open) &&
            Number.isFinite(c.high) &&
            Number.isFinite(c.low) &&
            Number.isFinite(c.close),
        )
        .sort((a, b) => a.timestamp - b.timestamp);

      return candles;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to fetch Binance klines for ${sym}`);
}

interface BinanceTicker24h {
  symbol: string;
  lastPrice: string;
  priceChange: string;
  priceChangePercent: string;
}

function parseBinanceTicker(row: BinanceTicker24h, now: number): TickerQuote | null {
  const price = Number(row.lastPrice);
  const change = Number(row.priceChange);
  const changePercent = Number(row.priceChangePercent);
  if (!row.symbol || !Number.isFinite(price)) return null;
  return {
    symbol: row.symbol.toUpperCase(),
    price,
    change: Number.isFinite(change) ? change : 0,
    changePercent: Number.isFinite(changePercent) ? changePercent : 0,
    updatedAt: now,
  };
}

export async function fetchBinanceTickers(
  symbols: string[],
): Promise<Record<string, TickerQuote>> {
  const unique = Array.from(new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return {};

  const now = Date.now();
  const out: Record<string, TickerQuote> = {};
  const symbolsParam = encodeURIComponent(JSON.stringify(unique));

  for (const base of BINANCE_REST_BASES) {
    try {
      const rows = await fetchJsonWithTimeout<BinanceTicker24h[]>(
        `${base}/api/v3/ticker/24hr?symbols=${symbolsParam}`,
        6000,
      );
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const parsed = parseBinanceTicker(row, now);
          if (parsed) out[parsed.symbol] = parsed;
        }
        return out;
      }
    } catch {
      // Fall through to try next base or per-symbol fetch
    }
  }

  // Graceful per-symbol fallback in case one unknown symbol caused a batch 400
  const results = await Promise.allSettled(
    unique.map(async (sym) => {
      for (const base of BINANCE_REST_BASES) {
        try {
          const row = await fetchJsonWithTimeout<BinanceTicker24h>(
            `${base}/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`,
            5000,
          );
          return parseBinanceTicker(row, now);
        } catch {
          // Try next endpoint
        }
      }
      return null;
    }),
  );

  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) {
      out[r.value.symbol] = r.value;
    }
  }

  return out;
}

interface BinanceWsKlineMessage {
  k?: {
    t: number;
    o: string;
    h: string;
    l: string;
    c: string;
    v: string;
  };
}

export interface BinanceWsClientOptions {
  symbol: string;
  timeframe: Timeframe;
  onCandle: (candle: Candle) => void;
  onStatus: (status: ConnectionStatus) => void;
}

export class BinanceWsClient {
  private readonly symbol: string;
  private readonly interval: string;
  private readonly onCandle: (candle: Candle) => void;
  private readonly onStatus: (status: ConnectionStatus) => void;

  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private attempt = 0;
  private endpointIndex = 0;
  private closed = false;
  private everOpened = false;

  constructor(options: BinanceWsClientOptions) {
    this.symbol = options.symbol.trim().toLowerCase();
    this.interval = BINANCE_INTERVAL_MAP[options.timeframe];
    this.onCandle = options.onCandle;
    this.onStatus = options.onStatus;
  }

  public connect(): void {
    if (this.closed || typeof window === 'undefined') return;
    this.clearTimer();

    const base = BINANCE_WS_BASES[this.endpointIndex % BINANCE_WS_BASES.length];
    const url = `${base}/${this.symbol}@kline_${this.interval}`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;
      this.everOpened = false;

      socket.onopen = () => {
        if (this.closed) {
          socket.close();
          return;
        }
        this.everOpened = true;
        this.attempt = 0;
        this.onStatus('live');
      };

      socket.onmessage = (event) => {
        if (this.closed) return;
        try {
          const msg = JSON.parse(String(event.data)) as BinanceWsKlineMessage;
          const k = msg.k;
          if (!k) return;
          const candle: Candle = {
            timestamp: Number(k.t),
            open: Number(k.o),
            high: Number(k.h),
            low: Number(k.l),
            close: Number(k.c),
            volume: Number(k.v),
          };
          if (
            Number.isFinite(candle.timestamp) &&
            Number.isFinite(candle.open) &&
            Number.isFinite(candle.high) &&
            Number.isFinite(candle.low) &&
            Number.isFinite(candle.close)
          ) {
            this.onCandle(candle);
          }
        } catch {
          // Ignore malformed heartbeat/message frames
        }
      };

      socket.onerror = () => {
        if (this.closed) return;
        // Let onclose handle retry + endpoint rotation
      };

      socket.onclose = () => {
        this.ws = null;
        if (this.closed) return;
        if (!this.everOpened) {
          // Alternate endpoint when initial handshake fails (e.g. ISP block)
          this.endpointIndex = (this.endpointIndex + 1) % BINANCE_WS_BASES.length;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.endpointIndex = (this.endpointIndex + 1) % BINANCE_WS_BASES.length;
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    this.onStatus('reconnecting');
    const delay = Math.min(1000 * Math.pow(2, this.attempt), 30000);
    this.attempt += 1;
    this.clearTimer();
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private clearTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public close(): void {
    this.closed = true;
    this.clearTimer();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
