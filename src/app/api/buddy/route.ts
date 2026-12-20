import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ChartPaneIndicators,
  IndicatorParams,
  MtfContextResponse,
  TickIndicatorSnapshot,
} from '@/types/market';
import { computeMtfContext } from '@/lib/buddy/computeMtfContext';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUDDY_MODEL = 'gemini-helium-medium';
const BUDDY_EFFORT = 'medium';
const GEMINI_API_MODELS = ['gemini-4-helium', 'gemini-helium'] as const;

function getGeminiApiKey(): string {
  return (process.env.TARIGAN_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiPart[];
    };
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

async function callGeminiBuddyApi(
  prompt: string,
  apiKey: string,
): Promise<{ ok: true; answer: string; usedModel: string } | { ok: false; error: string }> {
  let lastError = 'Gemini API gagal merespons.';

  for (const model of GEMINI_API_MODELS) {
    let useThinkingConfig = true;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const generationConfig: Record<string, unknown> = {
          temperature: 0.3,
        };
        if (useThinkingConfig) {
          generationConfig.thinkingConfig = { thinkingLevel: 'MEDIUM' };
        }

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig,
            }),
            signal: controller.signal,
            cache: 'no-store',
          },
        );
        clearTimeout(timer);

        const textRaw = await res.text();
        let json: GeminiResponse | null = null;
        try {
          json = JSON.parse(textRaw) as GeminiResponse;
        } catch {
          json = null;
        }

        if (!res.ok) {
          const msg = json?.error?.message || `HTTP ${res.status}`;
          lastError = `${model}: ${msg}`;

          if (res.status === 400 && useThinkingConfig && /thinking/i.test(msg)) {
            useThinkingConfig = false;
            continue;
          }
          if ((res.status === 503 || res.status === 429) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 900));
            continue;
          }
          break;
        }

        const parts = json?.candidates?.[0]?.content?.parts ?? [];
        const answer = parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text ?? '')
          .join('')
          .trim();

        if (answer.length > 0) {
          return { ok: true, answer, usedModel: model };
        }
        lastError = `${model}: respons kosong dari Gemini API.`;
        break;
      } catch (err) {
        clearTimeout(timer);
        lastError =
          err instanceof Error && err.name === 'AbortError'
            ? `${model}: timeout setelah 45 detik.`
            : `${model}: ${err instanceof Error ? err.message : 'network error'}`;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
          continue;
        }
        break;
      }
    }
  }

  return { ok: false, error: `Tarigan Buddy API gagal (${lastError}).` };
}

function resolveAgyBinary(): string {
  const fromEnv = process.env.AGY_BIN?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const localAppData = process.env.LOCALAPPDATA ?? '';
  if (localAppData) {
    const candidate = path.join(localAppData, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(candidate)) return candidate;
  }

  const home = os.homedir();
  if (home) {
    const winCandidate = path.join(home, 'AppData', 'Local', 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(winCandidate)) return winCandidate;
  }

  return 'agy';
}

function isAuthErrorText(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('authentication required') ||
    lower.includes('please sign in') ||
    lower.includes('launch the cli without arguments to sign in')
  );
}

