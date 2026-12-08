import fs from 'fs';
import path from 'path';
import { createAppError } from '../interceptors/error-handler.middleware';

export interface PosReleaseDownloads {
  setupExe: string | null;
  portableExe: string | null;
  pdfGuide: string | null;
  readme: string | null;
  latestYml: string | null;
}

export interface PosReleaseHistoryEntry {
  version: string;
  buildDate: string;
  changelog: string[];
}

export interface PosReleaseManifest {
  version: string;
  buildDate: string;
  productName: string;
  changelog: string[];
  comingSoon: string[];
  minSupportedVersion: string;
  mandatory: boolean;
  downloads: PosReleaseDownloads;
  history: PosReleaseHistoryEntry[];
  publishedAt: string;
}

export interface PosReleaseLatestResponse extends PosReleaseManifest {
  baseUrl: string;
  otaFeedUrl: string;
  notes: string;
}

const MANIFEST_NAME = 'manifest.json';

function defaultManifest(): PosReleaseManifest {
  return {
    version: '0.0.0',
    buildDate: '1970-01-01',
    productName: 'CNP Mart POS',
    changelog: [],
    comingSoon: [],
    minSupportedVersion: '1.0.0',
    mandatory: false,
    downloads: {
      setupExe: null,
      portableExe: null,
      pdfGuide: null,
      readme: null,
      latestYml: 'latest.yml',
    },
    history: [],
    publishedAt: new Date(0).toISOString(),
  };
}

export class PosReleaseService {
  getReleasesDir(): string {
    const configured = process.env.POS_RELEASES_DIR?.trim();
    if (configured) return path.resolve(configured);
    return path.resolve(process.cwd(), 'pos-releases');
  }

  ensureReleasesDir(): string {
    const dir = this.getReleasesDir();
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getManifestPath(): string {
    return path.join(this.getReleasesDir(), MANIFEST_NAME);
  }

  readManifest(): PosReleaseManifest {
    const filePath = this.getManifestPath();
    if (!fs.existsSync(filePath)) {
      return defaultManifest();
    }
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<PosReleaseManifest>;
      return this.normalizeManifest(raw);
    } catch {
      return defaultManifest();
    }
  }

  writeManifest(input: Partial<PosReleaseManifest>): PosReleaseManifest {
    const dir = this.ensureReleasesDir();
    const next = this.normalizeManifest({
      ...this.readManifest(),
      ...input,
      publishedAt: new Date().toISOString(),
    });
    fs.writeFileSync(path.join(dir, MANIFEST_NAME), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    return next;
  }

  listFiles(): string[] {
    const dir = this.ensureReleasesDir();
    return fs
      .readdirSync(dir)
      .filter((name) => fs.statSync(path.join(dir, name)).isFile())
      .sort();
  }

  saveUploadedFile(filename: string, buffer: Buffer): string {
    const safe = this.sanitizeFilename(filename);
    const dir = this.ensureReleasesDir();
    const dest = path.join(dir, safe);
    fs.writeFileSync(dest, buffer);
    return safe;
  }

  assertPublishSecret(secret?: string): void {
    const expected = process.env.RELEASE_PUBLISH_SECRET?.trim() || process.env.IMPORT_SECRET?.trim();
    if (!expected) {
      throw createAppError(
        'RELEASE_PUBLISH_SECRET (or IMPORT_SECRET) is not configured',
        503,
        'RELEASE_SECRET_MISSING',
      );
    }
    if (!secret || secret !== expected) {
      throw createAppError('Invalid publish secret', 401, 'RELEASE_SECRET_INVALID');
    }
  }

  toLatestResponse(baseUrl: string): PosReleaseLatestResponse {
    const manifest = this.readManifest();
    const root = baseUrl.replace(/\/$/, '');
    const posBase = `${root}/pos-releases`;
    const withUrl = (rel: string | null): string | null => {
      if (!rel) return null;
      if (/^https?:\/\//i.test(rel)) return rel;
      return `${posBase}/${rel.replace(/^\//, '')}`;
    };

    return {
      ...manifest,
      baseUrl: posBase,
      otaFeedUrl: `${posBase}/`,
      downloads: {
        setupExe: withUrl(manifest.downloads.setupExe),
        portableExe: withUrl(manifest.downloads.portableExe),
        pdfGuide: withUrl(manifest.downloads.pdfGuide),
        readme: withUrl(manifest.downloads.readme),
        latestYml: withUrl(manifest.downloads.latestYml ?? 'latest.yml'),
      },
      notes:
        'Stores on portable EXE must install Setup.exe once for automatic OTA. After that, POS updates in the background.',
    };
  }

  private sanitizeFilename(filename: string): string {
    const base = path.basename(filename).replace(/[^a-zA-Z0-9._+-]/g, '_');
    if (!base || base === '.' || base === '..') {
      throw createAppError('Invalid filename', 400, 'RELEASE_FILENAME_INVALID');
    }
    return base;
  }

  private normalizeManifest(raw: Partial<PosReleaseManifest>): PosReleaseManifest {
    const fallback = defaultManifest();
    const downloads = raw.downloads ?? fallback.downloads;
    return {
      version: String(raw.version ?? fallback.version),
      buildDate: String(raw.buildDate ?? fallback.buildDate),
      productName: String(raw.productName ?? fallback.productName),
      changelog: Array.isArray(raw.changelog) ? raw.changelog.map(String) : [],
      comingSoon: Array.isArray(raw.comingSoon) ? raw.comingSoon.map(String) : [],
      minSupportedVersion: String(raw.minSupportedVersion ?? fallback.minSupportedVersion),
      mandatory: Boolean(raw.mandatory),
      downloads: {
        setupExe: downloads.setupExe ?? null,
        portableExe: downloads.portableExe ?? null,
        pdfGuide: downloads.pdfGuide ?? null,
        readme: downloads.readme ?? null,
        latestYml: downloads.latestYml ?? 'latest.yml',
      },
      history: Array.isArray(raw.history)
        ? raw.history.map((entry) => ({
            version: String(entry.version),
            buildDate: String(entry.buildDate),
            changelog: Array.isArray(entry.changelog) ? entry.changelog.map(String) : [],
          }))
        : [],
      publishedAt: String(raw.publishedAt ?? new Date().toISOString()),
    };
  }
}

export const posReleaseService = new PosReleaseService();
