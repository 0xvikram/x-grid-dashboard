import { NextResponse } from 'next/server';
import { getEnvConfig } from '@/lib/config';
import { isValidTimeZone } from '@/lib/dates';
import { toPayload } from '@/lib/payload';
import { normalizeHandle } from '@/lib/store';
import { resolveToken, syncAndStore } from '@/lib/sync-runner';

// Puppeteer needs the Node runtime and a real browser launch takes a while.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    const parsed = await req.json();
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
  } catch {
    // An empty body is fine when the deployment is configured by environment.
  }

  const env = getEnvConfig();
  const handle = normalizeHandle(body.handle) ?? env?.handle ?? null;
  if (!handle) {
    return NextResponse.json(
      { error: 'Enter a valid X handle (letters, numbers and underscores).' },
      { status: 400 },
    );
  }

  const rawTz = body.timeZone;
  const timeZone =
    typeof rawTz === 'string' && isValidTimeZone(rawTz)
      ? rawTz
      : (env?.timeZone ?? 'UTC');

  const provided = typeof body.token === 'string' ? body.token : undefined;
  const token = await resolveToken(handle, provided);
  if (!token) {
    return NextResponse.json(
      { error: 'No auth_token available — connect the account, or set X_AUTH_TOKEN.' },
      { status: 400 },
    );
  }

  // A token that came from the environment belongs to the environment; don't
  // copy it into the data directory.
  const fromEnv = !provided && env?.token === token;
  const outcome = await syncAndStore({ handle, token, timeZone, persistToken: !fromEnv });

  if (!outcome.ok) {
    return NextResponse.json(
      { error: outcome.error, account: toPayload(outcome.account) },
      { status: outcome.code === 'bad_token' ? 401 : 502 },
    );
  }

  return NextResponse.json({
    success: true,
    added: outcome.added,
    scanned: outcome.scanned,
    rateLimited: outcome.rateLimited,
    reachedWindowStart: outcome.reachedWindowStart,
    source: outcome.source,
    account: toPayload(outcome.account),
  });
}
