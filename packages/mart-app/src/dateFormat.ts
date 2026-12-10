/** Display dates as `10 DEC 26` across the app. */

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

/** Parse ISO / date-only / Date for display (date-only stays calendar-local). */
export function parseDisplayDate(
  value: string | Date | number | null | undefined,
): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const raw = String(value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** `10 DEC 26` */
export function formatDateDisplay(
  value: string | Date | number | null | undefined,
  empty = '—',
): string {
  const d = parseDisplayDate(value);
  if (!d) return empty;
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}

/** `10 DEC 26 14:30` */
export function formatDateTimeDisplay(
  value: string | Date | number | null | undefined,
  empty = '—',
): string {
  const d = parseDisplayDate(value);
  if (!d) return empty;
  return `${formatDateDisplay(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