export async function GET(request: NextRequest) {
  const preferApi = request.nextUrl.searchParams.get('mode') === 'mobile';
  const apiKey = getGeminiApiKey();

  if (process.env.VERCEL === '1') {
    if (apiKey) {
      return NextResponse.json(
        {
          available: true,
          authenticated: true,
          engine: 'gemini-api',
          binaryPath: 'gemini-api',
          model: BUDDY_MODEL,
          effort: BUDDY_EFFORT,
          message: 'Gemini API ready (Helium Medium)',
        },
        { status: 200 },
      );
    }
    return NextResponse.json(
      {
        available: false,
        authenticated: false,
        engine: 'none',
        binaryPath: 'vercel-cloud',
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        message:
          'Tambahkan TARIGAN_GEMINI_API_KEY di Vercel Environment Variables agar Tarigan Buddy aktif di mobile/cloud.',
      },
      { status: 200 },
    );
  }

  if (preferApi && apiKey) {
    return NextResponse.json(
      {
        available: true,
        authenticated: true,
        engine: 'gemini-api',
        binaryPath: 'gemini-api',
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        message: 'Gemini API ready (Helium Medium)',
      },
      { status: 200 },
    );
  }

  const binaryPath = resolveAgyBinary();

  return new Promise<NextResponse>((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (payload: {
      available: boolean;
      authenticated: boolean;
      engine: 'antigravity-cli' | 'gemini-api' | 'none';
      binaryPath: string;
      model: string;
      effort: string;
      message: string;
    }) => {
      if (settled) return;
      settled = true;
      resolve(NextResponse.json(payload, { status: 200 }));
    };

    try {
      const child = spawn(/*turbopackIgnore: true*/ binaryPath, ['login', '--status'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Ignore kill error
        }
        if (apiKey) {
          finish({
            available: true,
            authenticated: true,
            engine: 'gemini-api',
            binaryPath: 'gemini-api',
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Gemini API fallback ready (Helium Medium)',
          });
          return;
        }
        finish({
          available: true,
          authenticated: false,
          engine: 'none',
          binaryPath,
          model: BUDDY_MODEL,
          effort: BUDDY_EFFORT,
          message: 'Timed out checking Antigravity CLI status.',
        });
      }, 5000);

      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });

      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (apiKey) {
          finish({
            available: true,
            authenticated: true,
            engine: 'gemini-api',
            binaryPath: 'gemini-api',
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Gemini API fallback ready (Helium Medium)',
          });
          return;
        }
        finish({
          available: false,
          authenticated: false,
          engine: 'none',
          binaryPath,
          model: BUDDY_MODEL,
          effort: BUDDY_EFFORT,
          message: `Antigravity CLI not found (${err.message}).`,
        });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const combined = `${stdout}\n${stderr}`.trim();
        if (code === 0 && !isAuthErrorText(combined)) {
          finish({
            available: true,
            authenticated: true,
            engine: 'antigravity-cli',
            binaryPath,
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Antigravity CLI ready (Helium Medium)',
          });
        } else if (apiKey) {
          finish({
            available: true,
            authenticated: true,
            engine: 'gemini-api',
            binaryPath: 'gemini-api',
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Gemini API fallback ready (Helium Medium)',
          });
        } else {
          finish({
            available: true,
            authenticated: false,
            engine: 'none',
            binaryPath,
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Run `agy login` in terminal once to connect Tarigan Buddy.',
          });
        }
      });
    } catch (err) {
      if (apiKey) {
        finish({
          available: true,
          authenticated: true,
          engine: 'gemini-api',
          binaryPath: 'gemini-api',
          model: BUDDY_MODEL,
          effort: BUDDY_EFFORT,
          message: 'Gemini API fallback ready (Helium Medium)',
        });
        return;
      }
      finish({
        available: false,
        authenticated: false,
        engine: 'none',
        binaryPath,
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        message: err instanceof Error ? err.message : 'Unable to launch Antigravity CLI.',
      });
    }
  });
}

interface BuddyRequestBody {
  snapshot?: TickIndicatorSnapshot;
  indicators?: Partial<ChartPaneIndicators>;
  indicatorParams?: Partial<IndicatorParams>;
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  preferApi?: boolean;
}

