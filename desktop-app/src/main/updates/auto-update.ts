import { BrowserWindow, app } from 'electron';
import { autoUpdater, type UpdateInfo } from 'electron-updater';
import { logger } from '../diagnostics';
import { getAppMeta } from '../../shared/app-meta';
import type { PosUpdateStatus } from '../../shared/types';

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

let started = false;
let checkTimer: ReturnType<typeof setInterval> | null = null;
let latestStatus: PosUpdateStatus = {
  channel: 'unsupported',
  state: 'idle',
  currentVersion: getAppMeta().version,
  availableVersion: null,
  percent: null,
  message: null,
  downloadUrl: null,
  mandatory: false,
};

function isPortableBuild(): boolean {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR || process.env.PORTABLE_EXECUTABLE_FILE);
}

function resolveFeedUrl(): string {
  const fromEnv = process.env.POS_UPDATE_FEED_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/?$/, '/');
  const apiBase = (process.env.POS_API_BASE_URL ?? '').replace(/\/$/, '');
  if (apiBase) return `${apiBase}/pos-releases/`;
  return 'https://mart-production-cdeb28ec.up.railway.app/pos-releases/';
}

function broadcast(status: PosUpdateStatus): void {
  latestStatus = status;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('pos:update-status', status);
    }
  }
}

function setStatus(partial: Partial<PosUpdateStatus>): void {
  broadcast({ ...latestStatus, ...partial, currentVersion: getAppMeta().version });
}

async function fetchManifestNotice(): Promise<void> {
  const feed = resolveFeedUrl().replace(/\/pos-releases\/?$/, '');
  const url = `${feed}/api/v1/pos/releases/latest`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return;
    const data = (await response.json()) as {
      version?: string;
      mandatory?: boolean;
      downloads?: { setupExe?: string | null; portableExe?: string | null };
      notes?: string;
    };
    const remote = String(data.version ?? '').trim();
    if (!remote || remote === '0.0.0') return;
    if (remote === getAppMeta().version) {
      if (latestStatus.state === 'idle' || latestStatus.state === 'not-available') {
        setStatus({
          state: 'not-available',
          availableVersion: null,
          message: null,
          downloadUrl: null,
          mandatory: false,
        });
      }
      return;
    }
    // Semver-ish: notify if different (ops controls publish)
    const downloadUrl =
      data.downloads?.setupExe ?? data.downloads?.portableExe ?? `${feed}/pos-releases/`;
    setStatus({
      channel: isPortableBuild() ? 'portable' : latestStatus.channel,
      state: 'available',
      availableVersion: remote,
      percent: null,
      message: isPortableBuild()
        ? `Version ${remote} is available. Install Setup from Admin Downloads for automatic updates.`
        : `Version ${remote} is available.`,
      downloadUrl,
      mandatory: Boolean(data.mandatory),
    });
  } catch (error) {
    logger.verbose('update', 'Manifest check failed (soft)', {
      error: error instanceof Error ? error.message : String(error),
      url,
    });
  }
}

export function getUpdateStatus(): PosUpdateStatus {
  return latestStatus;
}

export function quitAndInstallUpdate(): { ok: boolean; reason?: string } {
  if (latestStatus.channel !== 'nsis' || latestStatus.state !== 'downloaded') {
    return { ok: false, reason: 'No downloaded update ready' };
  }
  try {
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.exception('update', 'quitAndInstall failed', error);
    return { ok: false, reason: message };
  }
}

export async function checkForPosUpdates(manual = false): Promise<PosUpdateStatus> {
  if (!app.isPackaged) {
    setStatus({
      channel: 'unsupported',
      state: 'idle',
      message: manual ? 'Updates only run in packaged builds' : null,
    });
    return latestStatus;
  }

  if (isPortableBuild()) {
    setStatus({ channel: 'portable', state: 'checking', message: 'Checking for new version…' });
    await fetchManifestNotice();
    if (latestStatus.state === 'checking') {
      setStatus({ state: 'not-available', message: null });
    }
    return latestStatus;
  }

  setStatus({ channel: 'nsis', state: 'checking', message: 'Checking for updates…' });
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result?.updateInfo) {
      setStatus({ state: 'not-available', availableVersion: null, message: null });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('update', 'checkForUpdates failed', { message });
    await fetchManifestNotice();
    if (latestStatus.state === 'checking' || latestStatus.state === 'idle') {
      setStatus({
        state: 'error',
        message: manual
          ? `Could not check for updates. Download from Admin if needed. (${message})`
          : null,
      });
    }
  }
  return latestStatus;
}

export function startAutoUpdater(mainWindow: BrowserWindow): void {
  if (started) return;
  started = true;

  latestStatus = {
    ...latestStatus,
    currentVersion: getAppMeta().version,
    channel: !app.isPackaged ? 'unsupported' : isPortableBuild() ? 'portable' : 'nsis',
  };

  if (!app.isPackaged) {
    logger.info('update', 'Auto-update disabled in development');
    broadcast(latestStatus);
    return;
  }

  const feedUrl = resolveFeedUrl();
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  try {
    autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
  } catch (error) {
    logger.exception('update', 'setFeedURL failed', error);
  }

  autoUpdater.on('checking-for-update', () => {
    setStatus({ state: 'checking', message: 'Checking for updates…' });
  });
  autoUpdater.on('update-available', (info: UpdateInfo) => {
    setStatus({
      state: 'available',
      availableVersion: info.version,
      message: `Downloading version ${info.version}…`,
      percent: 0,
    });
  });
  autoUpdater.on('update-not-available', () => {
    setStatus({
      state: 'not-available',
      availableVersion: null,
      percent: null,
      message: null,
    });
  });
  autoUpdater.on('download-progress', (progress) => {
    setStatus({
      state: 'downloading',
      percent: Math.round(progress.percent),
      message: `Downloading update… ${Math.round(progress.percent)}%`,
    });
  });
  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    setStatus({
      state: 'downloaded',
      availableVersion: info.version,
      percent: 100,
      message: `Version ${info.version} ready. Restart when no bill is open.`,
    });
  });
  autoUpdater.on('error', (error: Error) => {
    logger.warn('update', 'autoUpdater error', { message: error.message });
    void fetchManifestNotice().finally(() => {
      if (latestStatus.state !== 'available' && latestStatus.state !== 'downloaded') {
        setStatus({
          state: 'error',
          message: 'Update check failed. You can still download from Admin → Downloads.',
        });
      }
    });
  });

  logger.info('update', 'Auto-update started', {
    channel: latestStatus.channel,
    feedUrl,
    version: getAppMeta().version,
  });

  // Delay first check so billing UI can load
  setTimeout(() => {
    void checkForPosUpdates(false);
  }, 15_000);

  checkTimer = setInterval(() => {
    void checkForPosUpdates(false);
  }, CHECK_INTERVAL_MS);

  mainWindow.on('closed', () => {
    // keep interval for other windows; cleared on app quit via stopAutoUpdater if needed
  });
}

export function stopAutoUpdater(): void {
  if (checkTimer) {
    clearInterval(checkTimer);
    checkTimer = null;
  }
}
