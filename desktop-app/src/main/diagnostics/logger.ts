import fs from 'fs';
import path from 'path';
import { app } from 'electron';

export type LogLevel = 'error' | 'warn' | 'info' | 'verbose';

const LEVEL_RANK: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  verbose: 3,
};

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB
const MAX_ROTATED_FILES = 14; // ~112 MB retained history
const ACTIVE_LOG_NAME = 'pos.log';
const ERROR_LOG_NAME = 'pos-errors.log';

type LogMeta = Record<string, unknown> | undefined;

function safeSerialize(value: unknown): string {
  try {
    return JSON.stringify(value, (_key, nested) => {
      if (nested instanceof Error) {
        return {
          name: nested.name,
          message: nested.message,
          stack: nested.stack,
        };
      }
      if (typeof nested === 'bigint') return nested.toString();
      return nested;
    });
  } catch {
    return JSON.stringify({ unserializable: String(value) });
  }
}

function redactSecrets(meta: LogMeta): LogMeta {
  if (!meta) return meta;
  const clone: Record<string, unknown> = { ...meta };
  for (const key of Object.keys(clone)) {
    const lower = key.toLowerCase();
    if (
      lower.includes('password') ||
      lower.includes('secret') ||
      lower.includes('token') ||
      lower.includes('devicekey') ||
      lower.includes('device_key') ||
      lower.includes('apikey') ||
      lower.includes('api_key')
    ) {
      clone[key] = '[redacted]';
    }
  }
  return clone;
}

class DiagnosticLogger {
  private initialized = false;
  private logsDir = '';
  private minLevel: LogLevel = 'verbose';
  private writeQueue: Promise<void> = Promise.resolve();
  private sessionId = '';

  init(options?: { minLevel?: LogLevel }): void {
    if (this.initialized) return;
    this.logsDir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(this.logsDir, { recursive: true });
    this.minLevel = options?.minLevel ?? 'verbose';
    this.sessionId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.initialized = true;
    this.info('logger', 'Diagnostic logger started', {
      sessionId: this.sessionId,
      logsDir: this.logsDir,
      maxFileBytes: MAX_FILE_BYTES,
      maxRotatedFiles: MAX_ROTATED_FILES,
    });
  }

  getSessionId(): string {
    return this.sessionId;
  }

  getLogsDir(): string {
    if (!this.initialized) this.init();
    return this.logsDir;
  }

  getActiveLogPath(): string {
    return path.join(this.getLogsDir(), ACTIVE_LOG_NAME);
  }

  getErrorLogPath(): string {
    return path.join(this.getLogsDir(), ERROR_LOG_NAME);
  }

  listLogFiles(): string[] {
    const dir = this.getLogsDir();
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((name) => name.startsWith('pos') && name.endsWith('.log'))
      .map((name) => path.join(dir, name))
      .sort();
  }

  error(scope: string, message: string, meta?: LogMeta): void {
    this.write('error', scope, message, meta);
  }

  warn(scope: string, message: string, meta?: LogMeta): void {
    this.write('warn', scope, message, meta);
  }

  info(scope: string, message: string, meta?: LogMeta): void {
    this.write('info', scope, message, meta);
  }

  verbose(scope: string, message: string, meta?: LogMeta): void {
    this.write('verbose', scope, message, meta);
  }

  /** Log an Error (or unknown) with stack for AI triage. */
  exception(scope: string, message: string, error: unknown, meta?: LogMeta): void {
    const errMeta: Record<string, unknown> = { ...(meta ?? {}) };
    if (error instanceof Error) {
      errMeta.errorName = error.name;
      errMeta.errorMessage = error.message;
      errMeta.stack = error.stack;
    } else {
      errMeta.error = String(error);
    }
    this.write('error', scope, message, errMeta);
  }

  private write(level: LogLevel, scope: string, message: string, meta?: LogMeta): void {
    if (!this.initialized) {
      try {
        this.init();
      } catch {
        // Logger must never crash the app.
        console.error(`[${level}] [${scope}] ${message}`, meta);
        return;
      }
    }

    if (LEVEL_RANK[level] > LEVEL_RANK[this.minLevel]) return;

    const line = this.formatLine(level, scope, message, redactSecrets(meta));
    // Mirror to console for dev / electron stdout capture
    const consoleFn =
      level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    consoleFn(line.trimEnd());

    this.writeQueue = this.writeQueue
      .then(async () => {
        await this.appendLine(this.getActiveLogPath(), line);
        if (level === 'error') {
          await this.appendLine(this.getErrorLogPath(), line);
        }
      })
      .catch((err: unknown) => {
        console.error('[logger] Failed to write log file', err);
      });
  }

  private formatLine(level: LogLevel, scope: string, message: string, meta?: LogMeta): string {
    const ts = new Date().toISOString();
    const base = `${ts} [${level.toUpperCase()}] [${scope}] ${message}`;
    if (!meta || Object.keys(meta).length === 0) {
      return `${base}\n`;
    }
    return `${base} | ${safeSerialize({ sessionId: this.sessionId, ...meta })}\n`;
  }

  private async appendLine(filePath: string, line: string): Promise<void> {
    await this.rotateIfNeeded(filePath);
    await fs.promises.appendFile(filePath, line, 'utf8');
  }

  private async rotateIfNeeded(filePath: string): Promise<void> {
    try {
      const stat = await fs.promises.stat(filePath);
      if (stat.size < MAX_FILE_BYTES) return;
    } catch {
      return; // file does not exist yet
    }

    const base = path.basename(filePath);
    const dir = path.dirname(filePath);

    // Shift: .13 deleted, .12 → .13, …, active → .1
    const oldest = path.join(dir, `${base}.${MAX_ROTATED_FILES}`);
    if (fs.existsSync(oldest)) {
      await fs.promises.unlink(oldest);
    }
    for (let i = MAX_ROTATED_FILES - 1; i >= 1; i -= 1) {
      const from = path.join(dir, `${base}.${i}`);
      const to = path.join(dir, `${base}.${i + 1}`);
      if (fs.existsSync(from)) {
        await fs.promises.rename(from, to);
      }
    }
    await fs.promises.rename(filePath, path.join(dir, `${base}.1`));
  }
}

export const logger = new DiagnosticLogger();
