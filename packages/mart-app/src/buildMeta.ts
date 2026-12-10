/**
 * Deploy/build identity shown in the app chrome.
 * Web: stamped at Vite/Docker build via VITE_APP_VERSION + VITE_APP_BUILD_AT.
 * POS: call setAppBuildMeta() from desktop app-meta on boot.
 * Display timezone is always IST (Asia/Kolkata).
 */

export interface AppBuildMeta {
  version: string;
  /** ISO date YYYY-MM-DD or full ISO datetime */
  buildAt: string;
  /** e.g. "10 DEC 26" (IST) */
  dateText: string;
  /** e.g. "15:24" — null when only a date was stamped */
  timeText: string | null;
  /** e.g. "v1.6.0 · Updated 10 DEC 26 · 15:24 IST" */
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

const IST = 'Asia/Kolkata';

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format an instant in IST parts. */
function formatIstParts(date: Date): { dateText: string; timeText: string } {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';

  const day = get('day');
  const monthRaw = get('month');
  const year = get('year');
  const hour = get('hour');
  const minute = get('minute');

  const monthIdx = MONTHS.findIndex((m) => m.toLowerCase() === monthRaw.toLowerCase().slice(0, 3));
  const month = monthIdx >= 0 ? MONTHS[monthIdx] : monthRaw.slice(0, 3);

  return {
    dateText: `${pad2(Number(day) || 0)} ${month} ${String(year).slice(-2)}`,
    timeText: `${pad2(Number(hour) || 0)}:${pad2(Number(minute) || 0)}`,
  };
}

function parseBuildAt(raw: string): { dateText: string; timeText: string | null; buildAt: string } {
  const value = raw.trim();
  if (!value) {
    const now = new Date();
    const ist = formatIstParts(now);
    return { buildAt: now.toISOString(), dateText: ist.dateText, timeText: ist.timeText };
  }

  // Date-only: YYYY-MM-DD — treat as calendar day in IST (no clock time).
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return {
      buildAt: value,
      dateText: `${pad2(d)} ${MONTHS[m - 1]} ${String(y).slice(-2)}`,
      timeText: null,
    };
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    const ist = formatIstParts(parsed);
    return {
      buildAt: parsed.toISOString(),
      dateText: ist.dateText,
      timeText: ist.timeText,
    };
  }

  return { buildAt: value, dateText: value, timeText: null };
}

function formatLabel(version: string, dateText: string, timeText: string | null): string {
  return timeText
    ? `v${version} · Updated ${dateText} · ${timeText} IST`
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
  // If POS passes date+time without zone, interpret as IST (+05:30).
  const buildAt =
    time && date
      ? /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? `${date}T${time.length === 5 ? `${time}:00` : time}+05:30`
        : date
      : date || new Date().toISOString();
  override = makeMeta(version, buildAt);
}

export function getAppBuildMeta(): AppBuildMeta {
  return override ?? readEnvMeta();
}