const DEFAULT_PARAMS_FALLBACK: IndicatorParams = {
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

function deriveIndicatorsFromSnapshot(
  snapshot: TickIndicatorSnapshot,
  provided?: Partial<ChartPaneIndicators>,
): ChartPaneIndicators {
  if (provided) {
    return {
      ao: Boolean(provided.ao),
      stochRsi: Boolean(provided.stochRsi),
      autoFib: Boolean(provided.autoFib),
      highLowMarker: Boolean(provided.highLowMarker),
      volumeProfile: Boolean(provided.volumeProfile),
      vwap: Boolean(provided.vwap),
      volume: Boolean(provided.volume),
      ema: Array.isArray(provided.ema)
        ? provided.ema.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
        : [],
    };
  }
  const act = snapshot.activeIndicators;
  return {
    ao: Boolean(act.ao),
    stochRsi: Boolean(act.stochRsi),
    autoFib: Boolean(act.autoFib),
    highLowMarker: Boolean(act.highLowMarker),
    volumeProfile: Boolean(act.volumeProfile),
    vwap: Boolean(act.vwap),
    volume: Boolean(act.volume),
    ema: Array.isArray(act.ema) ? act.ema.map((e) => e.period) : [],
  };
}

function buildStrictPrompt(
  snapshot: TickIndicatorSnapshot,
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  mtf: MtfContextResponse | null,
): string {
  const recentHistory = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'USER' : 'BUDDY'}: ${m.content.slice(0, 600)}`)
    .join('\n');

  const mtfMap: Record<
    string,
    {
      close: number;
      barChangePct: number | null;
      bias: string;
      activeIndicators: TickIndicatorSnapshot['activeIndicators'];
    }
  > = {};

  if (mtf) {
    for (const row of mtf.timeframes) {
      const compactActive: TickIndicatorSnapshot['activeIndicators'] = {
        ...row.activeIndicators,
      };
      if (row.timeframe !== snapshot.timeframe && compactActive.autoFib) {
        compactActive.autoFib = {
          ...compactActive.autoFib,
          levels: [],
        };
      }
      mtfMap[row.timeframe] = {
        close: row.ohlcv.close,
        barChangePct: row.barChangePct,
        bias: row.bias,
        activeIndicators: compactActive,
      };
    }
  }

  return [
    'Kamu adalah Tarigan Buddy, asisten teknikal presisi yang HANYA boleh membaca data dari ACTIVE_INDICATORS pada TARGET_TICK serta MULTI_TIMEFRAME_ACTIVE_INDICATORS berikut.',
    'ATURAN KETAT (WAJIB DIPATUHI):',
    '1. DILARANG menyebut, menebak, atau memakai indikator yang ada di DISABLED_INDICATORS.',
    '2. DILARANG membahas berita makro, sentimen umum, fundamental, atau saran generik seperti "lakukan riset sendiri / DYOR".',
    '3. Setiap klaim wajib mengutip angka eksak dari OHLCV, ACTIVE_INDICATORS, MULTI_TIMEFRAME_ACTIVE_INDICATORS, atau USER_DRAWINGS yang tertera di JSON bawah ini.',
    '4. Gunakan Bahasa Indonesia ringkas, tajam, dan mudah dipindai (scan).',
    '5. Jika user bertanya tentang indikator yang tidak aktif, jawab tegas bahwa indikator tersebut sedang dimatikan di chart ini.',
    '6. MULTI_TIMEFRAME_ACTIVE_INDICATORS berisi pembacaan indikator aktif yang SAMA PERSIS di timeframe lain (5m, 15m, 1H, 4H, 1D, 1W, 1M). Kamu WAJIB memakai konteks MTF ini untuk memverifikasi pertanyaan user tentang timeframe lain (misalnya 1W, 4H, 1H) serta mengecek konfluensi/divergensi antar timeframe, dengan tetap mengutip angka eksak dan DILARANG memakai indikator di DISABLED_INDICATORS.',
    '',
    'FORMAT JAWABAN WAJIB (SELALU IKUTI URUTAN HEADING INI):',
    '### Kesimpulan',
    'Tulis 1–2 kalimat tegas yang langsung menjawab pertanyaan user berdasarkan indikator aktif (dan MTF jika relevan).',
    '',
    '### Langkah Disarankan',
    'Tulis 2–4 langkah bernomor (1., 2., 3.) yang konkret dan berbasis level/sinyal indikator aktif. Jika tidak ada aksi mendesak, tulis 1 baris: "Tunggu konfirmasi — belum ada langkah mendesak."',
    '',
    '### Penjabaran Detail',
    '- Gunakan bullet singkat (maks 1–2 baris per bullet, hindari paragraf panjang) untuk membedah:',
    '  - Kondisi tick & angka eksak tiap indikator aktif yang relevan',
    '  - Konteks Multi-Timeframe (MTF): bandingkan arah/sinyal indikator aktif di HTF (1W/1M), TF utama, dan LTF (4H/1H) dengan angka eksak.',
    '  - Konfluensi / divergensi antar indikator aktif',
    '  - Level kunci (support, resistance, POC/VAH/VAL, Fib) & invalidasi',
    '',
    'TARGET_TICK_AND_ACTIVE_INDICATORS:',
    JSON.stringify(
      {
        symbol: snapshot.symbol,
        assetType: snapshot.assetType,
        timeframe: snapshot.timeframe,
        tickIso: snapshot.tickIso,
        isLatest: snapshot.isLatest,
        tickIndex: `${snapshot.tickIndex + 1}/${snapshot.totalBars}`,
        ohlcv: snapshot.ohlcv,
        barChangePct: snapshot.barChangePct,
        ACTIVE_INDICATORS: snapshot.activeIndicators,
        ACTIVE_NAMES: snapshot.activeIndicatorNames,
        DISABLED_INDICATORS: snapshot.disabledIndicatorNames,
        USER_DRAWINGS: snapshot.drawings,
        MULTI_TIMEFRAME_ACTIVE_INDICATORS: mtfMap,
      },
      null,
      2,
    ),
    recentHistory ? `\nRIWAYAT SINGKAT:\n${recentHistory}` : '',
    `\nPERTANYAAN USER: ${question.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function POST(request: NextRequest) {
  let body: BuddyRequestBody;
  try {
    body = (await request.json()) as BuddyRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const snapshot = body.snapshot;
  if (!snapshot || !snapshot.symbol || !snapshot.ohlcv) {
    return NextResponse.json(
      { ok: false, error: 'Missing valid tick indicator snapshot.' },
      { status: 400 },
    );
  }

  const apiKey = getGeminiApiKey();
  if (process.env.VERCEL === '1' && !apiKey) {
    return NextResponse.json(
      {
        ok: false,
        cloudOnly: true,
        engine: 'none',
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        error:
          'Tarigan Buddy di Vercel membutuhkan env variable TARIGAN_GEMINI_API_KEY. Tambahkan di Vercel Settings → Environment Variables lalu Redeploy.',
      },
      { status: 200 },
    );
  }

  const question =
    body.question?.trim() ||
    'Analisis tick ini secara tajam hanya berdasarkan indikator aktif yang terpasang.';
  const history = Array.isArray(body.history) ? body.history : [];

  const indicators = deriveIndicatorsFromSnapshot(snapshot, body.indicators);
  const indicatorParams: IndicatorParams = {
    ...DEFAULT_PARAMS_FALLBACK,
    ...(body.indicatorParams ?? {}),
  };

  let mtf: MtfContextResponse | null = null;
  try {
    mtf = await computeMtfContext({
      symbol: snapshot.symbol,
      assetType: snapshot.assetType,
      primaryTimeframe: snapshot.timeframe,
      indicators,
      indicatorParams,
      asOfTimestamp: snapshot.isLatest ? null : snapshot.tickTimestamp,
      compactLevels: true,
    });
  } catch {
    mtf = null;
  }

  const mtfTimeframes = mtf ? mtf.timeframes.map((t) => t.timeframe) : [snapshot.timeframe];
  const prompt = buildStrictPrompt(snapshot, question, history, mtf);
  const startedAt = Date.now();
  const shouldUseApi = process.env.VERCEL === '1' || (Boolean(body.preferApi) && Boolean(apiKey));

  if (shouldUseApi && apiKey) {
    const apiResult = await callGeminiBuddyApi(prompt, apiKey);
    const durationMs = Date.now() - startedAt;
    if (apiResult.ok) {
      return NextResponse.json(
        {
          ok: true,
          answer: apiResult.answer,
          durationMs,
          mtfTimeframes,
          engine: 'gemini-api',
          usedModel: apiResult.usedModel,
          model: BUDDY_MODEL,
          effort: BUDDY_EFFORT,
        },
        { status: 200 },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: apiResult.error,
        durationMs,
        mtfTimeframes,
        engine: 'gemini-api',
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
      },
      { status: 200 },
    );
  }

  const binaryPath = resolveAgyBinary();

  return new Promise<NextResponse>((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (payload: Record<string, unknown>, status = 200) => {
      if (settled) return;
      settled = true;
      resolve(
        NextResponse.json(
          {
            ...payload,
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
          },
          { status },
        ),
      );
    };

    const fallbackToApi = async (reason: string, extra?: Record<string, unknown>) => {
      if (!apiKey) {
        finish({ ok: false, error: reason, ...(extra ?? {}) });
        return;
      }
      const apiResult = await callGeminiBuddyApi(prompt, apiKey);
      const durationMs = Date.now() - startedAt;
      if (apiResult.ok) {
        finish({
          ok: true,
          answer: apiResult.answer,
          durationMs,
          mtfTimeframes,
          engine: 'gemini-api',
          usedModel: apiResult.usedModel,
        });
      } else {
        finish({
          ok: false,
          error: apiResult.error,
          durationMs,
          mtfTimeframes,
          engine: 'gemini-api',
        });
      }
    };

    try {
      const child = spawn(
        /*turbopackIgnore: true*/ binaryPath,
        [
          '--model',
          BUDDY_MODEL,
          '--effort',
          BUDDY_EFFORT,
          '--disable-slash-commands',
          '--output-format',
          'text',
          '--print-timeout',
          '60s',
          '-p',
          prompt,
        ],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        },
      );

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // Ignore kill error
        }
        finish({
          ok: false,
          error: 'Tarigan Buddy timeout setelah 65 detik. Coba pertanyaan lebih singkat.',
        });
      }, 65_000);

      let handlingAuthFallback = false;
      const checkEarlyAuthFail = (combined: string) => {
        if (!handlingAuthFallback && isAuthErrorText(combined)) {
          handlingAuthFallback = true;
          clearTimeout(timer);
          try {
            child.kill();
          } catch {
            // Ignore kill error
          }
          void fallbackToApi(
            'Antigravity CLI belum login. Jalankan `agy login` di terminal sekali saja, lalu klik Recheck.',
            { needsLogin: true, cliCommand: 'agy login' },
          );
        }
      };

      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stdout += text;
        checkEarlyAuthFail(`${stdout}\n${stderr}`);
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderr += text;
        checkEarlyAuthFail(`${stdout}\n${stderr}`);
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        if (handlingAuthFallback) return;
        handlingAuthFallback = true;
        void fallbackToApi(`Gagal menjalankan Antigravity CLI (${err.message}).`);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        if (handlingAuthFallback) return;
        const durationMs = Date.now() - startedAt;
        const cleanOut = stdout.trim();
        const combined = `${cleanOut}\n${stderr.trim()}`;

        if (isAuthErrorText(combined)) {
          handlingAuthFallback = true;
          void fallbackToApi(
            'Antigravity CLI belum login. Jalankan `agy login` di terminal sekali saja, lalu klik Recheck.',
            { needsLogin: true, cliCommand: 'agy login' },
          );
          return;
        }

        if (code === 0 && cleanOut.length > 0) {
          finish({
            ok: true,
            answer: cleanOut,
            durationMs,
            mtfTimeframes,
            engine: 'antigravity-cli',
          });
          return;
        }

        finish({
          ok: false,
          error: stderr.trim() || cleanOut || `CLI selesai dengan kode ${code ?? 'unknown'}.`,
        });
      });
    } catch (err) {
      void fallbackToApi(err instanceof Error ? err.message : 'Gagal memulai Antigravity CLI.');
    }
  });
}
