/**
 * Deploy/build identity shown in the app chrome.
 * Web: stamped at Vite/Docker build via VITE_APP_VERSION + VITE_APP_BUILD_AT.
 * POS: call setAppBuildMeta() from desktop app-meta on boot.
 */

export interface AppBuildMeta {
  version: string;
  /** ISO date YYYY-MM-DD or full ISO datetime */
  buildAt: string;
  /** e.g. "10 Dec 2026" */
  dateText: string;
  /** e.g. "15:24" — null when only a date was stamped */
  timeText: string | null;
  /** e.g. "v1.6.0 · Updated 10 Dec 2026 · 15:24" */
  label: string;
}

type ViteEnvBag = {
  env?: {
    VITE_APP_VERSION?: string;
    VITE_APP_BUILD_AT?: string;
    VITE_APP_BUILD_DATE?: string;
  };
};

let override: AppBuildMeta | null = null;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseBuildAt(raw: string): { dateText: string; timeText: string | null; buildAt: string } {
  const value = raw.trim();
  if (!value) {
    const now = new Date();
    return {
      buildAt: now.toISOString(),
      dateText: `${pad2(now.getUTCDate())} ${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`,
      timeText: `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}`,
    };
  }

  // Date-only: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return {
      buildAt: value,
      dateText: `${pad2(d)} ${MONTHS[m - 1]} ${y}`,
      timeText: null,
    };
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      buildAt: parsed.toISOString(),
      dateText: `${pad2(parsed.getUTCDate())} ${MONTHS[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`,
      timeText: `${pad2(parsed.getUTCHours())}:${pad2(parsed.getUTCMinutes())}`,
    };
  }

  return { buildAt: value, dateText: value, timeText: null };
}

function formatLabel(version: string, dateText: string, timeText: string | null): string {
  return timeText
    ? `v${version} · Updated ${dateText} · ${timeText}`
    : `v${version} · Updated ${dateText}`;
}

function makeMeta(version: string, buildAtRaw: string): AppBuildMeta {
  const stamped = parseBuildAt(buildAtRaw);
  return {
    version,
    buildAt: stamped.buildAt,
    dateText: stamped.dateText,
    timeText: stamped.timeText,
    label: formatLabel(version, stamped.dateText, stamped.timeText),
  };
}

function readEnvMeta(): AppBuildMeta {
  const env = (import.meta as ViteEnvBag).env;
  const version = (env?.VITE_APP_VERSION || '0.0.0-dev').trim() || '0.0.0-dev';
  const buildAt =
    (env?.VITE_APP_BUILD_AT || env?.VITE_APP_BUILD_DATE || '').trim() || new Date().toISOString();
  return makeMeta(version, buildAt);
}

/** Override build meta (desktop POS uses packaged app-meta). */
export function setAppBuildMeta(meta: {
  version: string;
  buildDate: string;
  buildTime?: string;
}): void {
  const version = meta.version.trim() || '0.0.0';
  const date = meta.buildDate.trim();
  const time = meta.buildTime?.trim();
  const buildAt =
    time && date
      ? /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? `${date}T${time.length === 5 ? `${time}:00` : time}Z`
        : date
      : date || new Date().toISOString();
  override = makeMeta(version, buildAt);
}

export function getAppBuildMeta(): AppBuildMeta {
  return override ?? readEnvMeta();
}
