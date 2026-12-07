import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { getAppMeta } from '../../shared/app-meta';
import { logger } from './logger';

export interface SystemInfoSnapshot {
  capturedAt: string;
  sessionId: string;
  app: {
    productName: string;
    version: string;
    buildDate: string;
    label: string;
    isPackaged: boolean;
    name: string;
    locale: string;
    userDataPath: string;
    logsPath: string;
    exePath: string;
    appPath: string;
  };
  process: {
    pid: number;
    ppid: number;
    platform: NodeJS.Platform;
    arch: string;
    nodeVersion: string;
    electronVersion: string;
    chromeVersion: string;
    v8Version: string;
    uptimeSec: number;
    cwd: string;
    execPath: string;
    argv: string[];
    env: {
      NODE_ENV: string | null;
      POS_API_BASE_URL: string | null;
      hasPosDeviceKey: boolean;
      hasSyncDeviceKey: boolean;
    };
  };
  os: {
    type: string;
    platform: NodeJS.Platform;
    release: string;
    version: string;
    arch: string;
    hostname: string;
    homedir: string;
    tmpdir: string;
    endianness: string;
    uptimeSec: number;
    loadavg: number[];
  };
  cpu: {
    model: string;
    speedMHz: number;
    cores: number;
  };
  memory: {
    totalBytes: number;
    freeBytes: number;
    totalMb: number;
    freeMb: number;
    processRssBytes: number;
    processHeapUsedBytes: number;
  };
  network: Array<{
    name: string;
    addresses: Array<{ address: string; family: string; internal: boolean }>;
  }>;
  displays: Array<{
    id: number;
    bounds: { x: number; y: number; width: number; height: number };
    scaleFactor: number;
    rotation: number;
    internal: boolean;
  }>;
  disk: {
    userDataExists: boolean;
    userDataBytesApprox: number | null;
    dbPath: string;
    dbExists: boolean;
    dbSizeBytes: number | null;
    logsDirBytesApprox: number | null;
    logFiles: Array<{ name: string; sizeBytes: number; mtime: string }>;
  };
  posConfigSanitized: Record<string, string>;
  notes: string[];
}

function dirSizeApprox(dirPath: string, maxFiles = 4000): number | null {
  if (!fs.existsSync(dirPath)) return null;
  let total = 0;
  let seen = 0;
  const stack = [dirPath];
  while (stack.length > 0 && seen < maxFiles) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      seen += 1;
      if (seen > maxFiles) break;
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.isFile()) {
          total += fs.statSync(full).size;
        }
      } catch {
        // ignore permission / race
      }
    }
  }
  return total;
}

function getDbPath(): string {
  return path.join(app.getPath('userData'), 'data', 'mart-pos.db');
}

function readSanitizedPosConfig(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    // Lazy require to avoid circular init before DB is ready
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { posDatabaseService } = require('../database/pos-database.service') as {
      posDatabaseService: {
        getConfig: () => {
          tenantId: string;
          facilityId: string;
          facilityName: string;
          cashierId: string;
          deviceId: string;
          apiBaseUrl: string;
          taxRate: number;
          shopName: string;
        };
        getConfigValue: (key: string) => string | null;
        getPendingSyncCounts: () => Record<string, number>;
      };
    };
    const cfg = posDatabaseService.getConfig();
    out.tenantId = cfg.tenantId;
    out.facilityId = cfg.facilityId;
    out.facilityName = cfg.facilityName;
    out.cashierId = cfg.cashierId;
    out.deviceId = cfg.deviceId;
    out.apiBaseUrl = cfg.apiBaseUrl;
    out.taxRate = String(cfg.taxRate);
    out.shopName = cfg.shopName;
    out.lastOnline = posDatabaseService.getConfigValue('lastOnline') ?? '';
    out.lastApiContactAt = posDatabaseService.getConfigValue('lastApiContactAt') ?? '';
    out.lastSyncAt = posDatabaseService.getConfigValue('lastSyncAt') ?? '';
    out.lastPullAt = posDatabaseService.getConfigValue('lastPullAt') ?? '';
    out.lastSyncRejects = posDatabaseService.getConfigValue('lastSyncRejects') ?? '';
    const pending = posDatabaseService.getPendingSyncCounts();
    out.pendingBills = String(pending.bills ?? 0);
    out.pendingCustomers = String(pending.customers ?? 0);
    out.pendingPurchases = String(pending.purchases ?? 0);
    out.pendingStock = String(pending.stock ?? 0);
    out.pendingAttendance = String(pending.attendance ?? 0);

    const receiptRaw = posDatabaseService.getConfigValue('receiptPrintSettings');
    if (receiptRaw) {
      try {
        const parsed = JSON.parse(receiptRaw) as Record<string, unknown>;
        out.receiptConnection = String(parsed.connection ?? '');
        out.receiptHost = String(parsed.host ?? '');
        out.receiptPort = String(parsed.port ?? '');
        out.receiptPrinterName = String(parsed.systemPrinterName ?? '');
        out.receiptPaperWidthMm = String(parsed.paperWidthMm ?? '');
        out.receiptTemplateId = String(parsed.templateId ?? '');
      } catch {
        out.receiptPrintSettingsParseError = 'invalid json';
      }
    }
    const labelRaw = posDatabaseService.getConfigValue('labelPrintSettings');
    if (labelRaw) {
      try {
        const parsed = JSON.parse(labelRaw) as Record<string, unknown>;
        out.labelConnection = String(parsed.connection ?? '');
        out.labelHost = String(parsed.host ?? '');
        out.labelPort = String(parsed.port ?? '');
        out.labelPrinterName = String(parsed.systemPrinterName ?? '');
        out.labelTemplateId = String(parsed.templateId ?? '');
      } catch {
        out.labelPrintSettingsParseError = 'invalid json';
      }
    }
  } catch (error) {
    out.configReadError = error instanceof Error ? error.message : String(error);
  }
  return out;
}

