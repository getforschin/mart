import fs from 'fs';
import path from 'path';
import { createAppError } from '../interceptors/error-handler.middleware';

export interface PosReleaseDownloads {
  setupExe: string | null;
  portableExe: string | null;
  pdfGuide: string | null;
  featuresPdf: string | null;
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
      featuresPdf: null,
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

  listFilesWithSizes(): Array<{ name: string; bytes: number }> {
    const dir = this.ensureReleasesDir();
    return this.listFiles().map((name) => ({
      name,
      bytes: fs.statSync(path.join(dir, name)).size,
    }));
  }

  /**
   * Keep only artifacts needed for the current manifest + electron-updater feed.
   * Deletes older Setup/portable/PDF/blockmap copies that fill the Railway volume.
   */
  pruneToLatest(options?: { dryRun?: boolean }): {
    kept: string[];
    deleted: string[];
    freedBytes: number;
    dryRun: boolean;
  } {
    const dryRun = Boolean(options?.dryRun);
    const dir = this.ensureReleasesDir();
    const keep = this.collectKeepFilenames();
    const deleted: string[] = [];
    let freedBytes = 0;

    for (const name of this.listFiles()) {
      if (keep.has(name)) continue;
      // Never delete in-progress chunk/upload temps from a concurrent publish.
      if (name.endsWith('.uploading') || name.endsWith('.assembling') || /\.part\d{4}$/.test(name)) {
        continue;
      }
      const full = path.join(dir, name);
      const bytes = fs.statSync(full).size;
      if (!dryRun) {
        fs.rmSync(full, { force: true });
      }
      deleted.push(name);
      freedBytes += bytes;
    }

    return {
      kept: [...keep].sort(),
      deleted: deleted.sort(),
      freedBytes,
      dryRun,
    };
  }

