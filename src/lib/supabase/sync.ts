import { getSupabaseClient, getTariganProfileId, isSupabaseConfigured } from './client';
import { exportAllDrawingsJson, importDrawingsJson } from '@/lib/storage/drawings';
import { useTerminalStore } from '@/store/useTerminalStore';
import type {
  BuddyMessage,
  ChartPaneConfig,
  IndicatorParams,
  LayoutType,
  PriceAlert,
  SavedDrawing,
  ThemeMode,
  TradePlanNote,
  WatchlistItem,
} from '@/types/market';

export interface CloudSyncResult {
  ok: boolean;
  configured: boolean;
  message: string;
  syncedAt?: number;
}

interface CloudTerminalRow {
  profile_id: string;
  theme: ThemeMode;
  layout: LayoutType;
  panes: ChartPaneConfig[];
  watchlist: WatchlistItem[];
  indicator_params: IndicatorParams;
  buddy_messages: BuddyMessage[];
  price_alerts?: PriceAlert[];
  trade_plans?: TradePlanNote[];
  updated_at: string;
}

interface CloudDrawingRow {
  id: string;
  profile_id: string;
  symbol: string;
  name: string;
  points: Array<{ timestamp?: number; value?: number }>;
  styles: Record<string, unknown> | null;
  updated_at: string;
}

export async function pushTerminalStateToCloud(): Promise<CloudSyncResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      configured: false,
      message: 'Supabase env vars belum diisi (mode local-first aktif).',
    };
  }

  const profileId = getTariganProfileId();
  const st = useTerminalStore.getState();

  const basePayload = {
    profile_id: profileId,
    theme: st.theme,
    layout: st.layout,
    panes: st.panes,
    watchlist: st.watchlist.map(({ symbol, displayName, assetType }) => ({
      symbol,
      displayName,
      assetType,
    })),
    indicator_params: st.indicatorParams,
    buddy_messages: st.buddyMessages.slice(-100),
    updated_at: new Date().toISOString(),
  };

  let { error } = await supabase.from('tarigan_terminal_state').upsert({
    ...basePayload,
    price_alerts: st.priceAlerts.slice(0, 50),
    trade_plans: st.tradePlans.slice(0, 100),
  });

  if (
    error &&
    (error.code === 'PGRST204' ||
      error.code === '42703' ||
      /price_alerts|trade_plans/i.test(error.message ?? ''))
  ) {
    const retry = await supabase.from('tarigan_terminal_state').upsert(basePayload);
    error = retry.error;
  }

  if (error) {
    return { ok: false, configured: true, message: error.message };
  }

  // Push all local drawings
  const backup = JSON.parse(exportAllDrawingsJson()) as {
    drawingsBySymbol: Record<string, SavedDrawing[]>;
  };
  const allDrawings: CloudDrawingRow[] = [];
  const nowIso = new Date().toISOString();

  for (const [symbol, items] of Object.entries(backup.drawingsBySymbol)) {
    for (const d of items) {
      allDrawings.push({
        id: d.id,
        profile_id: profileId,
        symbol: symbol.toUpperCase(),
        name: d.name,
        points: d.points,
        styles: d.styles ?? null,
        updated_at: nowIso,
      });
    }
  }

  if (allDrawings.length > 0) {
    const { error: drawErr } = await supabase
      .from('tarigan_drawings')
      .upsert(allDrawings, { onConflict: 'profile_id,id' });
    if (drawErr) {
      return { ok: false, configured: true, message: drawErr.message };
    }
  }

  return {
    ok: true,
    configured: true,
    message: `Tersinkron ke cloud (${allDrawings.length} gambar, ${st.buddyMessages.length} pesan Buddy).`,
    syncedAt: Date.now(),
  };
}

export async function pullTerminalStateFromCloud(): Promise<CloudSyncResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      configured: false,
      message: 'Supabase env vars belum diisi (mode local-first aktif).',
    };
  }

  const profileId = getTariganProfileId();

  const [stateRes, drawRes] = await Promise.all([
    supabase
      .from('tarigan_terminal_state')
      .select('*')
      .eq('profile_id', profileId)
      .maybeSingle(),
    supabase
      .from('tarigan_drawings')
      .select('*')
      .eq('profile_id', profileId),
  ]);

  if (stateRes.error) {
    return { ok: false, configured: true, message: stateRes.error.message };
  }
  if (drawRes.error) {
    return { ok: false, configured: true, message: drawRes.error.message };
  }

  const row = stateRes.data as CloudTerminalRow | null;
  if (row) {
    const st = useTerminalStore.getState();
    if (row.theme === 'dark' || row.theme === 'light') {
      st.setTheme(row.theme);
    }
    if (row.layout) {
      st.setLayout(row.layout);
    }
    if (Array.isArray(row.buddy_messages) && row.buddy_messages.length > 0) {
      // Merge unique messages by ID, keep chronological order
      const byId = new Map<string, BuddyMessage>();
      for (const m of st.buddyMessages) byId.set(m.id, m);
      for (const m of row.buddy_messages) byId.set(m.id, m);
      const merged = Array.from(byId.values()).sort((a, b) => a.timestamp - b.timestamp);
      st.setBuddyMessages(merged);
    }
    if (Array.isArray(row.watchlist) && row.watchlist.length > 0) {
      for (const item of row.watchlist) {
        if (item?.symbol && item?.assetType) {
          st.addWatchlistItem(item.symbol, item.assetType, item.displayName);
        }
      }
    }
    if (row.indicator_params && typeof row.indicator_params === 'object') {
      st.updateIndicatorParams(row.indicator_params);
    }
    if (Array.isArray(row.price_alerts) && row.price_alerts.length > 0) {
      const byId = new Map<string, PriceAlert>();
      for (const a of st.priceAlerts) byId.set(a.id, a);
      for (const a of row.price_alerts) byId.set(a.id, a);
      st.setPriceAlerts(
        Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt),
      );
    }
    if (Array.isArray(row.trade_plans) && row.trade_plans.length > 0) {
      const byId = new Map<string, TradePlanNote>();
      for (const p of st.tradePlans) byId.set(p.id, p);
      for (const p of row.trade_plans) byId.set(p.id, p);
      st.setTradePlans(
        Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt),
      );
    }
  }

  const cloudDrawings = (drawRes.data ?? []) as CloudDrawingRow[];
  if (cloudDrawings.length > 0) {
    const bySymbol: Record<string, SavedDrawing[]> = {};
    for (const d of cloudDrawings) {
      const sym = d.symbol.toUpperCase();
      if (!bySymbol[sym]) bySymbol[sym] = [];
      bySymbol[sym].push({
        id: d.id,
        symbol: sym,
        name: d.name,
        points: d.points,
        styles: d.styles ?? undefined,
      });
    }
    importDrawingsJson(
      JSON.stringify({
        version: 1,
        exportedAt: new Date().toISOString(),
        drawingsBySymbol: bySymbol,
      }),
      'merge',
    );
  }

  return {
    ok: true,
    configured: true,
    message: `Pull berhasil (${cloudDrawings.length} gambar dari cloud).`,
    syncedAt: Date.now(),
  };
}

export async function syncAllWithCloud(): Promise<CloudSyncResult> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      configured: false,
      message: 'Mode local-first. Isi env Supabase untuk sync PC ↔ HP.',
    };
  }
  const pulled = await pullTerminalStateFromCloud();
  if (!pulled.ok) return pulled;
  return pushTerminalStateToCloud();
}
