import type { SavedDrawing } from '@/types/market';

const STORAGE_PREFIX = 'tariganview-drawings-v1:';
const INDEX_KEY = 'tariganview-drawings-symbols-v1';

type ChangeListener = (symbol: string) => void;
const listeners = new Set<ChangeListener>();

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function normalizeKey(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function notifyChange(symbol: string): void {
  const key = normalizeKey(symbol);
  for (const cb of listeners) {
    try {
      cb(key);
    } catch {
      // Isolate listener errors
    }
  }
}

export function subscribeDrawingsChange(cb: ChangeListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function readSymbolIndex(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeSymbolIndex(symbols: string[]): void {
  if (!isBrowser()) return;
  try {
    const unique = Array.from(new Set(symbols.map(normalizeKey))).sort();
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDrawings(symbol: string): SavedDrawing[] {
  if (!isBrowser()) return [];
  const key = normalizeKey(symbol);
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDrawing =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.points),
    );
  } catch {
    return [];
  }
}

function writeDrawings(symbol: string, drawings: SavedDrawing[]): void {
  if (!isBrowser()) return;
  const key = normalizeKey(symbol);
  try {
    if (drawings.length === 0) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      writeSymbolIndex(readSymbolIndex().filter((s) => s !== key));
    } else {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(drawings));
      writeSymbolIndex([...readSymbolIndex(), key]);
    }
    notifyChange(key);
  } catch {
    // Ignore storage quota errors
  }
}

export function saveDrawing(drawing: SavedDrawing): void {
  const key = normalizeKey(drawing.symbol);
  const existing = loadDrawings(key);
  const sanitized: SavedDrawing = {
    id: drawing.id,
    symbol: key,
    name: drawing.name,
    points: drawing.points.map((p) => ({
      timestamp: typeof p.timestamp === 'number' ? p.timestamp : undefined,
      value: typeof p.value === 'number' ? p.value : undefined,
    })),
    styles: drawing.styles,
  };
  const idx = existing.findIndex((d) => d.id === sanitized.id);
  if (idx >= 0) {
    existing[idx] = sanitized;
  } else {
    existing.push(sanitized);
  }
  writeDrawings(key, existing);
}

export function deleteDrawing(symbol: string, id: string): void {
  const key = normalizeKey(symbol);
  const existing = loadDrawings(key);
  const next = existing.filter((d) => d.id !== id);
  writeDrawings(key, next);
}

export function clearDrawings(symbol: string): void {
  writeDrawings(symbol, []);
}

export interface DrawingsBackupPayload {
  version: 1;
  exportedAt: string;
  drawingsBySymbol: Record<string, SavedDrawing[]>;
}

export function exportAllDrawingsJson(): string {
  const drawingsBySymbol: Record<string, SavedDrawing[]> = {};
  if (isBrowser()) {
    const symbols = new Set(readSymbolIndex());
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        symbols.add(normalizeKey(k.slice(STORAGE_PREFIX.length)));
      }
    }
    for (const sym of symbols) {
      const list = loadDrawings(sym);
      if (list.length > 0) {
        drawingsBySymbol[sym] = list;
      }
    }
  }
  const payload: DrawingsBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    drawingsBySymbol,
  };
  return JSON.stringify(payload, null, 2);
}

export function importDrawingsJson(
  jsonText: string,
  mode: 'merge' | 'replace' = 'merge',
): { count: number; symbols: number } {
  if (!isBrowser()) return { count: 0, symbols: 0 };
  const parsed = JSON.parse(jsonText) as Partial<DrawingsBackupPayload>;
  const map = parsed?.drawingsBySymbol;
  if (!map || typeof map !== 'object') {
    throw new Error('Invalid backup format: missing drawingsBySymbol map');
  }

  if (mode === 'replace') {
    for (const sym of readSymbolIndex()) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${sym}`);
    }
    writeSymbolIndex([]);
  }

  let totalCount = 0;
  let totalSymbols = 0;

  for (const [rawSym, items] of Object.entries(map)) {
    if (!Array.isArray(items)) continue;
    const sym = normalizeKey(rawSym);
    const validItems = items.filter(
      (item): item is SavedDrawing =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.points),
    );
    if (validItems.length === 0) continue;

    if (mode === 'merge') {
      const current = loadDrawings(sym);
      const byId = new Map<string, SavedDrawing>();
      for (const d of current) byId.set(d.id, d);
      for (const d of validItems) {
        byId.set(d.id, {
          id: d.id,
          symbol: sym,
          name: d.name,
          points: d.points.map((p) => ({
            timestamp: typeof p.timestamp === 'number' ? p.timestamp : undefined,
            value: typeof p.value === 'number' ? p.value : undefined,
          })),
          styles: d.styles,
        });
      }
      writeDrawings(sym, Array.from(byId.values()));
    } else {
      writeDrawings(
        sym,
        validItems.map((d) => ({
          id: d.id,
          symbol: sym,
          name: d.name,
          points: d.points.map((p) => ({
            timestamp: typeof p.timestamp === 'number' ? p.timestamp : undefined,
            value: typeof p.value === 'number' ? p.value : undefined,
          })),
          styles: d.styles,
        })),
      );
    }

    totalCount += validItems.length;
    totalSymbols += 1;
  }

  return { count: totalCount, symbols: totalSymbols };
}