export function collectSystemInfo(): SystemInfoSnapshot {
  const meta = getAppMeta();
  const mem = process.memoryUsage();
  const cpus = os.cpus();
  const nets = os.networkInterfaces();
  const logsDir = logger.getLogsDir();
  const dbPath = getDbPath();

  let displays: SystemInfoSnapshot['displays'] = [];
  try {
    // Lazy: screen module only after app ready
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { screen } = require('electron') as typeof import('electron');
    displays = screen.getAllDisplays().map((d) => ({
      id: d.id,
      bounds: d.bounds,
      scaleFactor: d.scaleFactor,
      rotation: d.rotation,
      internal: d.internal,
    }));
  } catch {
    displays = [];
  }

  const logFiles = logger.listLogFiles().map((filePath) => {
    const st = fs.statSync(filePath);
    return {
      name: path.basename(filePath),
      sizeBytes: st.size,
      mtime: st.mtime.toISOString(),
    };
  });

  let dbSize: number | null = null;
  if (fs.existsSync(dbPath)) {
    try {
      dbSize = fs.statSync(dbPath).size;
    } catch {
      dbSize = null;
    }
  }

  const notes = [
    'This file is auto-generated for support / AI diagnosis.',
    'Secrets (passwords, device keys, tokens) are never written here.',
    'Send the full support-bundle folder or zip to support when reporting an issue.',
  ];

  return {
    capturedAt: new Date().toISOString(),
    sessionId: logger.getSessionId(),
    app: {
      productName: meta.productName,
      version: meta.version,
      buildDate: meta.buildDate,
      label: meta.label,
      isPackaged: app.isPackaged,
      name: app.getName(),
      locale: app.getLocale(),
      userDataPath: app.getPath('userData'),
      logsPath: logsDir,
      exePath: app.getPath('exe'),
      appPath: app.getAppPath(),
    },
    process: {
      pid: process.pid,
      ppid: process.ppid,
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.versions.node,
      electronVersion: process.versions.electron ?? 'unknown',
      chromeVersion: process.versions.chrome ?? 'unknown',
      v8Version: process.versions.v8,
      uptimeSec: Math.round(process.uptime()),
      cwd: process.cwd(),
      execPath: process.execPath,
      argv: process.argv,
      env: {
        NODE_ENV: process.env.NODE_ENV ?? null,
        POS_API_BASE_URL: process.env.POS_API_BASE_URL ?? null,
        hasPosDeviceKey: Boolean(process.env.POS_DEVICE_KEY),
        hasSyncDeviceKey: Boolean(process.env.SYNC_DEVICE_KEY),
      },
    },
    os: {
      type: os.type(),
      platform: os.platform(),
      release: os.release(),
      version: typeof os.version === 'function' ? os.version() : 'unknown',
      arch: os.arch(),
      hostname: os.hostname(),
      homedir: os.homedir(),
      tmpdir: os.tmpdir(),
      endianness: os.endianness(),
      uptimeSec: Math.round(os.uptime()),
      loadavg: os.loadavg(),
    },
    cpu: {
      model: cpus[0]?.model ?? 'unknown',
      speedMHz: cpus[0]?.speed ?? 0,
      cores: cpus.length,
    },
    memory: {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      totalMb: Math.round(os.totalmem() / (1024 * 1024)),
      freeMb: Math.round(os.freemem() / (1024 * 1024)),
      processRssBytes: mem.rss,
      processHeapUsedBytes: mem.heapUsed,
    },
    network: Object.entries(nets).map(([name, addrs]) => ({
      name,
      addresses: (addrs ?? []).map((a) => ({
        address: a.address,
        family: String(a.family),
        internal: a.internal,
      })),
    })),
    displays,
    disk: {
      userDataExists: fs.existsSync(app.getPath('userData')),
      userDataBytesApprox: dirSizeApprox(app.getPath('userData')),
      dbPath,
      dbExists: fs.existsSync(dbPath),
      dbSizeBytes: dbSize,
      logsDirBytesApprox: dirSizeApprox(logsDir),
      logFiles,
    },
    posConfigSanitized: readSanitizedPosConfig(),
    notes,
  };
}

export function writeSystemInfoFile(): string {
  const snapshot = collectSystemInfo();
  const target = path.join(logger.getLogsDir(), 'system-info.json');
  fs.writeFileSync(target, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  logger.verbose('diagnostics', 'Wrote system-info.json', { path: target });
  return target;
}
