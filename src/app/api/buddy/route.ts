import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TickIndicatorSnapshot } from '@/types/market';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUDDY_MODEL = 'gemini-helium-medium';
const BUDDY_EFFORT = 'medium';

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

export async function GET() {
  if (process.env.VERCEL === '1') {
    return NextResponse.json(
      {
        available: false,
        authenticated: false,
        binaryPath: 'vercel-cloud',
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        message: 'Antigravity CLI hanya berjalan di PC lokal. Buka lewat Wi-Fi LAN atau desktop untuk chat Buddy.',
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
        finish({
          available: true,
          authenticated: false,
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
        finish({
          available: false,
          authenticated: false,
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
            binaryPath,
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Antigravity CLI ready (Helium Medium)',
          });
        } else {
          finish({
            available: true,
            authenticated: false,
            binaryPath,
            model: BUDDY_MODEL,
            effort: BUDDY_EFFORT,
            message: 'Run `agy login` in terminal once to connect Tarigan Buddy.',
          });
        }
      });
    } catch (err) {
      finish({
        available: false,
        authenticated: false,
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
  question?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function buildStrictPrompt(
  snapshot: TickIndicatorSnapshot,
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
): string {
  const recentHistory = history
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'USER' : 'BUDDY'}: ${m.content.slice(0, 600)}`)
    .join('\n');

  return [
    'Kamu adalah Tarigan Buddy, asisten teknikal presisi yang HANYA boleh membaca data dari ACTIVE_INDICATORS pada TARGET_TICK berikut.',
    'ATURAN KETAT (WAJIB DIPATUHI):',
    '1. DILARANG menyebut, menebak, atau memakai indikator yang ada di DISABLED_INDICATORS.',
    '2. DILARANG membahas berita makro, sentimen umum, fundamental, atau saran generik seperti "lakukan riset sendiri / DYOR".',
    '3. Setiap klaim wajib mengutip angka eksak dari OHLCV, ACTIVE_INDICATORS, atau USER_DRAWINGS yang tertera di JSON bawah ini.',
    '4. Gunakan Bahasa Indonesia ringkas, tajam, dan mudah dipindai (scan).',
    '5. Jika user bertanya tentang indikator yang tidak aktif, jawab tegas bahwa indikator tersebut sedang dimatikan di chart ini.',
    '',
    'FORMAT JAWABAN WAJIB (SELALU IKUTI URUTAN HEADING INI):',
    '### Kesimpulan',
    'Tulis 1–2 kalimat tegas yang langsung menjawab pertanyaan user berdasarkan indikator aktif.',
    '',
    '### Langkah Disarankan',
    'Tulis 2–4 langkah bernomor (1., 2., 3.) yang konkret dan berbasis level/sinyal indikator aktif. Jika tidak ada aksi mendesak, tulis 1 baris: "Tunggu konfirmasi — belum ada langkah mendesak."',
    '',
    '### Penjabaran Detail',
    '- Gunakan bullet singkat (maks 1–2 baris per bullet, hindari paragraf panjang) untuk membedah:',
    '  - Kondisi tick & angka eksak tiap indikator aktif yang relevan',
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
  if (process.env.VERCEL === '1') {
    return NextResponse.json(
      {
        ok: false,
        cloudOnly: true,
        model: BUDDY_MODEL,
        effort: BUDDY_EFFORT,
        error:
          'Tarigan Buddy (Antigravity CLI) hanya berjalan di PC lokal. Buka lewat desktop atau Wi-Fi LAN untuk chat Buddy — histori chat & indikator live tetap tersinkron di sini.',
      },
      { status: 200 },
    );
  }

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

  const question =
    body.question?.trim() ||
    'Analisis tick ini secara tajam hanya berdasarkan indikator aktif yang terpasang.';
  const history = Array.isArray(body.history) ? body.history : [];
  const prompt = buildStrictPrompt(snapshot, question, history);
  const binaryPath = resolveAgyBinary();
  const startedAt = Date.now();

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

      const checkEarlyAuthFail = (combined: string) => {
        if (isAuthErrorText(combined)) {
          clearTimeout(timer);
          try {
            child.kill();
          } catch {
            // Ignore kill error
          }
          finish({
            ok: false,
            needsLogin: true,
            cliCommand: 'agy login',
            error: 'Antigravity CLI belum login. Jalankan `agy login` di terminal sekali saja, lalu klik Recheck.',
          });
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
        finish({
          ok: false,
          error: `Gagal menjalankan Antigravity CLI (${err.message}).`,
        });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const durationMs = Date.now() - startedAt;
        const cleanOut = stdout.trim();
        const combined = `${cleanOut}\n${stderr.trim()}`;

        if (isAuthErrorText(combined)) {
          finish({
            ok: false,
            needsLogin: true,
            cliCommand: 'agy login',
            error: 'Antigravity CLI belum login. Jalankan `agy login` di terminal sekali saja, lalu klik Recheck.',
          });
          return;
        }

        if (code === 0 && cleanOut.length > 0) {
          finish({
            ok: true,
            answer: cleanOut,
            durationMs,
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
      finish({
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal memulai Antigravity CLI.',
      });
    }
  });
}
