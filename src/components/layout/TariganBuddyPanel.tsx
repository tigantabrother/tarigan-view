'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Layers,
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
import type {
  BuddyMessage,
  MtfBias,
  MtfContextResponse,
  TickIndicatorSnapshot,
  Timeframe,
} from '@/types/market';

interface CliStatus {
  checked: boolean;
  available: boolean;
  authenticated: boolean;
  engine: 'antigravity-cli' | 'gemini-api' | 'none';
  message: string;
}

const QUICK_PROMPTS = [
  'Cek konfluensi MTF',
  'Bandingkan 1D vs 1W',
  'Analisis tick ini',
  'Level kunci & invalidasi',
];

function getBiasDotClass(bias: MtfBias): string {
  switch (bias) {
    case 'bullish':
      return 'bg-[var(--tv-up)]';
    case 'bearish':
      return 'bg-[var(--tv-down)]';
    case 'mixed':
      return 'bg-[var(--tv-gold)]';
    default:
      return 'bg-[var(--tv-muted)]';
  }
}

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
  const indicatorParams = useTerminalStore((s) => s.indicatorParams);
  const setPaneTimeframe = useTerminalStore((s) => s.setPaneTimeframe);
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
    engine: 'none',
    message: 'Checking Buddy engine...',
  });
  const [checkingCli, setCheckingCli] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'symbol'>('all');
  const [mtfData, setMtfData] = useState<MtfContextResponse | null>(null);
  const [mtfLoading, setMtfLoading] = useState(false);
  const [mtfExpanded, setMtfExpanded] = useState(true);
  const [mtfRefreshTick, setMtfRefreshTick] = useState(0);

  const bottomRef = useRef<HTMLDivElement>(null);
  const activePane = panes.find((p) => p.id === activePaneId) ?? panes[0];
  const indicatorConfigKey = useMemo(
    () =>
      JSON.stringify({
        ind: activePane?.indicators ?? null,
        params: indicatorParams,
      }),
    [activePane?.indicators, indicatorParams],
  );
  const isPinned =
    pinnedTick !== null &&
    activePane !== undefined &&
    pinnedTick.paneId === activePane.id &&
    pinnedTick.symbol === activePane.symbol &&
    pinnedTick.timeframe === activePane.timeframe;
  const pinnedTs = isPinned && pinnedTick ? pinnedTick.timestamp : null;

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
        const url = isMobileView ? '/api/buddy?mode=mobile' : '/api/buddy';
        const res = await fetch(url, { cache: 'no-store' });
        const data = (await res.json()) as {
          available: boolean;
          authenticated: boolean;
          engine?: 'antigravity-cli' | 'gemini-api' | 'none';
          message: string;
        };
        if (cancelled) return;
        setCliStatus({
          checked: true,
          available: Boolean(data.available),
          authenticated: Boolean(data.authenticated),
          engine: data.engine ?? (data.authenticated ? 'antigravity-cli' : 'none'),
          message: data.message ?? '',
        });
      } catch {
        if (cancelled) return;
        setCliStatus({
          checked: true,
          available: false,
          authenticated: false,
          engine: 'none',
          message: 'Unable to check Buddy engine status.',
        });
      }
    };
    void probe();
    return () => {
      cancelled = true;
    };
  }, [isMobileView]);

  useEffect(() => {
    if (!activePane?.symbol) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setMtfLoading(true);
      void fetch('/api/mtf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          symbol: activePane.symbol,
          assetType: activePane.assetType,
          primaryTimeframe: activePane.timeframe,
          indicators: activePane.indicators,
          indicatorParams,
          asOfTimestamp: pinnedTs,
        }),
      })
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as MtfContextResponse;
        })
        .then((data) => {
          if (data && !controller.signal.aborted) {
            setMtfData(data);
          }
        })
        .catch(() => {
          // Ignore abort / transient MTF errors
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setMtfLoading(false);
          }
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activePane?.symbol,
    activePane?.assetType,
    activePane?.timeframe,
    indicatorConfigKey,
    pinnedTs,
    mtfRefreshTick,
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const recheckCli = useCallback(async () => {
    setCheckingCli(true);
    try {
      const url = isMobileView ? '/api/buddy?mode=mobile' : '/api/buddy';
      const res = await fetch(url, { cache: 'no-store' });
      const data = (await res.json()) as {
        available: boolean;
        authenticated: boolean;
        engine?: 'antigravity-cli' | 'gemini-api' | 'none';
        message: string;
      };
      setCliStatus({
        checked: true,
        available: Boolean(data.available),
        authenticated: Boolean(data.authenticated),
        engine: data.engine ?? (data.authenticated ? 'antigravity-cli' : 'none'),
        message: data.message ?? '',
      });
    } catch {
      setCliStatus({
        checked: true,
        available: false,
        authenticated: false,
        engine: 'none',
        message: 'Unable to check Buddy engine status.',
      });
    } finally {
      setCheckingCli(false);
    }
  }, [isMobileView]);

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
          indicators: activePane?.indicators,
          indicatorParams,
          preferApi: isMobileView,
          question,
          history,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        answer?: string;
        durationMs?: number;
        mtfTimeframes?: Timeframe[];
        engine?: 'antigravity-cli' | 'gemini-api' | 'none';
        needsLogin?: boolean;
        cliCommand?: string;
        error?: string;
      };

      if (data.ok && data.answer) {
        setCliStatus((prev) => ({
          ...prev,
          checked: true,
          available: true,
          authenticated: true,
          engine: data.engine ?? prev.engine,
        }));
        addBuddyMessage(
          createBuddyMessage('a', {
            role: 'assistant',
            content: data.answer!,
            tickIso: snapshot.tickIso,
            symbol: snapshot.symbol,
            timeframe: snapshot.timeframe,
            mtfTimeframes: data.mtfTimeframes,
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
                  ? 'Checking...'
                  : cliStatus.authenticated
                    ? cliStatus.engine === 'gemini-api'
                      ? 'API ready'
                      : 'CLI ready'
                    : cliStatus.available
                      ? 'Login required'
                      : 'API key needed'}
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
        {/* CLI / API Status Notice Card */}
        {cliStatus.checked && !cliStatus.available && (
          <div className="rounded-xl border border-[var(--tv-border-strong)] bg-[var(--tv-bg)]/70 p-3.5 text-[12px]">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--tv-gold)]">
              <Terminal className="h-3.5 w-3.5" />
              Engine Cloud belum aktif
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--tv-muted)]">
              {cliStatus.message ||
                'Tambahkan TARIGAN_GEMINI_API_KEY di Vercel Environment Variables agar Tarigan Buddy aktif di mobile/cloud.'}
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

        {/* Multi-Timeframe Active-Indicator Matrix */}
        {activePane && (
          <div className="rounded-xl border border-[var(--tv-border)] bg-[var(--tv-bg)]/70">
            <div className="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                onClick={() => setMtfExpanded((v) => !v)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-[var(--tv-text)]"
              >
                {mtfExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--tv-muted)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--tv-muted)]" />
                )}
                <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--tv-gold)]" />
                <span className="truncate">
                  Multi-Timeframe ({mtfData?.timeframes.length ?? 0} TF)
                </span>
                {mtfLoading && (
                  <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-[var(--tv-muted)]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setMtfRefreshTick((n) => n + 1)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--tv-muted)] transition-colors hover:bg-[var(--tv-hover)] hover:text-[var(--tv-text)]"
                title="Refresh MTF active indicators"
                aria-label="Refresh MTF"
              >
                <RefreshCw className={`h-3 w-3 ${mtfLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {mtfExpanded && (
              <div className="border-t border-[var(--tv-border)] p-1.5">
                {!mtfData || mtfData.timeframes.length === 0 ? (
                  <div className="px-2 py-3 text-center text-[11px] text-[var(--tv-muted)]">
                    {mtfLoading
                      ? 'Menghitung indikator aktif di semua timeframe...'
                      : 'Data MTF belum tersedia.'}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {mtfData.timeframes.map((row) => {
                      const isCurrent = row.timeframe === activePane.timeframe;
                      const ind = row.activeIndicators;
                      const hasSignals =
                        Boolean(ind.stochRsi) ||
                        Boolean(ind.ao) ||
                        Boolean(ind.ema?.length) ||
                        Boolean(ind.volumeProfile) ||
                        Boolean(ind.vwap) ||
                        Boolean(ind.autoFib);
                      return (
                        <button
                          key={row.timeframe}
                          type="button"
                          onClick={() => setPaneTimeframe(activePane.id, row.timeframe)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                            isCurrent
                              ? 'border-[var(--tv-border-strong)] bg-[var(--tv-surface-elevated)]'
                              : 'border-transparent hover:border-[var(--tv-border)] hover:bg-[var(--tv-hover)]/60'
                          }`}
                          title={`Switch chart to ${row.timeframe}`}
                        >
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className={`h-2 w-2 rounded-full ${getBiasDotClass(row.bias)}`} />
                            <span
                              className={`w-7 font-mono text-[11px] font-semibold tabular-nums ${
                                isCurrent ? 'text-[var(--tv-gold)]' : 'text-[var(--tv-text)]'
                              }`}
                            >
                              {row.timeframe}
                            </span>
                          </div>

                          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1 font-mono text-[9.5px] tabular-nums">
                            {ind.stochRsi && (
                              <span
                                className={`rounded px-1 py-0.5 font-medium ${
                                  ind.stochRsi.zone === 'oversold'
                                    ? 'bg-[var(--tv-up)]/15 text-[var(--tv-up)]'
                                    : ind.stochRsi.zone === 'overbought'
                                      ? 'bg-[var(--tv-down)]/15 text-[var(--tv-down)]'
                                      : 'bg-[var(--tv-hover)] text-[var(--tv-text)]'
                                }`}
                              >
                                SR {Math.round(ind.stochRsi.k)}/{Math.round(ind.stochRsi.d)}
                                {ind.stochRsi.zone === 'oversold'
                                  ? ' OS'
                                  : ind.stochRsi.zone === 'overbought'
                                    ? ' OB'
                                    : ''}
                                {ind.stochRsi.crossover === 'bullish_cross'
                                  ? ' ↑X'
                                  : ind.stochRsi.crossover === 'bearish_cross'
                                    ? ' ↓X'
                                    : ''}
                              </span>
                            )}
                            {ind.ao && (
                              <span
                                className={`rounded px-1 py-0.5 font-medium ${
                                  ind.ao.color === 'green'
                                    ? 'bg-[var(--tv-up)]/12 text-[var(--tv-up)]'
                                    : 'bg-[var(--tv-down)]/12 text-[var(--tv-down)]'
                                }`}
                              >
                                AO {ind.ao.value > 0 ? '+' : ''}
                                {Math.abs(ind.ao.value) >= 100
                                  ? ind.ao.value.toFixed(0)
                                  : ind.ao.value.toFixed(1)}
                              </span>
                            )}
                            {ind.ema && ind.ema.length > 0 && (
                              <span
                                className={`rounded px-1 py-0.5 font-medium ${
                                  ind.ema.every((e) => e.closeRelation === 'above')
                                    ? 'bg-[var(--tv-up)]/12 text-[var(--tv-up)]'
                                    : ind.ema.every((e) => e.closeRelation === 'below')
                                      ? 'bg-[var(--tv-down)]/12 text-[var(--tv-down)]'
                                      : 'bg-[var(--tv-gold)]/12 text-[var(--tv-gold)]'
                                }`}
                              >
                                {ind.ema.every((e) => e.closeRelation === 'above')
                                  ? '>EMA'
                                  : ind.ema.every((e) => e.closeRelation === 'below')
                                    ? '<EMA'
                                    : '≈EMA'}
                              </span>
                            )}
                            {ind.volumeProfile && (
                              <span className="rounded bg-[var(--tv-gold)]/12 px-1 py-0.5 text-[var(--tv-gold)]">
                                {ind.volumeProfile.position === 'above_VAH'
                                  ? '>VAH'
                                  : ind.volumeProfile.position === 'below_VAL'
                                    ? '<VAL'
                                    : 'VA'}
                              </span>
                            )}
                            {ind.vwap && (
                              <span
                                className={`rounded px-1 py-0.5 ${
                                  ind.vwap.closeRelation === 'above'
                                    ? 'bg-[var(--tv-up)]/12 text-[var(--tv-up)]'
                                    : 'bg-[var(--tv-down)]/12 text-[var(--tv-down)]'
                                }`}
                              >
                                {ind.vwap.closeRelation === 'above' ? '>VWAP' : '<VWAP'}
                              </span>
                            )}
                            {!ind.stochRsi && !ind.ao && ind.autoFib?.nearestSupport && (
                              <span className="rounded bg-[var(--tv-hover)] px-1 py-0.5 text-[var(--tv-muted)]">
                                F:{ind.autoFib.nearestSupport.ratio}
                              </span>
                            )}
                            {!hasSignals && (
                              <span className="text-[var(--tv-muted)]">
                                {formatPrice(row.ohlcv.close, mtfData.assetType)}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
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
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] opacity-75">
                    <span>
                      {msg.symbol} · {msg.timeframe}
                      {msg.durationMs ? ` · ${(msg.durationMs / 1000).toFixed(1)}s` : ''}
                    </span>
                    {msg.mtfTimeframes && msg.mtfTimeframes.length > 1 && (
                      <span className="rounded-md border border-[var(--tv-gold)]/35 bg-[var(--tv-gold)]/12 px-1.5 py-0.5 text-[9px] font-semibold text-[var(--tv-gold)]">
                        MTF · {msg.mtfTimeframes.length} TF
                      </span>
                    )}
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
              Active indicators · MTF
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
