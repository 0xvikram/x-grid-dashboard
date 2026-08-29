import { getEnvConfig } from './config';
import {
  emptyAccount,
  mergeTweets,
  readAccount,
  readToken,
  saveToken,
  writeAccount,
  type Account,
} from './store';
import { SyncError, syncAccount } from './x-client';
import { WINDOW_DAYS } from './payload';

export type SyncOutcome =
  | {
      ok: true;
      account: Account;
      added: number;
      scanned: number;
      rateLimited: boolean;
      reachedWindowStart: boolean;
      source: 'graphql' | 'dom';
    }
  | { ok: false; account: Account; error: string; code: string };

/**
 * One sync per handle at a time, shared by the API route and the background
 * scheduler — two concurrent Chrome launches against the same session just get
 * each other throttled and race on the store file.
 */
const inFlight = new Map<string, Promise<SyncOutcome>>();

/** body token > token saved from a previous connect > deployment env token. */
export async function resolveToken(handle: string, provided?: string): Promise<string | null> {
  if (provided && provided.trim()) return provided.trim();
  const stored = await readToken(handle);
  if (stored) return stored;
  const env = getEnvConfig();
  if (env && env.handle.toLowerCase() === handle.toLowerCase()) return env.token;
  return null;
}

export function syncAndStore(opts: {
  handle: string;
  token: string;
  timeZone: string;
  /** Env-provided tokens are not written to disk; the environment owns them. */
  persistToken?: boolean;
}): Promise<SyncOutcome> {
  const key = opts.handle.toLowerCase();
  const existing = inFlight.get(key);
  if (existing) return existing;

  const job = run(opts).finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

async function run({
  handle,
  token,
  timeZone,
  persistToken = true,
}: {
  handle: string;
  token: string;
  timeZone: string;
  persistToken?: boolean;
}): Promise<SyncOutcome> {
  const account = (await readAccount(handle)) ?? emptyAccount(handle, timeZone);
  account.timeZone = timeZone;

  try {
    const result = await syncAccount({ handle, token, timeZone, windowDays: WINDOW_DAYS });
    const added = mergeTweets(account, result.tweets);

    if (result.profile.userId) account.userId = result.profile.userId;
    if (result.profile.name) account.name = result.profile.name;
    if (result.profile.avatar) account.avatar = result.profile.avatar;
    account.lastSyncAt = new Date().toISOString();
    account.lastSyncError = result.rateLimited
      ? 'X rate-limited the sync partway through; the next run will pick up where it left off.'
      : null;

    await writeAccount(account);
    if (persistToken) await saveToken(handle, token);

    return {
      ok: true,
      account,
      added,
      scanned: result.tweets.length,
      rateLimited: result.rateLimited,
      reachedWindowStart: result.reachedWindowStart,
      source: result.source,
    };
  } catch (err) {
    const error =
      err instanceof SyncError ? err.message : err instanceof Error ? err.message : 'Sync failed.';
    const code = err instanceof SyncError ? err.code : 'unknown';

    account.lastSyncError = error;
    await writeAccount(account).catch(() => {});
    console.error(`[sync] @${handle} failed:`, err);

    return { ok: false, account, error, code };
  }
}
