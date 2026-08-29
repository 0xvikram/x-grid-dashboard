import { promises as fs } from 'fs';
import path from 'path';
import { isDayKey } from './dates';

/**
 * Tiny JSON store on disk. The whole point is that a sync *accumulates*:
 * X only lets you scroll back so far before it rate-limits, so each sync
 * merges into what we already know instead of replacing it.
 */

const DATA_DIR = path.join(process.cwd(), '.data');
const TOKEN_DIR = path.join(DATA_DIR, 'tokens');

export interface DayCounts {
  posts: number;
  replies: number;
  reposts: number;
}

export interface Account {
  handle: string;
  userId: string | null;
  name: string;
  avatar: string;
  timeZone: string;
  /** day key -> counts */
  days: Record<string, DayCounts>;
  /** tweet id -> day key. Makes repeat syncs idempotent. */
  seen: Record<string, string>;
  lastSyncAt: string | null;
  lastSyncError: string | null;
}

export function emptyAccount(handle: string, timeZone: string): Account {
  return {
    handle,
    userId: null,
    name: handle,
    avatar: '',
    timeZone,
    days: {},
    seen: {},
    lastSyncAt: null,
    lastSyncError: null,
  };
}

/** X handles are [A-Za-z0-9_]{1,15}; anything else is a path-traversal attempt. */
export function normalizeHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const h = raw.trim().replace(/^@/, '').replace(/^https?:\/\/(x|twitter)\.com\//i, '');
  return /^[A-Za-z0-9_]{1,15}$/.test(h) ? h : null;
}

function accountPath(handle: string) {
  return path.join(DATA_DIR, `${handle.toLowerCase()}.json`);
}

function tokenPath(handle: string) {
  return path.join(TOKEN_DIR, `${handle.toLowerCase()}.txt`);
}

export async function readAccount(handle: string): Promise<Account | null> {
  try {
    const raw = await fs.readFile(accountPath(handle), 'utf8');
    const parsed = JSON.parse(raw) as Account;
    if (!parsed || typeof parsed !== 'object') return null;
    parsed.days ??= {};
    parsed.seen ??= {};
    return parsed;
  } catch {
    return null;
  }
}

export async function writeAccount(account: Account): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const target = accountPath(account.handle);
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(account, null, 2), 'utf8');
  await fs.rename(tmp, target); // atomic; a crash mid-write can't corrupt the store
}

export async function deleteAccount(handle: string): Promise<void> {
  await Promise.allSettled([
    fs.rm(accountPath(handle), { force: true }),
    fs.rm(tokenPath(handle), { force: true }),
  ]);
}

/**
 * The auth_token is a full session credential. It has to be stored for
 * background re-syncs to work at all, so it lives in its own 0600 file
 * outside the account JSON that the API hands back to the browser.
 */
export async function saveToken(handle: string, token: string): Promise<void> {
  await fs.mkdir(TOKEN_DIR, { recursive: true, mode: 0o700 });
  await fs.writeFile(tokenPath(handle), token, { encoding: 'utf8', mode: 0o600 });
}

export async function readToken(handle: string): Promise<string | null> {
  try {
    const t = (await fs.readFile(tokenPath(handle), 'utf8')).trim();
    return t || null;
  } catch {
    return null;
  }
}

export interface HarvestedTweet {
  id: string;
  /** day key in the account's timezone */
  day: string;
  kind: 'post' | 'reply' | 'repost';
}

/** Merge a sync's results in, skipping tweets we already counted. */
export function mergeTweets(account: Account, tweets: HarvestedTweet[]): number {
  let added = 0;
  for (const t of tweets) {
    if (!isDayKey(t.day)) continue;
    if (account.seen[t.id]) continue;
    account.seen[t.id] = t.day;
    const bucket = (account.days[t.day] ??= { posts: 0, replies: 0, reposts: 0 });
    if (t.kind === 'reply') bucket.replies += 1;
    else if (t.kind === 'repost') bucket.reposts += 1;
    else bucket.posts += 1;
    added += 1;
  }
  return added;
}

/**
 * If the user changes timezone, previously stored day keys were computed
 * against the old zone. We can't re-derive them without the raw timestamps,
 * so we keep the old buckets and only note the change.
 */
export function dayTotal(c: DayCounts | undefined): number {
  if (!c) return 0;
  return c.posts + c.replies + c.reposts;
}
