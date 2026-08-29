import { computeStats, toSeries, type HeatmapPoint, type Stats } from './stats';
import type { Account } from './store';

export const WINDOW_DAYS = 365;

export interface AccountPayload {
  handle: string;
  name: string;
  avatar: string;
  timeZone: string;
  data: HeatmapPoint[];
  stats: Stats;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  oldestDay: string | null;
}

/** Never include the stored auth_token in anything we hand the browser. */
export function toPayload(account: Account): AccountPayload {
  const days = Object.keys(account.days).sort();
  return {
    handle: account.handle,
    name: account.name,
    avatar: account.avatar,
    timeZone: account.timeZone,
    data: toSeries(account, WINDOW_DAYS),
    stats: computeStats(account, WINDOW_DAYS),
    lastSyncAt: account.lastSyncAt,
    lastSyncError: account.lastSyncError,
    oldestDay: days[0] ?? null,
  };
}
