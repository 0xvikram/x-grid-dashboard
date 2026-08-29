"use client";

import { relativeTime } from '@/lib/dates';
import { useNowMinute } from '@/lib/useNow';
import type { AccountPayload } from '@/lib/payload';

/** Past this, the stored data is old enough to be worth re-syncing. */
const FRESH_FOR_MS = 30 * 60 * 1000;

export default function Footer({
  account,
  autoSyncMinutes = 0,
}: {
  account: AccountPayload | null;
  /** 0 when no background scheduler is running. */
  autoSyncMinutes?: number;
}) {
  const now = useNowMinute();
  const lastSync = account?.lastSyncAt ?? null;
  const age = lastSync && now ? now - Date.parse(lastSync) : null;

  const state: 'live' | 'stale' | 'idle' = !account
    ? 'idle'
    : age !== null && age < FRESH_FOR_MS
      ? 'live'
      : 'stale';

  const color = state === 'live' ? '#1d9bf0' : state === 'stale' ? '#f59e0b' : '#71767b';
  const label =
    state === 'idle' ? 'Not connected' : lastSync ? `Synced ${relativeTime(lastSync, now)}` : 'Never synced';

  return (
    <footer className="mt-14 sm:mt-20">
      {/* A hairline that fades at both ends reads softer than a full-width rule. */}
      <div className="h-px bg-gradient-to-r from-transparent via-[#2f3336] to-transparent" />

      <div className="flex flex-col gap-5 pt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2f3336] text-[#71767b] transition-colors hover:text-[#e7e9ea]">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" aria-hidden="true" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 22.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
          </span>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-[#e7e9ea]">X-Grid</p>
            <p className="text-[11px] text-[#71767b]">Consistency, one square at a time.</p>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 sm:items-end">
          <span className="inline-flex items-center gap-2 text-[11px] text-[#71767b]">
            <span className="relative flex h-1.5 w-1.5 shrink-0">
              {state === 'live' && (
                <span
                  className="xg-ping absolute inline-flex h-full w-full rounded-full"
                  style={{ backgroundColor: color }}
                />
              )}
              <span
                className="relative inline-flex h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: color }}
              />
            </span>
            {label}
          </span>
          <p className="text-[11px] text-[#71767b]">
            {autoSyncMinutes > 0 ? `Auto-syncs every ${autoSyncMinutes}m · ` : ''}
            no X API{account ? ` · ${account.timeZone}` : ''}
          </p>
        </div>
      </div>
    </footer>
  );
}
