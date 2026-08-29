import { isValidTimeZone } from './dates';
import { normalizeHandle } from './store';

/**
 * Deployment config. When X_AUTH_TOKEN and X_HANDLE are set the app runs
 * unattended: no connect dialog, and a scheduler syncs on its own. Someone
 * else can run their own copy by changing nothing but these two values.
 */
export interface EnvConfig {
  handle: string;
  token: string;
  timeZone: string;
  /** 0 disables the background scheduler. */
  intervalMinutes: number;
}

const DEFAULT_INTERVAL_MINUTES = 30;
/** Below this X starts throttling and the syncs stop returning new data. */
const MIN_INTERVAL_MINUTES = 5;

let warned = false;

export function getEnvConfig(): EnvConfig | null {
  const handle = normalizeHandle(process.env.X_HANDLE);
  const token = process.env.X_AUTH_TOKEN?.trim();
  if (!handle || !token) return null;

  const rawTz = process.env.X_TIMEZONE?.trim();
  const timeZone = rawTz && isValidTimeZone(rawTz) ? rawTz : 'UTC';
  if (!warned && timeZone === 'UTC' && rawTz !== 'UTC') {
    warned = true;
    console.warn(
      '[config] X_TIMEZONE is unset or invalid, falling back to UTC. Days are bucketed in this zone, so late-night posts will land on the wrong square unless you set it (e.g. X_TIMEZONE=Asia/Kolkata).',
    );
  }

  const rawInterval = Number(process.env.SYNC_INTERVAL_MINUTES);
  const intervalMinutes = Number.isFinite(rawInterval)
    ? rawInterval <= 0
      ? 0
      : Math.max(MIN_INTERVAL_MINUTES, Math.floor(rawInterval))
    : DEFAULT_INTERVAL_MINUTES;

  return { handle, token, timeZone, intervalMinutes };
}
