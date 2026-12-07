import fs from 'fs';
import path from 'path';
import { app, dialog, shell } from 'electron';
import { getAppMeta } from '../../shared/app-meta';
import { logger } from './logger';
import { collectSystemInfo, writeSystemInfoFile } from './system-info';

export interface DiagnosticsBundleResult {
  ok: boolean;
  bundlePath: string;
  message: string;
}

export interface DiagnosticsStatus {
  logsDir: string;
  activeLogPath: string;
  errorLogPath: string;
  systemInfoPath: string;
  logFiles: Array<{ name: string; sizeBytes: number; mtime: string }>;
  sessionId: string;
}

function stamp(): string {
  const d = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function copyFileSafe(from: string, to: string): void {
  if (!fs.existsSync(from)) return;
  fs.copyFileSync(from, to);
}

function buildReadme(bundleDir: string, meta: ReturnType<typeof getAppMeta>): string {
  return `CNP Mart POS — Support Diagnostics Bundle
========================================

Generated: ${new Date().toISOString()}
App: ${meta.productName} ${meta.label}
Folder: ${bundleDir}

What to send to support
-----------------------
Send this entire folder (or zip it first). Prefer the whole folder so AI/support can see:

1. pos.log (+ pos.log.1, pos.log.2, …) — full verbose history (rotated over time)
2. pos-errors.log — errors only (faster first pass)
3. system-info.json — OS, CPU, RAM, Electron, printers config summary, sync state
4. app-meta.json — build identity
5. README.txt — this file

Do NOT send passwords, device keys, or the SQLite database unless support explicitly asks.

How logs work on this PC
------------------------
Live logs are written under the app userData/logs directory and grow over time.
When a log reaches ~8 MB it rotates (pos.log → pos.log.1 → …) and older files are kept.
`;
}

export function getDiagnosticsStatus(): DiagnosticsStatus {
  writeSystemInfoFile();
  const logFiles = logger.listLogFiles().map((filePath) => {
    const st = fs.statSync(filePath);
    return {
      name: path.basename(filePath),
      sizeBytes: st.size,
      mtime: st.mtime.toISOString(),
    };
  });
  return {
    logsDir: logger.getLogsDir(),
    activeLogPath: logger.getActiveLogPath(),
    errorLogPath: logger.getErrorLogPath(),
    systemInfoPath: path.join(logger.getLogsDir(), 'system-info.json'),
    logFiles,
    sessionId: logger.getSessionId(),
  };
}

export async function exportDiagnosticsBundle(options?: {
  reveal?: boolean;
}): Promise<DiagnosticsBundleResult> {
  const reveal = options?.reveal !== false;
  logger.info('diagnostics', 'Export diagnostics bundle requested');

  try {
    // Flush a fresh snapshot before copy
    writeSystemInfoFile();
    const meta = getAppMeta();
    const snapshot = collectSystemInfo();

    const result = await dialog.showOpenDialog({
      title: 'Choose folder for support logs',
      defaultPath: app.getPath('desktop'),
      buttonLabel: 'Export here',
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) {
      logger.info('diagnostics', 'Export cancelled by user');
      return { ok: false, bundlePath: '', message: 'Export cancelled' };
    }

    const bundlePath = path.join(result.filePaths[0], `CNP-Mart-POS-logs-${stamp()}`);
    fs.mkdirSync(bundlePath, { recursive: true });

    // Copy all rotated logs
    for (const logPath of logger.listLogFiles()) {
      copyFileSafe(logPath, path.join(bundlePath, path.basename(logPath)));
    }

    fs.writeFileSync(
      path.join(bundlePath, 'system-info.json'),
      `${JSON.stringify(snapshot, null, 2)}\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(bundlePath, 'app-meta.json'),
      `${JSON.stringify(meta, null, 2)}\n`,
      'utf8',
    );
    fs.writeFileSync(path.join(bundlePath, 'README.txt'), buildReadme(bundlePath, meta), 'utf8');

    // Small index for AI parsers
    const index = {
      generatedAt: new Date().toISOString(),
      purpose: 'CNP Mart POS support / AI diagnostics package',
      sessionId: logger.getSessionId(),
      files: fs.readdirSync(bundlePath),
      hint: 'Start with pos-errors.log, then system-info.json, then pos.log around the failure timestamp.',
    };
    fs.writeFileSync(path.join(bundlePath, 'INDEX.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8');

    logger.info('diagnostics', 'Diagnostics bundle exported', {
      bundlePath,
      fileCount: fs.readdirSync(bundlePath).length,
    });

    if (reveal) {
      shell.showItemInFolder(path.join(bundlePath, 'README.txt'));
    }

    return {
      ok: true,
      bundlePath,
      message: `Support logs saved to ${bundlePath}. Send this folder to support.`,
    };
  } catch (error) {
    logger.exception('diagnostics', 'Failed to export diagnostics bundle', error);
    return {
      ok: false,
      bundlePath: '',
      message: error instanceof Error ? error.message : 'Export failed',
    };
  }
}

export async function openLogsFolder(): Promise<{ ok: boolean; path: string; message: string }> {
  try {
    writeSystemInfoFile();
    const dir = logger.getLogsDir();
    await shell.openPath(dir);
    logger.info('diagnostics', 'Opened logs folder', { path: dir });
    return { ok: true, path: dir, message: `Opened ${dir}` };
  } catch (error) {
    logger.exception('diagnostics', 'Failed to open logs folder', error);
    return {
      ok: false,
      path: '',
      message: error instanceof Error ? error.message : 'Could not open logs folder',
    };
  }
}
