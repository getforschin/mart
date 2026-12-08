import { app, BrowserWindow, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { initializeDatabase, closeDatabase } from './database/sqlite-manager';
import {
  exportDiagnosticsBundle,
  logger,
  writeSystemInfoFile,
} from './diagnostics';
import { registerIpcHandlers } from './ipc/handlers';
import { syncDaemon } from './sync/sync-daemon';
import { startAutoUpdater, stopAutoUpdater } from './updates/auto-update';
import { getAppMeta } from '../shared/app-meta';

function loadPosEnv(logResult = false): void {
  const candidates = [
    app.isPackaged ? path.join(process.resourcesPath, 'pos.env') : '',
    path.join(__dirname, '../../pos.env'),
    path.join(__dirname, '../../.env'),
  ].filter(Boolean);

  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath, override: true });
      if (logResult) logger.info('main', 'Loaded env from file', { envPath });
      return;
    }
  }
  if (logResult) logger.warn('main', 'No pos.env/.env found — using process defaults');
}

function bootstrapLogger(): void {
  logger.init({ minLevel: 'verbose' });
}

// Env before ready so API URL / keys are available early; logging happens after logger init.
loadPosEnv(false);

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

function createMainWindow(): BrowserWindow {
  const meta = getAppMeta();
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 1024,
    minHeight: 700,
    title: `${meta.productName} ${meta.label}`,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
    },
  });

  mainWindow.webContents.on('did-fail-load', (_event, code, desc, url) => {
    logger.error('renderer', 'did-fail-load', { code, desc, url });
  });
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const text = String(message);
    // Avoid recursive noise from our own mirrored lines
    if (text.includes('[VERBOSE]') || text.includes('[INFO]') || text.includes('[WARN]') || text.includes('[ERROR]')) {
      return;
    }
    const meta = { sourceId, line, level };
    if (level >= 2) {
      logger.warn('renderer', text, meta);
    } else {
      logger.verbose('renderer', text, meta);
    }
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logger.error('renderer', 'render-process-gone', details as unknown as Record<string, unknown>);
  });
  mainWindow.on('unresponsive', () => {
    logger.error('renderer', 'BrowserWindow became unresponsive');
  });

  if (isDev) {
    const rendererUrl = process.env.VITE_DEV_SERVER_URL ?? 'http://localhost:5175';
    logger.info('main', 'Loading renderer from Vite', { rendererUrl });
    void mainWindow.loadURL(rendererUrl).catch((error: unknown) => {
      logger.exception('main', 'loadURL failed', error, { rendererUrl });
    });
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    const htmlPath = path.join(__dirname, '../renderer/index.html');
    logger.info('main', 'Loading packaged renderer', { htmlPath });
    void mainWindow.loadFile(htmlPath);
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  return mainWindow;
}

app.whenReady().then(() => {
  try {
    bootstrapLogger();
    loadPosEnv(true);
    const meta = getAppMeta();
    logger.info('main', 'App ready', {
      version: meta.version,
      buildDate: meta.buildDate,
      isPackaged: app.isPackaged,
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      node: process.versions.node,
      userData: app.getPath('userData'),
      logsDir: logger.getLogsDir(),
    });

    initializeDatabase();
    registerIpcHandlers();
    writeSystemInfoFile();
    logger.info('main', 'Startup complete — system-info.json refreshed');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      bootstrapLogger();
      logger.exception('main', 'Startup failed', error);
      writeSystemInfoFile();
    } catch {
      console.error('[Main] Startup failed:', message);
    }
    const errorWindow = new BrowserWindow({ width: 720, height: 420, title: 'Mart POS Error' });
    const escaped = message.replace(/[<>&]/g, '');
    void errorWindow.loadURL(
      `data:text/html,<h2 style="font-family:sans-serif;padding:24px">POS failed to start</h2><pre style="padding:0 24px;white-space:pre-wrap">${escaped}</pre><p style="font-family:sans-serif;padding:24px"><button id="export">Export support logs</button></p><script>document.getElementById('export').onclick=()=>window.close()</script>`,
    );
    void exportDiagnosticsBundle({ reveal: true });
    return;
  }

  logger.info('main', 'API base URL configured', {
    apiBaseUrl: process.env.POS_API_BASE_URL ?? '(unset)',
  });
  const mainWindow = createMainWindow();
  syncDaemon.start(mainWindow);
  startAutoUpdater(mainWindow);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const newWindow = createMainWindow();
      syncDaemon.start(newWindow);
      startAutoUpdater(newWindow);
    }
  });
});

app.on('window-all-closed', () => {
  logger.info('main', 'All windows closed');
  syncDaemon.stop();
  stopAutoUpdater();
  closeDatabase();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  logger.info('main', 'App quitting');
  try {
    writeSystemInfoFile();
  } catch {
    // ignore
  }
  syncDaemon.stop();
  stopAutoUpdater();
  closeDatabase();
});

process.on('uncaughtException', (error: Error) => {
  try {
    if (!logger.getSessionId()) bootstrapLogger();
    logger.exception('main', 'Uncaught exception', error);
  } catch {
    console.error('[Main Process] Uncaught exception:', error.message, error.stack);
  }
});

process.on('unhandledRejection', (reason: unknown) => {
  try {
    if (!logger.getSessionId()) bootstrapLogger();
    logger.exception('main', 'Unhandled rejection', reason);
  } catch {
    console.error('[Main Process] Unhandled rejection:', reason);
  }
});
