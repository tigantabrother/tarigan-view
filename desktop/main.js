const { app, BrowserWindow, Menu, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const CLOUD_URL = 'https://tarigan-view.vercel.app';
const LOCAL_URL = 'http://127.0.0.1:3000';
const STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');

let mainWindow = null;

// Single-instance lock so reopening TariganView.exe focuses the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(STATE_FILE(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Number.isFinite(parsed.width) &&
      Number.isFinite(parsed.height) &&
      parsed.width >= 600 &&
      parsed.height >= 400
    ) {
      return parsed;
    }
  } catch {
    // Ignore missing/invalid state file
  }
  return { width: 1440, height: 900, isMaximized: true };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? loadWindowState() : win.getBounds();
    const payload = {
      width: bounds.width || 1440,
      height: bounds.height || 900,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    fs.writeFileSync(STATE_FILE(), JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Ignore write errors
  }
}

function checkLocalServer(timeoutMs = 600) {
  return new Promise((resolve) => {
    const req = http.get(`${LOCAL_URL}/api/buddy`, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function buildAppMenu(win) {
  const template = [
    {
      label: 'TariganView',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => win.reload(),
        },
        {
          label: 'Hard Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => win.webContents.reloadIgnoringCache(),
        },
        { type: 'separator' },
        {
          label: 'Open Cloud (tarigan-view.vercel.app)',
          click: () => win.loadURL(CLOUD_URL),
        },
        {
          label: 'Open Local Server (127.0.0.1:3000)',
          click: () => win.loadURL(LOCAL_URL),
        },
        { type: 'separator' },
        {
          label: 'Toggle Fullscreen',
          accelerator: 'F11',
          click: () => win.setFullScreen(!win.isFullScreen()),
        },
        {
          label: 'Toggle DevTools',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => win.webContents.toggleDevTools(),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit TariganView' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function renderOfflinePage(win, targetUrl) {
  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>TariganView — Offline</title>
      <style>
        body {
          margin: 0;
          height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #101B17;
          color: #F6F0E3;
          font-family: system-ui, -apple-system, sans-serif;
          text-align: center;
        }
        .card {
          max-width: 380px;
          padding: 28px;
          border-radius: 16px;
          background: #16251F;
          border: 1px solid rgba(246,240,227,0.12);
        }
        h2 { margin: 0 0 8px; font-size: 18px; color: #D9A441; }
        p { margin: 0 0 18px; font-size: 13px; color: #93A89E; line-height: 1.5; }
        button {
          background: #134A37;
          color: #F6F0E3;
          border: 1px solid rgba(52,168,124,0.4);
          border-radius: 10px;
          padding: 9px 18px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        button:hover { background: #1A6249; }
      </style>
    </head>
    <body>
      <div class="card">
        <h2>Tidak terhubung ke server</h2>
        <p>Gagal membuka ${targetUrl}. Pastikan koneksi internet aktif lalu coba lagi.</p>
        <button onclick="location.href='${CLOUD_URL}'">Coba Lagi</button>
      </div>
    </body>
  </html>`;
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

async function createMainWindow() {
  const state = loadWindowState();
  const iconPath = path.join(__dirname, 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: Number.isFinite(state.x) ? state.x : undefined,
    y: Number.isFinite(state.y) ? state.y : undefined,
    minWidth: 420,
    minHeight: 500,
    title: 'TariganView',
    backgroundColor: '#101B17',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  buildAppMenu(mainWindow);

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', () => saveWindowState(mainWindow));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Open external links in default Windows browser instead of inside app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(CLOUD_URL) || url.startsWith(LOCAL_URL)) {
      return { action: 'allow' };
    }
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _desc, validatedURL) => {
    if (errorCode === -3) return; // Ignore aborted navigation
    renderOfflinePage(mainWindow, validatedURL || CLOUD_URL);
  });

  // Prefer local server when running (unlocks local agy CLI Buddy), else load cloud (always synced with mobile)
  const localAlive = await checkLocalServer(600);
  const targetUrl = localAlive ? LOCAL_URL : CLOUD_URL;
  await mainWindow.loadURL(targetUrl);
}

app.whenReady().then(() => {
  void createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
