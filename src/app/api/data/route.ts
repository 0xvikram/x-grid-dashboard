import { NextResponse } from 'next/server';
import { toPayload } from '@/lib/payload';
import { deleteAccount, normalizeHandle, readAccount, readToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Stored history, so a page refresh doesn't lose the account. */
export async function GET(req: Request) {
  const handle = normalizeHandle(new URL(req.url).searchParams.get('handle'));
  if (!handle) return NextResponse.json({ error: 'Missing handle.' }, { status: 400 });

  const account = await readAccount(handle);
  if (!account) return NextResponse.json({ error: 'Not connected.' }, { status: 404 });

  return NextResponse.json({
    account: toPayload(account),
    hasToken: (await readToken(handle)) !== null,
  });
}

export async function DELETE(req: Request) {
  const handle = normalizeHandle(new URL(req.url).searchParams.get('handle'));
  if (!handle) return NextResponse.json({ error: 'Missing handle.' }, { status: 400 });
  await deleteAccount(handle);
  return NextResponse.json({ success: true });
}
