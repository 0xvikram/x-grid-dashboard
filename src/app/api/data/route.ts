import { NextResponse } from 'next/server';
import { getEnvConfig } from '@/lib/config';
import { emptyAccount, deleteAccount, normalizeHandle, readAccount, readToken } from '@/lib/store';
import { toPayload } from '@/lib/payload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stored history, so a refresh doesn't lose the account. With no `handle` it
 * falls back to the deployment's configured account, which is what lets an
 * env-configured instance render with no client state at all.
 */
export async function GET(req: Request) {
  const env = getEnvConfig();
  const handle = normalizeHandle(new URL(req.url).searchParams.get('handle')) ?? env?.handle ?? null;
  if (!handle) return NextResponse.json({ error: 'Missing handle.' }, { status: 400 });

  const envOwnsHandle = env?.handle.toLowerCase() === handle.toLowerCase();
  const account = await readAccount(handle);

  // An env-configured instance that has never synced still has an account to
  // show — empty, but with the right identity and a sync already scheduled.
  if (!account) {
    if (!envOwnsHandle) return NextResponse.json({ error: 'Not connected.' }, { status: 404 });
    return NextResponse.json({
      account: toPayload(emptyAccount(handle, env.timeZone)),
      hasToken: true,
      envConfigured: true,
      syncIntervalMinutes: env.intervalMinutes,
    });
  }

  return NextResponse.json({
    account: toPayload(account),
    hasToken: envOwnsHandle || (await readToken(handle)) !== null,
    envConfigured: envOwnsHandle,
    syncIntervalMinutes: envOwnsHandle ? env.intervalMinutes : 0,
  });
}

export async function DELETE(req: Request) {
  const handle = normalizeHandle(new URL(req.url).searchParams.get('handle'));
  if (!handle) return NextResponse.json({ error: 'Missing handle.' }, { status: 400 });

  // Refuse to "disconnect" an account the environment owns: the token would
  // come straight back on the next sync and only the history would be lost.
  if (getEnvConfig()?.handle.toLowerCase() === handle.toLowerCase()) {
    return NextResponse.json(
      { error: 'This account is configured by environment; remove X_AUTH_TOKEN to disconnect it.' },
      { status: 409 },
    );
  }

  await deleteAccount(handle);
  return NextResponse.json({ success: true });
}
