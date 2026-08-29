import { getEnvConfig } from './config';
import { syncAndStore } from './sync-runner';

/**
 * Background sync loop. Without this the app only refreshes when somebody
 * opens the page, which makes "did I post today" depend on whether you
 * happened to look.
 */

let started = false;
/** Delay before the first run so it doesn't fight application startup. */
const FIRST_RUN_DELAY_MS = 15_000;

export function startScheduler(): void {
  if (started) return;

  const cfg = getEnvConfig();
  if (!cfg) {
    console.info('[scheduler] X_AUTH_TOKEN/X_HANDLE not set — background sync disabled.');
    return;
  }
  if (cfg.intervalMinutes === 0) {
    console.info('[scheduler] SYNC_INTERVAL_MINUTES=0 — background sync disabled.');
    return;
  }

  started = true;
  const everyMs = cfg.intervalMinutes * 60_000;
  console.info(
    `[scheduler] syncing @${cfg.handle} every ${cfg.intervalMinutes}m (${cfg.timeZone}).`,
  );

  const tick = async () => {
    try {
      const outcome = await syncAndStore({
        handle: cfg.handle,
        token: cfg.token,
        timeZone: cfg.timeZone,
        persistToken: false,
      });
      if (outcome.ok) {
        console.info(
          `[scheduler] @${cfg.handle}: +${outcome.added} of ${outcome.scanned} scanned` +
            (outcome.rateLimited ? ' (rate-limited, will resume next run)' : ''),
        );
      } else {
        console.warn(`[scheduler] @${cfg.handle}: ${outcome.error}`);
      }
    } catch (err) {
      // Never let a bad run kill the loop.
      console.error('[scheduler] unexpected failure:', err);
    }
  };

  setTimeout(tick, FIRST_RUN_DELAY_MS).unref?.();
  setInterval(tick, everyMs).unref?.();
}
