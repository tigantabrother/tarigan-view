'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Copy,
  Crosshair,
  RefreshCw,
  RotateCcw,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useTerminalStore } from '@/store/useTerminalStore';
import { TariganViewMark } from '@/components/brand/TariganViewLogo';
import { BuddyMarkdown } from '@/components/ui/BuddyMarkdown';
import {
  getLatestTickSnapshot,
  subscribeTickSnapshot,
} from '@/lib/buddy/tickBridge';
import { formatPrice } from '@/lib/format';
import type { BuddyMessage, TickIndicatorSnapshot } from '@/types/market';

interface CliStatus {
  checked: boolean;
  available: boolean;
  authenticated: boolean;
  message: string;
}

const QUICK_PROMPTS = [
  'Analisis tick ini',
  'Cek konfluensi indikator aktif',
  'Level kunci & invalidasi',
];

function createBuddyMessage(
  prefix: string,
  partial: Omit<BuddyMessage, 'id' | 'timestamp'>,
): BuddyMessage {
  const ts = Date.now();
  return {
    ...partial,
    id: `${prefix}-${ts}`,
    timestamp: ts,
  };
}

export interface TariganBuddyPanelProps {
  isMobileView?: boolean;
  embeddedInRightPanel?: boolean;
}

export function TariganBuddyPanel({
  isMobileView = false,
  embeddedInRightPanel = false,
}: TariganBuddyPanelProps) {
  const activePaneId = useTerminalStore((s) => s.activePaneId);
  const panes = useTerminalStore((s) => s.panes);
  const pickTickMode = useTerminalStore((s) => s.pickTickMode);
  const setPickTickMode = useTerminalStore((s) => s.setPickTickMode);
  const pinnedTick = useTerminalStore((s) => s.pinnedTick);
  const setPinnedTick = useTerminalStore((s) => s.setPinnedTick);
  const setMobileTab = useTerminalStore((s) => s.setMobileTab);
  const messages = useTerminalStore((s) => s.buddyMessages);
  const addBuddyMessage = useTerminalStore((s) => s.addBuddyMessage);
  const clearBuddyMessages = useTerminalStore((s) => s.clearBuddyMessages);

  const [snapshot, setSnapshot] = useState<TickIndicatorSnapshot | null>(() =>
    getLatestTickSnapshot(activePaneId),
  );
  const [cliStatus, setCliStatus] = useState<CliStatus>({
    checked: false,
    available: false,
    authenticated: false,
    message: 'Checking Antigravity CLI...',
  });
  const [checkingCli, setCheckingCli] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'symbol'>('all');

  const bottomRef = useRef<HTMLDivElement>(null);
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];

  useEffect(() => {
    const syncLatest = () => {
      setSnapshot(getLatestTickSnapshot(activePaneId));
    };
    const unsubscribe = subscribeTickSnapshot((paneId, nextSnap) => {
      if (paneId === activePaneId) {
        setSnapshot(nextSnap);
      }
    });
    const raf = requestAnimationFrame(syncLatest);
    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, [activePaneId]);

  useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      try {
        const res = await fetch('/api/buddy', { cache: 'no-store' });
        const data = (await res.json()) as {
          available: boolean;
          authenticated: boolean;
          message: string;
        };
        if (cancelled) return;
        setCliStatus({
          checked: true,
          available: Boolean(data.available),
          authenticated: Boolean(data.authenticated),
          message: data.message ?? '',
        });
      } catch {
        if (cancelled) return;
        setCliStatus({
          checked: true,
          available: false,
          authenticated: false,
          message: 'Unable to check CLI status.',
        });
      }
    };
    void probe();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const recheckCli = async () => {
    setCheckingCli(true);
    try {
      const res = await fetch('/api/buddy', { cache: 'no-store' });
      const data = (await res.json()) as {
        available: boolean;
        authenticated: boolean;
        message: string;
      };
      setCliStatus({
        checked: true,
        available: Boolean(data.available),
        authenticated: Boolean(data.authenticated),
        message: data.message ?? '',
      });
    } catch {
      setCliStatus({
        checked: true,
        available: false,
        authenticated: false,
        message: 'Unable to check CLI status.',
      });
    } finally {
      setCheckingCli(false);
    }
  };

  const handleCopyLoginCmd = async () => {
    try {
      await navigator.clipboard.writeText('agy login');
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSend = async (promptText?: string) => {
    const question = (promptText ?? input).trim();
    if (!question || sending) return;
    if (!snapshot) {
      addBuddyMessage(
        createBuddyMessage('err', {
          role: 'error',
          content: 'Chart data belum siap. Tunggu candle termuat terlebih dahulu.',
        }),
      );
      return;
    }

    const userMsg = createBuddyMessage('u', {
      role: 'user',
      content: question,
      tickIso: snapshot.tickIso,
      symbol: snapshot.symbol,
      timeframe: snapshot.timeframe,
    });

    const history = messages
      .filter((m): m is BuddyMessage & { role: 'user' | 'assistant' } => m.role === 'user' || m.role === 'assistant')
      .slice(-4)
      .map((m) => ({ role: m.role, content: m.content }));

    addBuddyMessage(userMsg);
    if (!promptText) setInput('');
    setSending(true);

    try {
      const res = await fetch('/api/buddy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          snapshot,
          question,
          history,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        answer?: string;
        durationMs?: number;
        needsLogin?: boolean;
        cliCommand?: string;
        error?: string;
      };

      if (data.ok && data.answer) {
        setCliStatus((prev) => ({ ...prev, checked: true, available: true, authenticated: true }));
        addBuddyMessage(
          createBuddyMessage('a', {
            role: 'assistant',
            content: data.answer!,
            tickIso: snapshot.tickIso,
            symbol: snapshot.symbol,
            timeframe: snapshot.timeframe,
            durationMs: data.durationMs,
          }),
        );
      } else {
        if (data.needsLogin) {
          setCliStatus((prev) => ({
            ...prev,
            checked: true,
            authenticated: false,
            message: data.error ?? 'Run `agy login` once in terminal.',
          }));
        }
        addBuddyMessage(
          createBuddyMessage('err', {
            role: 'error',
            content: data.error ?? 'Gagal menerima insight dari Antigravity CLI.',
            symbol: snapshot.symbol,
            timeframe: snapshot.timeframe,
            needsLogin: data.needsLogin,
            cliCommand: data.cliCommand,
          }),
        );
      }
    } catch (err) {
      addBuddyMessage(
        createBuddyMessage('err', {
          role: 'error',
          content: err instanceof Error ? err.message : 'Network error calling Tarigan Buddy.',
          symbol: snapshot.symbol,
          timeframe: snapshot.timeframe,
        }),
      );
    } finally {
      setSending(false);
    }
  };

  const formattedTickTime = snapshot
    ? new Date(snapshot.tickTimestamp).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

  const isPinned =
    pinnedTick !== null &&
    activePane !== undefined &&
    pinnedTick.paneId === activePane.id &&
    pinnedTick.symbol === activePane.symbol &&
    pinnedTick.timeframe === activePane.timeframe;

  const containerClass = embeddedInRightPanel
    ? 'flex h-full min-h-0 flex-1 flex-col bg-transparent text-[var(--tv-text)]'
    : isMobileView
      ? 'flex h-full min-h-0 w-full flex-col bg-[var(--tv-bg)] text-[var(--tv-text)]'
      : 'tv-panel flex h-full min-h-0 w-[324px] shrink-0 flex-col bg-[var(--tv-sidebar)] text-[var(--tv-text)]';

  const act = snapshot?.activeIndicators;
  const visibleMessages =
    historyFilter === 'symbol' && activePane
      ? messages.filter((m) => m.symbol === activePane.symbol)
      : messages;

  return (
    <aside aria-label="Tarigan Buddy" className={containerClass}>
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--tv-border)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <TariganViewMark badge size={28} />
          <div className="min-w-0">
            <h2 className="font-serif-editorial whitespace-nowrap text-[14px] font-semibold leading-tight">
              Tarigan Buddy
            </h2>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  !cliStatus.checked
                    ? 'bg-[var(--tv-muted)]'
                    : cliStatus.authenticated
                      ? 'bg-[var(--tv-up)]'
                      : 'bg-[var(--tv-gold)]'
                }`}
              />
              <span
                className={
                  !cliStatus.checked
                    ? 'text-[var(--tv-muted)]'
                    : cliStatus.authenticated
                      ? 'text-[var(--tv-up)]'
                      : 'text-[var(--tv-gold)]'
                }
              >
                {!cliStatus.checked
                  ? 'Checking CLI...'
                  : cliStatus.authenticated
                    ? 'CLI ready'
                    : cliStatus.available
                      ? 'Login required'
                      : 'Local PC only'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span
            className="rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/80 px-1.5 py-1 font-mono text-[9.5px] font-semibold whitespace-nowrap text-[var(--tv-gold)]"
            title="Locked model: gemini-helium-medium (effort: medium)"
          >
            Helium·Med
          </span>
          <button
            type="button"
            onClick={() => void recheckCli()}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70 text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
            title="Recheck Antigravity CLI"
            aria-label="Recheck CLI"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingCli ? 'animate-spin' : ''}`} />
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() =>
                clearBuddyMessages(
                  historyFilter === 'symbol' ? activePane?.symbol : undefined,
                )
              }
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70 text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-down)]/15 hover:text-[var(--tv-down)]"
              title={
                historyFilter === 'symbol'
                  ? `Clear ${activePane?.symbol} history`
                  : 'Clear all chat history'
              }
              aria-label="Clear chat"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-3.5 overflow-y-auto p-3.5">
        {/* CLI Status Notice Card */}
        {cliStatus.checked && !cliStatus.available && (
          <div className="rounded-xl border border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/70 p-3.5 text-[12px]">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--tv-gold)]">
              <Terminal className="h-3.5 w-3.5" />
              Mode Cloud (Readout Live)
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--tv-muted)]">
              {cliStatus.message ||
                'Antigravity CLI hanya berjalan di PC lokal. Buka lewat desktop atau Wi-Fi LAN untuk chat Buddy — riwayat chat & indikator tetap tersinkron.'}
            </p>
          </div>
        )}

        {cliStatus.checked && cliStatus.available && !cliStatus.authenticated && (
          <div className="rounded-xl border border-[var(--tv-gold)]/35 bg-[var(--tv-gold)]/10 p-3.5 text-[12px]">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--tv-gold)]">
              <Terminal className="h-3.5 w-3.5" />
              CLI belum login
            </div>
            <p className="mb-2.5 text-[11px] leading-relaxed text-[var(--tv-muted)]">
              Jalankan sekali di terminal lalu klik Recheck. Readout indikator di bawah tetap live.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--tv-text)]">
                agy login
              </code>
              <button
                type="button"
                onClick={() => void handleCopyLoginCmd()}
                className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] px-2.5 text-[11px] font-medium transition-colors hover:bg-[var(--tv-hover)]"
              >
                {copiedCmd ? <Check className="h-3.5 w-3.5 text-[var(--tv-up)]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCmd ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {/* Target Tick Card */}
        <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/80 p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-serif-editorial text-[14px] font-semibold">
                {snapshot ? `${snapshot.symbol} · ${snapshot.timeframe}` : activePane?.symbol ?? '—'}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--tv-muted)] tabular-nums">
                {isPinned ? 'Pinned · ' : 'Latest · '}
                {formattedTickTime}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPickTickMode(!pickTickMode);
                  if (isMobileView) setMobileTab('chart');
                }}
                className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  pickTickMode
                    ? 'border-[var(--tv-gold)] bg-[var(--tv-gold)]/20 text-[var(--tv-gold)]'
                    : 'border-[var(--tv-border-strong)] bg-[var(--tv-surface)] text-[var(--tv-text)] hover:bg-[var(--tv-hover)]'
                }`}
                title="Klik salah satu candle di chart"
              >
                <Crosshair className="h-3.5 w-3.5" />
                Pick tick
              </button>
              {isPinned && (
                <button
                  type="button"
                  onClick={() => setPinnedTick(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tv-border-strong)] bg-[var(--tv-surface)] text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
                  title="Kembali ke candle terbaru"
                  aria-label="Reset to latest tick"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {snapshot && (
            <div className="grid grid-cols-4 gap-2 border-t border-[var(--tv-border)] pt-2.5 font-mono text-[11px] tabular-nums">
              <div>
                <div className="text-[9px] text-[var(--tv-muted)]">O</div>
                <div className="font-medium">{formatPrice(snapshot.ohlcv.open, snapshot.assetType)}</div>
              </div>
              <div>
                <div className="text-[9px] text-[var(--tv-muted)]">H</div>
                <div className="font-medium">{formatPrice(snapshot.ohlcv.high, snapshot.assetType)}</div>
              </div>
              <div>
                <div className="text-[9px] text-[var(--tv-muted)]">L</div>
                <div className="font-medium">{formatPrice(snapshot.ohlcv.low, snapshot.assetType)}</div>
              </div>
              <div>
                <div className="text-[9px] text-[var(--tv-muted)]">C</div>
                <div
                  className={`font-semibold ${
                    snapshot.ohlcv.close >= snapshot.ohlcv.open
                      ? 'text-[var(--tv-up)]'
                      : 'text-[var(--tv-down)]'
                  }`}
                >
                  {formatPrice(snapshot.ohlcv.close, snapshot.assetType)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Active-Only Indicator Snapshot Cards */}
        {snapshot && (
          <div>
            <div className="mb-2 flex items-center justify-between px-0.5 text-[11px]">
              <span className="font-semibold text-[var(--tv-muted)]">
                Active indicators only ({snapshot.activeIndicatorNames.length})
              </span>
            </div>

            {snapshot.activeIndicatorNames.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--tv-border-strong)] p-4 text-center text-[12px] text-[var(--tv-muted)]">
                Tidak ada indikator aktif di chart ini.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums">
                {act?.ao && (
                  <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                    <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      AO ({act.ao.fast},{act.ao.slow})
                    </div>
                    <div
                      className={`mt-1 text-[13px] font-semibold ${
                        act.ao.color === 'green' ? 'text-[var(--tv-up)]' : 'text-[var(--tv-down)]'
                      }`}
                    >
                      {act.ao.value}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--tv-muted)]">
                      {act.ao.aboveZero ? '> 0' : '< 0'} · {act.ao.color}
                    </div>
                  </div>
                )}

                {act?.stochRsi && (
                  <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                    <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      Stoch RSI
                    </div>
                    <div className="mt-1 text-[13px] font-semibold">
                      <span className="text-[var(--tv-info)]">{act.stochRsi.k}</span>
                      <span className="mx-1 text-[var(--tv-muted)]">/</span>
                      <span className="text-[var(--tv-gold)]">{act.stochRsi.d}</span>
                    </div>
                    <div className="mt-0.5 text-[10px] capitalize text-[var(--tv-muted)]">
                      {act.stochRsi.zone}
                      {act.stochRsi.crossover !== 'none'
                        ? ` · ${act.stochRsi.crossover === 'bullish_cross' ? 'bull X' : 'bear X'}`
                        : ''}
                    </div>
                  </div>
                )}

                {act?.volumeProfile && (
                  <div className="col-span-2 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-3">
                    <div className="mb-1.5 flex items-center justify-between font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      <span>Volume Profile (VRVP)</span>
                      <span className="rounded-md bg-[var(--tv-gold)]/15 px-1.5 py-0.5 font-semibold text-[var(--tv-gold)]">
                        {act.volumeProfile.position.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div>
                        <div className="text-[9px] text-[var(--tv-muted)]">VAL</div>
                        <div className="font-medium">{formatPrice(act.volumeProfile.val, snapshot.assetType)}</div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[var(--tv-gold)]">POC</div>
                        <div className="font-semibold text-[var(--tv-gold)]">
                          {formatPrice(act.volumeProfile.poc, snapshot.assetType)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] text-[var(--tv-muted)]">VAH</div>
                        <div className="font-medium">{formatPrice(act.volumeProfile.vah, snapshot.assetType)}</div>
                      </div>
                    </div>
                  </div>
                )}

                {act?.autoFib && (
                  <div className="col-span-2 rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-3">
                    <div className="mb-1 font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      Auto Fib ({act.autoFib.lookbackBars} bars)
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-[11px]">
                      <span>
                        S:{' '}
                        {act.autoFib.nearestSupport
                          ? `${act.autoFib.nearestSupport.ratio} (${formatPrice(act.autoFib.nearestSupport.price, snapshot.assetType)})`
                          : '—'}
                      </span>
                      <span>
                        R:{' '}
                        {act.autoFib.nearestResistance
                          ? `${act.autoFib.nearestResistance.ratio} (${formatPrice(act.autoFib.nearestResistance.price, snapshot.assetType)})`
                          : '—'}
                      </span>
                    </div>
                  </div>
                )}

                {act?.ema &&
                  act.ema.map((e) => (
                    <div
                      key={e.period}
                      className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5"
                    >
                      <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                        EMA {e.period}
                      </div>
                      <div className="mt-1 text-[12px] font-semibold">
                        {formatPrice(e.value, snapshot.assetType)}
                      </div>
                      <div
                        className={`mt-0.5 text-[10px] ${
                          e.closeRelation === 'above' ? 'text-[var(--tv-up)]' : 'text-[var(--tv-down)]'
                        }`}
                      >
                        Price {e.closeRelation} ({e.distancePct > 0 ? '+' : ''}
                        {e.distancePct}%)
                      </div>
                    </div>
                  ))}

                {act?.vwap && (
                  <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                    <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">VWAP</div>
                    <div className="mt-1 text-[12px] font-semibold text-[var(--tv-gold)]">
                      {formatPrice(act.vwap.value, snapshot.assetType)}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--tv-muted)]">
                      {act.vwap.closeRelation} ({act.vwap.distancePct > 0 ? '+' : ''}
                      {act.vwap.distancePct}%)
                    </div>
                  </div>
                )}

                {act?.highLowMarker && (
                  <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                    <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      Visible H/L
                    </div>
                    <div className="mt-1 text-[11px]">
                      H {formatPrice(act.highLowMarker.visibleHigh, snapshot.assetType)}
                    </div>
                    <div className="mt-0.5 text-[11px]">
                      L {formatPrice(act.highLowMarker.visibleLow, snapshot.assetType)}
                    </div>
                  </div>
                )}

                {act?.volume && (
                  <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/65 p-2.5">
                    <div className="font-sans text-[10px] font-medium text-[var(--tv-muted)]">
                      Volume
                    </div>
                    <div className="mt-1 text-[13px] font-semibold">
                      {act.volume.ratio !== null ? `${act.volume.ratio}× avg` : act.volume.value}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--tv-muted)]">vs SMA20</div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={sending}
              onClick={() => void handleSend(qp)}
              className="rounded-full border border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/70 px-3 py-1.5 text-[11px] font-medium text-[var(--tv-text)] transition-colors hover:bg-[var(--tv-surface-elevated)] disabled:opacity-50"
            >
              {qp}
            </button>
          ))}
        </div>

        {/* Conversation History Filter + Thread */}
        {messages.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] font-semibold text-[var(--tv-muted)]">
              History ({messages.length})
            </span>
            <div className="inline-flex rounded-lg border border-[var(--tv-border)] bg-[var(--tv-bg)] p-0.5 text-[10px] font-semibold">
              <button
                type="button"
                onClick={() => setHistoryFilter('all')}
                className={`rounded-md px-2 py-0.5 transition-colors ${
                  historyFilter === 'all'
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
                    : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setHistoryFilter('symbol')}
                className={`rounded-md px-2 py-0.5 transition-colors ${
                  historyFilter === 'symbol'
                    ? 'bg-[var(--tv-active-bg)] text-[var(--tv-active-fg)]'
                    : 'text-[var(--tv-muted)] hover:text-[var(--tv-text)]'
                }`}
              >
                {activePane?.symbol ?? 'Symbol'}
              </button>
            </div>
          </div>
        )}

        {/* Conversation Thread or Welcome Card */}
        {visibleMessages.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-dashed border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/45 px-4 py-5 text-center">
            <TariganViewMark badge size={40} />
            <div className="font-serif-editorial text-[14px] font-semibold">
              {historyFilter === 'symbol' && messages.length > 0
                ? `Belum ada convo untuk ${activePane?.symbol}`
                : 'Mejuah-juah, siap baca tick ini.'}
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--tv-muted)]">
              Riwayat convo tersimpan otomatis di browser. Insight via{' '}
              <span className="font-mono text-[var(--tv-gold)]">gemini-helium-medium</span> hanya membaca indikator aktif.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 pt-0.5">
            {visibleMessages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl border p-3.5 text-[12px] leading-relaxed ${
                  msg.role === 'user'
                    ? 'ml-5 border-[var(--tv-cta-border)] bg-[var(--tv-cta)] text-[var(--tv-cta-fg)]'
                    : msg.role === 'error'
                      ? 'border-[var(--tv-down)]/40 bg-[var(--tv-down)]/10 text-[var(--tv-down)]'
                      : 'border-[var(--tv-border)] bg-[var(--tv-bg)]/85 text-[var(--tv-text)]'
                }`}
              >
                {msg.role === 'assistant' ? (
                  <BuddyMarkdown content={msg.content} />
                ) : (
                  <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                )}
                {msg.symbol && msg.role !== 'error' && (
                  <div className="mt-2 font-mono text-[10px] opacity-70">
                    {msg.symbol} · {msg.timeframe}
                    {msg.durationMs ? ` · ${(msg.durationMs / 1000).toFixed(1)}s` : ''}
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/85 p-3.5 text-[12px] text-[var(--tv-muted)]">
                <RefreshCw className="h-4 w-4 animate-spin text-[var(--tv-accent)]" />
                Menganalisis indikator aktif via Helium Medium...
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Sera-inspired Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="shrink-0 border-t border-[var(--tv-border)] p-3"
      >
        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--tv-border-strong)] bg-[var(--tv-bg)] p-3 transition-colors focus-within:border-[var(--tv-accent)]">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder="Ask Tarigan Buddy about active indicators on this tick..."
            className="w-full resize-none bg-transparent text-[12px] leading-relaxed text-[var(--tv-text)] outline-none placeholder:text-[var(--tv-muted)]"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-[var(--tv-muted)]">
              Active indicators only
            </span>
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-8 items-center gap-1.5 rounded-xl border border-[var(--tv-cta-border)] bg-[var(--tv-cta)] px-3.5 text-[12px] font-semibold text-[var(--tv-cta-fg)] transition-colors hover:bg-[var(--tv-cta-hover)] disabled:opacity-45"
            >
              Send
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
