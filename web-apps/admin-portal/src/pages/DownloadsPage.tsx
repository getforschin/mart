import { useCallback, useEffect, useState } from 'react';
import { MartLoader } from '@mart/app';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

interface ReleaseDownloads {
  setupExe: string | null;
  portableExe: string | null;
  pdfGuide: string | null;
  featuresPdf: string | null;
  readme: string | null;
  latestYml: string | null;
}

interface ReleaseHistoryEntry {
  version: string;
  buildDate: string;
  changelog: string[];
}

interface LatestRelease {
  version: string;
  buildDate: string;
  productName: string;
  changelog: string[];
  comingSoon: string[];
  minSupportedVersion: string;
  mandatory: boolean;
  downloads: ReleaseDownloads;
  history: ReleaseHistoryEntry[];
  publishedAt: string;
  baseUrl: string;
  otaFeedUrl: string;
  notes: string;
}

function DownloadLink({
  href,
  label,
  hint,
}: {
  href: string | null;
  label: string;
  hint: string;
}): JSX.Element {
  if (!href) {
    return (
      <div className="downloads-card downloads-card--disabled">
        <strong>{label}</strong>
        <span>Not published yet</span>
        <small>{hint}</small>
      </div>
    );
  }
  return (
    <a className="downloads-card" href={href} target="_blank" rel="noreferrer">
      <strong>{label}</strong>
      <span>Download</span>
      <small>{hint}</small>
    </a>
  );
}

export function DownloadsPage(): JSX.Element {
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE}/api/v1/pos/releases/latest`);
      if (!response.ok) {
        throw new Error((await response.text()) || `HTTP ${response.status}`);
      }
      setRelease((await response.json()) as LatestRelease);
    } catch (err) {
      setRelease(null);
      setError(err instanceof Error ? err.message : 'Failed to load releases');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="downloads-page">
      <header className="downloads-page__header">
        <div>
          <h1>POS Downloads</h1>
          <p>Installer, portable EXE, install + feature PDFs, and release notes for store PCs.</p>
        </div>
        <button type="button" className="downloads-page__refresh" onClick={() => void load()} disabled={loading}>
          {loading ? <MartLoader variant="inline" label="Refreshing…" /> : 'Refresh'}
        </button>
      </header>

      {error ? <p className="downloads-page__error">{error}</p> : null}
      {loading && !release ? <MartLoader label="Loading latest release…" /> : null}

      {release ? (
        <>
          <section className="downloads-page__meta">
            <div>
              <span className="downloads-page__label">Latest released</span>
              <strong>
                {release.productName} v{release.version}
              </strong>
              <span>
                Build {release.buildDate}
                {release.mandatory ? ' · mandatory update' : ''}
              </span>
            </div>
            <p className="downloads-page__notes">{release.notes}</p>
          </section>

          <section className="downloads-grid">
            <DownloadLink
              href={release.downloads.setupExe}
              label="Setup.exe (recommended)"
              hint="Install once for automatic OTA updates. Keeps the same local store data."
            />
            <DownloadLink
              href={release.downloads.portableExe}
              label="Portable EXE"
              hint="USB / emergency. Does not auto-update — use Setup for production counters."
            />
            <DownloadLink
              href={release.downloads.pdfGuide}
              label="Installation PDF"
              hint="Step-by-step guide for the store PC."
            />
            <DownloadLink
              href={release.downloads.featuresPdf}
              label="Feature guide PDF"
              hint="All modules: billing, packing, stock, reports, sync, Help map."
            />
            <DownloadLink
              href={release.downloads.readme}
              label="README"
              hint="Version check, login hints, and support log export."
            />
          </section>

          <section className="downloads-section">
            <h2>What’s new in v{release.version}</h2>
            {release.changelog.length > 0 ? (
              <ul>
                {release.changelog.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="downloads-page__muted">No changelog entries published.</p>
            )}
          </section>

          <section className="downloads-section">
            <h2>Coming soon</h2>
            {release.comingSoon.length > 0 ? (
              <ul>
                {release.comingSoon.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="downloads-page__muted">No roadmap items listed.</p>
            )}
          </section>

          {release.history.length > 0 ? (
            <section className="downloads-section">
              <h2>Earlier releases</h2>
              <div className="downloads-history">
                {release.history.map((entry) => (
                  <article key={`${entry.version}-${entry.buildDate}`}>
                    <h3>
                      v{entry.version} · {entry.buildDate}
                    </h3>
                    <ul>
                      {entry.changelog.map((item) => (
                        <li key={`${entry.version}-${item}`}>{item}</li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
