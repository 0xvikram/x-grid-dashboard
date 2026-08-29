"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import XGridHeatmap from '@/components/XGridHeatmap';
import {
  Activity,
  Flame,
  MessageSquare,
  PenLine,
  X,
  Loader2,
  LogOut,
  Eye,
  EyeOff,
  RefreshCw,
  AlertTriangle,
  Info,
  Check,
} from 'lucide-react';
import Footer from '@/components/Footer';
import { relativeTime } from '@/lib/dates';
import { useNowMinute } from '@/lib/useNow';
import type { AccountPayload } from '@/lib/payload';

const HANDLE_KEY = 'xgrid:handle';
/** How old the stored sync may be before the page quietly refreshes it. */
const STALE_MS = 15 * 60 * 1000;

type Banner = { kind: 'error' | 'warn' | 'ok'; text: string } | null;

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function StatCard({
  icon,
  tint,
  title,
  value,
  sub,
}: {
  icon: React.ReactNode;
  tint: string;
  title: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="p-3.5 sm:p-5 bg-[#0a0a0b] border border-[#2f3336] rounded-2xl">
      <div className={`flex items-center gap-1.5 sm:gap-2 mb-1.5 sm:mb-2 ${tint}`}>
        {icon}
        <h2 className="text-[11px] sm:text-sm font-medium truncate">{title}</h2>
      </div>
      <p className="text-xl sm:text-3xl font-bold tabular-nums leading-tight">{value}</p>
      <p className="mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-[#71767b] truncate">{sub}</p>
    </div>
  );
}

