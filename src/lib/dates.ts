/**
 * Every date in this app is a "day key" — a 'YYYY-MM-DD' string in the *user's*
 * timezone, never UTC. A post made at 01:30 IST is 20:00 UTC the previous day,
 * so keying off the raw ISO string puts it on the wrong heatmap square.
 */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** 'YYYY-MM-DD' for an instant, as seen in `timeZone`. */
export function toZonedDay(instant: Date | string | number, timeZone: string): string | null {
  const d = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(d.getTime())) return null;
  // en-CA with 2-digit parts renders exactly as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function todayIn(timeZone: string): string {
  return toZonedDay(new Date(), timeZone) ?? new Date().toISOString().slice(0, 10);
}

/** Day-key arithmetic done in UTC so it is immune to DST and offsets. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/**
 * A day key -> a Date at *local* midnight.
 * react-calendar-heatmap anchors its grid with `new Date(y, m, d)` (local
 * midnight) but parses string values with `new Date(str)` (UTC midnight).
 * Mixing the two shifts every square by a day in negative-offset timezones,
 * so we always hand the component real Date objects built the same way it
 * builds its own.
 */
export function dayToLocalDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isDayKey(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/**
 * "5m ago" / "2h ago" — coarse on purpose, this is ambient status text.
 * `now` is passed in rather than read from the clock so the function stays
 * pure and safe to call during render; see useNowMinute.
 */
export function relativeTime(iso: string | null, now: number): string {
  if (!iso || !now) return 'never';
  const mins = Math.round((now - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(mins)) return 'never';
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}
