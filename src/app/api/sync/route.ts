import { NextResponse } from 'next/server';
import { isValidTimeZone } from '@/lib/dates';
import { toPayload, WINDOW_DAYS } from '@/lib/payload';
import {
  emptyAccount,
  mergeTweets,
  normalizeHandle,
  readAccount,
  readToken,
  saveToken,
  writeAccount,
} from '@/lib/store';
import { SyncError, syncAccount } from '@/lib/x-client';

// Puppeteer needs the Node runtime and a real browser launch takes a while.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * One sync per handle at a time. Two concurrent Chrome launches against the
 * same session both get throttled by X and race on the store file.
 */
const inFlight = new Map<string, Promise<Response>>();

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { handle: rawHandle, token: rawToken, timeZone: rawTz } =
    (body ?? {}) as Record<string, unknown>;

  const handle = normalizeHandle(rawHandle);
  if (!handle) {
    return NextResponse.json(
      { error: 'Enter a valid X handle (letters, numbers and underscores).' },
      { status: 400 },
    );
  }

  const timeZone =
    typeof rawTz === 'string' && isValidTimeZone(rawTz) ? rawTz : 'UTC';

  // A re-sync reuses the stored token, so the phone-posted tweets can be
  // picked up later without pasting the cookie again.
  const token =
    (typeof rawToken === 'string' && rawToken.trim()) || (await readToken(handle));
  if (!token) {
    return NextResponse.json(
      { error: 'No auth_token on file for this account — connect it again.' },
      { status: 400 },
    );
  }

  const existing = inFlight.get(handle);
  if (existing) return existing.then((r) => r.clone());

  const job = runSync(handle, token, timeZone).finally(() => inFlight.delete(handle));
  inFlight.set(handle, job);
  return job.then((r) => r.clone());
}

async function runSync(handle: string, token: string, timeZone: string): Promise<Response> {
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
      ? 'X rate-limited the sync partway through; run it again in a few minutes to reach further back.'
      : null;

    await Promise.all([writeAccount(account), saveToken(handle, token)]);

    return NextResponse.json({
      success: true,
      added,
      scanned: result.tweets.length,
      reachedWindowStart: result.reachedWindowStart,
      rateLimited: result.rateLimited,
      source: result.source,
      account: toPayload(account),
    });
  } catch (err) {
    const message =
      err instanceof SyncError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Sync failed.';
    const status = err instanceof SyncError && err.code === 'bad_token' ? 401 : 502;

    account.lastSyncError = message;
    await writeAccount(account).catch(() => {});

    console.error(`[sync] @${handle} failed:`, err);
    return NextResponse.json(
      { error: message, account: toPayload(account) },
      { status },
    );
  }
}