export default function Home() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [handle, setHandle] = useState('');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [account, setAccount] = useState<AccountPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [autoSyncMinutes, setAutoSyncMinutes] = useState(0);

  const syncingRef = useRef(false);
  const now = useNowMinute();

  const runSync = useCallback(async (targetHandle: string, authToken?: string) => {
    if (syncingRef.current) return false;
    syncingRef.current = true;
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: targetHandle, token: authToken, timeZone: browserTimeZone() }),
      });
      const result = await res.json();

      // Even a failed sync returns whatever history is already on file.
      if (result.account) setAccount(result.account);

      if (!res.ok || !result.success) {
        setBanner({ kind: 'error', text: result.error ?? 'Sync failed.' });
        return false;
      }

      localStorage.setItem(HANDLE_KEY, targetHandle);
      setIsModalOpen(false);
      setToken('');
      setBanner(
        result.rateLimited
          ? {
              kind: 'warn',
              text: `Saved ${result.added} new ${result.added === 1 ? 'entry' : 'entries'}, but X rate-limited the sync partway through. Hit refresh again in a few minutes to reach further back.`,
            }
          : {
              kind: 'ok',
              text:
                result.added > 0
                  ? `Added ${result.added} new ${result.added === 1 ? 'entry' : 'entries'}.`
                  : 'Already up to date.',
            },
      );
      return true;
    } catch {
      setBanner({ kind: 'error', text: 'Could not reach the sync service. Is the dev server still running?' });
      return false;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, []);

  // Restore the connected account on load, then top it up if it's stale.
  // This is what makes posts written on your phone show up without you
  // pasting the cookie again.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = localStorage.getItem(HANDLE_KEY);
        // With no handle the API answers for the env-configured account, so a
        // deployment with X_AUTH_TOKEN set renders with no client state.
        let res = await fetch(saved ? `/api/data?handle=${encodeURIComponent(saved)}` : '/api/data');
        if (!res.ok && saved) {
          localStorage.removeItem(HANDLE_KEY);
          res = await fetch('/api/data');
        }
        if (!res.ok) return;

        const payload = await res.json();
        if (cancelled) return;
        setAccount(payload.account);
        setHandle(payload.account.handle);
        setEnvConfigured(Boolean(payload.envConfigured));
        setAutoSyncMinutes(payload.syncIntervalMinutes ?? 0);

        const last = payload.account.lastSyncAt;
        const age = last ? Date.now() - Date.parse(last) : Infinity;
        if (payload.hasToken && age > STALE_MS) void runSync(payload.account.handle);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runSync]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSync(handle.trim().replace(/^@/, ''), token);
  };

  const handleLogout = async () => {
    const current = account?.handle;
    localStorage.removeItem(HANDLE_KEY);
    setAccount(null);
    setHandle('');
    setToken('');
    setBanner(null);
    if (current) await fetch(`/api/data?handle=${encodeURIComponent(current)}`, { method: 'DELETE' });
  };

  const s = account?.stats;
  const bannerStyles: Record<NonNullable<Banner>['kind'], string> = {
    error: 'border-red-900/60 bg-red-950/40 text-red-200',
    warn: 'border-amber-900/60 bg-amber-950/30 text-amber-200',
    ok: 'border-[#2f3336] bg-[#16181c] text-[#71767b]',
  };
  const bannerIcon = { error: AlertTriangle, warn: Info, ok: Check };

  return (
    <div className="min-h-screen bg-black text-[#e7e9ea] font-[family-name:var(--font-geist-sans)]">
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6 lg:px-8">
        <header className="sticky top-0 z-30 -mx-4 flex items-center justify-between gap-3 border-b border-[#2f3336] bg-black/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 sm:py-4 lg:-mx-8 lg:px-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-black sm:h-9 sm:w-9">
              <svg viewBox="0 0 24 24" className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" fill="currentColor">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 22.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </div>
            <h1 className="truncate text-lg font-bold tracking-tight sm:text-xl">X-Grid</h1>
          </div>

          {account ? (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <div className="flex items-center gap-2 rounded-full border border-[#2f3336] bg-[#16181c] py-1 pl-1 pr-2 sm:pr-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={account.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(account.handle)}&background=1d9bf0&color=fff`}
                  alt=""
                  className="h-7 w-7 rounded-full border border-[#2f3336] object-cover"
                />
                <div className="hidden min-w-0 flex-col justify-center leading-tight sm:flex">
                  <span className="truncate text-sm font-bold">{account.name}</span>
                  <span className="truncate text-xs text-[#71767b]">@{account.handle}</span>
                </div>
              </div>
              <button
                onClick={() => void runSync(account.handle)}
                disabled={syncing}
                aria-label="Sync now"
                title="Sync now"
                className="rounded-full border border-[#2f3336] bg-[#16181c] p-2 text-[#71767b] transition-colors hover:bg-[#2f3336] hover:text-[#e7e9ea] disabled:opacity-50"
              >
                <RefreshCw size={17} className={syncing ? 'animate-spin' : undefined} />
              </button>
              {!envConfigured && (
                <button
                  onClick={() => void handleLogout()}
                  aria-label="Disconnect and delete stored data"
                  title="Disconnect and delete stored data"
                  className="rounded-full border border-[#2f3336] bg-[#16181c] p-2 text-[#71767b] transition-colors hover:bg-[#2f3336] hover:text-[#e7e9ea]"
                >
                  <LogOut size={17} />
                </button>
              )}
            </div>
          ) : (
            <button
              onClick={() => setIsModalOpen(true)}
              disabled={syncing || loading}
              className="shrink-0 rounded-full bg-white px-4 py-2 text-xs font-bold text-black transition-colors hover:bg-gray-200 disabled:bg-[#16181c] disabled:text-[#71767b] sm:px-5 sm:text-sm"
            >
              {syncing ? 'Syncing…' : 'Connect'}
            </button>
          )}
        </header>

        <main className="flex flex-col gap-5 pt-5 sm:gap-7 sm:pt-7">
          {banner && (
            <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs sm:text-sm ${bannerStyles[banner.kind]}`}>
              {(() => {
                const Icon = bannerIcon[banner.kind];
                return <Icon size={16} className="mt-0.5 shrink-0" />;
              })()}
              <span className="min-w-0">{banner.text}</span>
              <button
                onClick={() => setBanner(null)}
                aria-label="Dismiss"
                className="ml-auto shrink-0 opacity-60 transition-opacity hover:opacity-100"
              >
                <X size={15} />
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
            <StatCard
              icon={<Activity size={15} />}
              tint="text-[#71767b]"
              title="Total activity"
              value={s ? s.total.toLocaleString() : '—'}
              sub={s ? `${s.activeDays} active days` : 'not connected'}
            />
            <StatCard
              icon={<PenLine size={15} />}
              tint="text-[#7dcbff]"
              title="Posts"
              value={s ? s.totalPosts.toLocaleString() : '—'}
              sub="original posts"
            />
            <StatCard
              icon={<MessageSquare size={15} />}
              tint="text-[#1d9bf0]"
              title="Replies"
              value={s ? s.totalReplies.toLocaleString() : '—'}
              sub="conversations"
            />
            <StatCard
              icon={<Flame size={15} />}
              tint="text-orange-500"
              title="Current streak"
              value={s ? `${s.currentStreak}d` : '—'}
              sub={s ? `longest ${s.longestStreak}d` : 'not connected'}
            />
          </div>

          <section>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-base font-bold sm:text-lg">Your consistency map</h2>
              {account && (
                <p className="text-[11px] text-[#71767b]">
                  {account.timeZone} · synced {relativeTime(account.lastSyncAt, now)}
                </p>
              )}
            </div>
            <XGridHeatmap data={account?.data ?? []} loading={loading} />
            <p className="mt-2 px-1 text-[11px] text-[#71767b] sm:hidden">
              Swipe the grid sideways · tap a day for details
            </p>
          </section>

          <Footer account={account} autoSyncMinutes={autoSyncMinutes} />
        </main>
      </div>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-[#2f3336] bg-black p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#2f3336] sm:hidden" />
            <button
              onClick={() => setIsModalOpen(false)}
              aria-label="Close"
              className="absolute right-4 top-4 text-[#71767b] transition-colors hover:text-white"
            >
              <X size={20} />
            </button>

            <h2 className="mb-2 pr-8 text-xl font-bold sm:text-2xl">Connect X account</h2>
            <p className="mb-5 text-xs text-[#71767b] sm:text-sm">
              X-Grid signs in as you with your session cookie instead of the paid API. It is
              stored on this machine under <code className="text-[#e7e9ea]">.data/tokens/</code> so
              syncs can run again later — anyone with that file can act as your account.
            </p>

            <form onSubmit={handleConnect} className="flex flex-col gap-4">
              <div>
                <label htmlFor="handle" className="mb-2 block text-xs font-medium sm:text-sm">
                  X username
                </label>
                <input
                  id="handle"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="@yourhandle"
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full rounded-xl border border-[#2f3336] bg-[#16181c] px-3.5 py-3 text-white outline-none transition-colors focus:border-[#1d9bf0]"
                  required
                />
              </div>

              <div>
                <label htmlFor="token" className="mb-2 block text-xs font-medium sm:text-sm">
                  auth_token cookie
                </label>
                <div className="relative">
                  <input
                    id="token"
                    type={showToken ? 'text' : 'password'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Paste the cookie value…"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="w-full rounded-xl border border-[#2f3336] bg-[#16181c] px-3.5 py-3 pr-11 text-white outline-none transition-colors focus:border-[#1d9bf0]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71767b] transition-colors hover:text-[#e7e9ea]"
                  >
                    {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {banner?.kind === 'error' && <p className="text-xs text-red-300">{banner.text}</p>}

              <details className="rounded-xl border border-[#2f3336] bg-[#16181c] p-3.5">
                <summary className="cursor-pointer list-none text-xs font-bold sm:text-sm">
                  <span className="mr-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#1d9bf0] text-[10px] text-white">?</span>
                  Where do I find this?
                </summary>
                <ol className="ml-4 mt-2.5 list-decimal space-y-1.5 text-[11px] text-[#71767b] sm:text-xs">
                  <li>Open x.com on a desktop browser and log in</li>
                  <li>Right-click anywhere and choose &ldquo;Inspect&rdquo;</li>
                  <li>Go to the &ldquo;Application&rdquo; tab (&ldquo;Storage&rdquo; in Firefox)</li>
                  <li>Open &ldquo;Cookies&rdquo; &gt; &ldquo;https://x.com&rdquo;</li>
                  <li>Copy the value of <code className="text-[#1d9bf0]">auth_token</code></li>
                  <li>Leave that browser signed in — logging out invalidates the token</li>
                </ol>
              </details>

              <button
                type="submit"
                disabled={syncing}
                className="mt-1 flex w-full items-center justify-center gap-2 rounded-full bg-white py-3 font-bold text-black transition-colors hover:bg-gray-200 disabled:opacity-60"
              >
                {syncing ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Syncing timeline…
                  </>
                ) : (
                  'Connect & sync'
                )}
              </button>
              <p className="text-center text-[11px] text-[#71767b]">
                The first sync walks both your posts and replies tabs and takes a minute or two.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