  deleteFile(filename: string): { deleted: string; bytes: number } {
    const safe = this.sanitizeFilename(filename);
    if (safe === MANIFEST_NAME) {
      throw createAppError('Cannot delete manifest.json', 400, 'RELEASE_DELETE_FORBIDDEN');
    }
    const full = path.join(this.ensureReleasesDir(), safe);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
      throw createAppError(`File not found: ${safe}`, 404, 'RELEASE_FILE_NOT_FOUND');
    }
    const bytes = fs.statSync(full).size;
    fs.rmSync(full, { force: true });
    return { deleted: safe, bytes };
  }

  private collectKeepFilenames(): Set<string> {
    const keep = new Set<string>([MANIFEST_NAME, 'latest.yml', 'README.txt', 'VERSION.txt']);
    const addRel = (rel: string | null | undefined) => {
      if (!rel) return;
      let bare = rel;
      try {
        bare = rel.includes('://') ? path.basename(new URL(rel).pathname) : path.basename(rel);
      } catch {
        bare = path.basename(rel);
      }
      if (!bare) return;
      keep.add(bare);
      if (bare.endsWith('.exe')) {
        keep.add(`${bare}.blockmap`);
      }
    };

    const manifest = this.readManifest();
    let otaVersion: string | null = null;

    // Prefer on-disk latest.yml (OTA source of truth) over a stale Admin manifest.
    const ymlPath = path.join(this.getReleasesDir(), 'latest.yml');
    if (fs.existsSync(ymlPath)) {
      try {
        const text = fs.readFileSync(ymlPath, 'utf8');
        const versionMatch = text.match(/^\s*version:\s*['"]?([^\s'"]+)/m);
        if (versionMatch?.[1]) otaVersion = versionMatch[1];
        const pathMatch = text.match(/^\s*path:\s*['"]?([^\s'"]+)/m);
        const urlMatches = [...text.matchAll(/^\s*-\s*url:\s*['"]?([^\s'"]+)/gm)];
        if (pathMatch?.[1]) addRel(pathMatch[1]);
        for (const m of urlMatches) addRel(m[1]);
      } catch {
        // ignore unreadable feed
      }
    }

    const activeVersion = otaVersion || manifest.version;
    const sameVersion = (rel: string | null | undefined): boolean => {
      if (!rel || !activeVersion) return true;
      return rel.includes(`v${activeVersion}`) || !/v\d+\.\d+\.\d+/.test(rel);
    };

    if (sameVersion(manifest.downloads.setupExe)) addRel(manifest.downloads.setupExe);
    if (sameVersion(manifest.downloads.portableExe)) addRel(manifest.downloads.portableExe);
    if (sameVersion(manifest.downloads.pdfGuide)) addRel(manifest.downloads.pdfGuide);
    if (sameVersion(manifest.downloads.featuresPdf)) addRel(manifest.downloads.featuresPdf);
    addRel(manifest.downloads.readme);
    addRel(manifest.downloads.latestYml);

    // Keep any same-version artifacts already on disk (portable/PDF even if manifest is stale).
    if (activeVersion) {
      const needle = `v${activeVersion}`;
      for (const name of this.listFiles()) {
        if (name.includes(needle)) keep.add(name);
      }
    }

    return keep;
  }

  saveUploadedFile(filename: string, buffer: Buffer): string {
    const safe = this.sanitizeFilename(filename);
    const dir = this.ensureReleasesDir();
    const dest = path.join(dir, safe);
    fs.writeFileSync(dest, buffer);
    return safe;
  }

  /** Stream a full upload to disk without buffering the whole body in RAM. */
  async saveUploadedStream(filename: string, source: NodeJS.ReadableStream): Promise<{ filename: string; bytes: number }> {
    const safe = this.sanitizeFilename(filename);
    const dir = this.ensureReleasesDir();
    const dest = path.join(dir, safe);
    const tmp = `${dest}.uploading`;
    await fs.promises.mkdir(dir, { recursive: true });
    const bytes = await this.pipeToFile(source, tmp);
    await fs.promises.rename(tmp, dest);
    return { filename: safe, bytes };
  }

  /**
   * Accept one chunk of a large release binary (avoids Railway 502 on 80MB+ bodies).
   * Parts land as `<file>.partNNNN` and are assembled when the last chunk arrives.
   */
  async saveUploadedChunk(
    filename: string,
    source: NodeJS.ReadableStream,
    chunkIndex: number,
    chunkTotal: number,
  ): Promise<{ filename: string; bytes: number; complete: boolean }> {
    if (!Number.isInteger(chunkIndex) || !Number.isInteger(chunkTotal) || chunkTotal < 1) {
      throw createAppError('Invalid chunk index/total', 400, 'RELEASE_CHUNK_INVALID');
    }
    if (chunkIndex < 0 || chunkIndex >= chunkTotal) {
      throw createAppError('Chunk index out of range', 400, 'RELEASE_CHUNK_INVALID');
    }

    const safe = this.sanitizeFilename(filename);
    const dir = this.ensureReleasesDir();
    await fs.promises.mkdir(dir, { recursive: true });
    const partPath = path.join(dir, `${safe}.part${String(chunkIndex).padStart(4, '0')}`);
    const bytes = await this.pipeToFile(source, partPath);

    if (chunkIndex < chunkTotal - 1) {
      return { filename: safe, bytes, complete: false };
    }

    // Last chunk — assemble in order (parts are ~4MB; readFile is fine).
    const dest = path.join(dir, safe);
    const tmp = `${dest}.assembling`;
    const out = fs.createWriteStream(tmp);
    let totalBytes = 0;
    try {
      for (let i = 0; i < chunkTotal; i += 1) {
        const part = path.join(dir, `${safe}.part${String(i).padStart(4, '0')}`);
        if (!fs.existsSync(part)) {
          throw createAppError(`Missing chunk ${i} of ${chunkTotal}`, 400, 'RELEASE_CHUNK_MISSING');
        }
        // eslint-disable-next-line no-await-in-loop
        const buf = await fs.promises.readFile(part);
        totalBytes += buf.length;
        // eslint-disable-next-line no-await-in-loop
        await new Promise<void>((resolve, reject) => {
          out.write(buf, (err) => (err ? reject(err) : resolve()));
        });
      }
      await new Promise<void>((resolve, reject) => {
        out.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });
      await fs.promises.rename(tmp, dest);
    } catch (error) {
      out.destroy();
      await fs.promises.rm(tmp, { force: true }).catch(() => undefined);
      throw error;
    }

    for (let i = 0; i < chunkTotal; i += 1) {
      const part = path.join(dir, `${safe}.part${String(i).padStart(4, '0')}`);
      // eslint-disable-next-line no-await-in-loop
      await fs.promises.rm(part, { force: true }).catch(() => undefined);
    }

    return { filename: safe, bytes: totalBytes, complete: true };
  }

  private pipeToFile(source: NodeJS.ReadableStream, destPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      let bytes = 0;
      const out = fs.createWriteStream(destPath);
      source.on('data', (chunk: Buffer | string) => {
        bytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
      });
      source.on('error', (err) => {
        out.destroy();
        fs.promises.rm(destPath, { force: true }).catch(() => undefined);
        reject(err);
      });
      out.on('error', (err) => {
        fs.promises.rm(destPath, { force: true }).catch(() => undefined);
        reject(err);
      });
      out.on('finish', () => resolve(bytes));
      source.pipe(out);
    });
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
        featuresPdf: withUrl(manifest.downloads.featuresPdf),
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
        featuresPdf: downloads.featuresPdf ?? null,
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
