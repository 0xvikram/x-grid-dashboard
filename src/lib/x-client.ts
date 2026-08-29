import puppeteer, { type Browser, type Page } from 'puppeteer';
import { toZonedDay, addDays, todayIn } from './dates';
import type { HarvestedTweet } from './store';

/**
 * Reading a timeline out of the DOM does not work reliably:
 * X virtualizes the list (rows are destroyed as you scroll past them), a
 * repost renders the *original* author's timestamp, and quoted tweets nest a
 * second <time> inside the row. So instead of scraping rendered HTML we read
 * the GraphQL responses the page fetches for itself, which carry the real
 * created_at, the author id, and the reply/repost flags. The DOM pass below
 * stays only as a fallback for when X changes its payload shape.
 */

const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

export interface RawTweet {
  id: string;
  createdAt: string;
  userId: string;
  isReply: boolean;
  isRepost: boolean;
}

export interface RawUser {
  screenName: string;
  name: string;
  avatar: string;
}

export class SyncError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'bad_token'
      | 'no_such_account'
      | 'rate_limited'
      | 'blocked'
      | 'timeout'
      | 'unknown',
  ) {
    super(message);
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/**
 * Walk an arbitrary GraphQL payload looking for tweet and user objects by
 * shape rather than by path. X reshuffles its response envelopes often;
 * the leaf objects have been stable for years.
 */
export function walk(
  node: unknown,
  tweets: Map<string, RawTweet>,
  users: Map<string, RawUser>,
  depth = 0,
): void {
  if (depth > 60 || node === null || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (const child of node) walk(child, tweets, users, depth + 1);
    return;
  }

  const obj = node as Record<string, unknown>;

  // A tweet's `legacy` object. `user_id_str` is what separates it from a
  // *user* legacy, which also carries `id_str` and `created_at`.
  const id = str(obj.id_str);
  const createdAt = str(obj.created_at);
  const userId = str(obj.user_id_str);
  if (id && createdAt && userId && !tweets.has(id)) {
    const fullText = str(obj.full_text) ?? '';
    tweets.set(id, {
      id,
      createdAt,
      userId,
      isReply: typeof obj.in_reply_to_status_id_str === 'string',
      isRepost: 'retweeted_status_result' in obj || fullText.startsWith('RT @'),
    });
  }

  // A user object: `rest_id` plus a screen_name under either the old
  // `legacy` block or the newer `core` block.
  const restId = str(obj.rest_id);
  if (restId) {
    const legacy = isRecord(obj.legacy) ? obj.legacy : undefined;
    const core = isRecord(obj.core) ? obj.core : undefined;
    const avatarObj = isRecord(obj.avatar) ? obj.avatar : undefined;
    const screenName = str(legacy?.screen_name) ?? str(core?.screen_name);
    if (screenName) {
      users.set(restId, {
        screenName,
        name: str(legacy?.name) ?? str(core?.name) ?? screenName,
        avatar:
          str(legacy?.profile_image_url_https) ?? str(avatarObj?.image_url) ?? '',
      });
    }
  }

  for (const value of Object.values(obj)) walk(value, tweets, users, depth + 1);
}

interface DomRow {
  id: string;
  author: string;
  datetime: string;
  reposted: boolean;
}

async function harvestDom(page: Page): Promise<DomRow[]> {
  return page.evaluate(() => {
    const rows: DomRow[] = [];
    document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
      // The permalink anchor wrapping the timestamp is the only <time> that
      // belongs to this row; quoted tweets have their own, unwrapped.
      const timeEl = article.querySelector<HTMLTimeElement>('a[href*="/status/"] time[datetime]');
      const anchor = timeEl?.closest('a');
      const href = anchor?.getAttribute('href') ?? '';
      const match = href.match(/^\/([^/]+)\/status\/(\d+)/);
      const datetime = timeEl?.getAttribute('datetime');
      if (!match || !datetime) return;
      const context = article.querySelector('[data-testid="socialContext"]')?.textContent ?? '';
      rows.push({
        id: match[2],
        author: match[1],
        datetime,
        reposted: /repost|retweet/i.test(context),
      });
    });
    return rows;
  }) as Promise<DomRow[]>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SyncOptions {
  handle: string;
  token: string;
  timeZone: string;
  /** How far back to try to walk. */
  windowDays?: number;
  /** Wall-clock budget for the scroll loop. */
  maxMs?: number;
}

export interface SyncResult {
  tweets: HarvestedTweet[];
  profile: { userId: string | null; name: string; avatar: string };
  oldestDay: string | null;
  reachedWindowStart: boolean;
  rateLimited: boolean;
  source: 'graphql' | 'dom';
}

/**
 * X splits a profile across two timelines and neither is a superset of the other:
 *   /<handle>              -> UserTweets          : original posts + reposts
 *   /<handle>/with_replies -> UserRepliesTimeline : replies only
 * Scraping only `with_replies` (which used to carry everything) silently drops
 * every original post. Both tabs get walked and merged.
 */
const TABS = ['', '/with_replies'] as const;

export async function syncAccount(opts: SyncOptions): Promise<SyncResult> {
  const { handle, token, timeZone } = opts;
  const windowDays = opts.windowDays ?? 365;
  const maxMs = opts.maxMs ?? 120_000;
  const perTabMs = Math.floor(maxMs / TABS.length);
  const cutoffDay = addDays(todayIn(timeZone), -windowDays);

  const tweets = new Map<string, RawTweet>();
  const users = new Map<string, RawUser>();
  const domRows = new Map<string, DomRow>();
  const state = { rateLimited: false };

  let browser: Browser | undefined;
  try {
    browser = await puppeteer.launch({
      headless: true,
      // Containers ship their own Chromium rather than puppeteer's download.
      executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
      ],
    });

    // Browser-level so the cookie survives navigations, and because
    // page.setCookie is deprecated in puppeteer v23+.
    await browser.setCookie({
      name: 'auth_token',
      value: token,
      domain: '.x.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'None',
    });

    const page = await browser.newPage();
    // The default 800x600 viewport renders barely two rows per screen and can
    // trip X's narrow layout; a tall desktop viewport loads far more per fetch.
    await page.setViewport({ width: 1280, height: 1800 });
    await page.setUserAgent(UA);

    // Images and video are the bulk of the bytes and none of the data.
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const type = req.resourceType();
      if (type === 'image' || type === 'media' || type === 'font') req.abort().catch(() => {});
      else req.continue().catch(() => {});
    });

    const pending: Promise<void>[] = [];
    page.on('response', (res) => {
      const url = res.url();
      if (!url.includes('/i/api/graphql/') && !url.includes('/i/api/2/')) return;
      if (res.status() === 429) state.rateLimited = true;
      if (!res.ok()) return;
      pending.push(
        res
          .json()
          .then((body: unknown) => walk(body, tweets, users))
          .catch(() => {}),
      );
    });

    for (const [index, tab] of TABS.entries()) {
      // 'networkidle2' never settles reliably on X — the app keeps long-polling.
      await page.goto(`https://x.com/${handle}${tab}`, {
        waitUntil: 'domcontentloaded',
        timeout: 45_000,
      });

      await page
        .waitForFunction(
          () =>
            document.querySelector('article[data-testid="tweet"]') !== null ||
            /Something went wrong|doesn.t exist|Account suspended|Sign in to X/i.test(
              document.body.innerText || '',
            ),
          { timeout: 30_000 },
        )
        .catch(() => {});

      // Only the first tab decides whether the session itself is usable; an
      // empty second tab just means there's nothing of that kind to read.
      if (index === 0) await assertUsable(page, handle);

      // Scoped to this tab: after the posts tab has walked back a year, the
      // replies tab must still start from the top rather than stop instantly.
      const before = new Set(tweets.keys());
      await scrollAndHarvest(page, {
        budgetMs: perTabMs,
        pending,
        domRows,
        state,
        progress: () => tweets.size + domRows.size,
        stop: () => {
          const oldest = oldestOwnDay(tweets, users, handle, timeZone, before);
          return oldest !== null && oldest < cutoffDay;
        },
      });

      if (state.rateLimited) break; // pushing further only deepens the throttle
    }

    await Promise.allSettled(pending.splice(0));
    await browser.close();
    browser = undefined;

    // --- assemble ----------------------------------------------------------
    const me = [...users.entries()].find(
      ([, u]) => u.screenName.toLowerCase() === handle.toLowerCase(),
    );
    const userId = me?.[0] ?? null;

    const out: HarvestedTweet[] = [];
    const claimed = new Set<string>();

    for (const t of tweets.values()) {
      // Without a resolved user id we can't tell our rows from the reply
      // context rows X interleaves, so fall through to the DOM pass rather
      // than counting other people's tweets as ours.
      if (!userId || t.userId !== userId) continue;
      const day = toZonedDay(t.createdAt, timeZone);
      if (!day || day < cutoffDay) continue;
      claimed.add(t.id);
      out.push({ id: t.id, day, kind: t.isRepost ? 'repost' : t.isReply ? 'reply' : 'post' });
    }

    for (const row of domRows.values()) {
      if (claimed.has(row.id)) continue;
      // A repost's permalink points at the original author, so it can never
      // be attributed correctly from the DOM alone — skip it.
      if (row.reposted) continue;
      if (row.author.toLowerCase() !== handle.toLowerCase()) continue;
      const day = toZonedDay(row.datetime, timeZone);
      if (!day || day < cutoffDay) continue;
      out.push({ id: row.id, day, kind: 'post' });
    }

    const days = out.map((t) => t.day).sort();
    return {
      tweets: out,
      profile: {
        userId,
        name: me?.[1].name ?? handle,
        avatar: me?.[1].avatar.replace('_normal', '_400x400') ?? '',
      },
      oldestDay: days[0] ?? null,
      reachedWindowStart: days.length > 0 && days[0] <= addDays(cutoffDay, 7),
      rateLimited: state.rateLimited,
      source: claimed.size > 0 ? 'graphql' : 'dom',
    };
  } finally {
    await browser?.close().catch(() => {});
  }
}

/** Turn X's failure screens into errors the user can act on. */
async function assertUsable(page: Page, handle: string): Promise<void> {
  const view = await page.evaluate(() => {
    const text = document.body.innerText || '';
    return {
      loggedIn: !!document.querySelector(
        '[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="AppTabBar_Home_Link"]',
      ),
      hasTweets: !!document.querySelector('article[data-testid="tweet"]'),
      missing: /doesn.t exist|Account suspended/i.test(text),
      wrong: /Something went wrong/i.test(text),
    };
  });

  if (view.missing) {
    throw new SyncError(`@${handle} doesn't exist or is suspended.`, 'no_such_account');
  }
  if (!view.loggedIn) {
    throw new SyncError(
      'X did not accept the auth_token — it is expired, mistyped, or was invalidated by logging out. Grab a fresh one from x.com.',
      'bad_token',
    );
  }
  if (!view.hasTweets && view.wrong) {
    throw new SyncError(
      'X refused to load the timeline (likely rate limiting). Wait a few minutes and sync again.',
      'rate_limited',
    );
  }
}

interface ScrollOptions {
  budgetMs: number;
  pending: Promise<void>[];
  domRows: Map<string, DomRow>;
  state: { rateLimited: boolean };
  /** Monotonic count of everything harvested so far, for idle detection. */
  progress: () => number;
  stop: () => boolean;
}

async function scrollAndHarvest(page: Page, opts: ScrollOptions): Promise<void> {
  const { budgetMs, pending, domRows, state, progress, stop } = opts;
  const deadline = Date.now() + budgetMs;
  let idleRounds = 0;
  let lastSeen = -1;

  while (Date.now() < deadline && idleRounds < 5 && !state.rateLimited) {
    for (const row of await harvestDom(page)) domRows.set(row.id, row);

    // If X shows its inline "Retry" after a hiccup, press it rather than
    // silently ending the sync early.
    await page
      .evaluate(() => {
        const btn = Array.from(document.querySelectorAll('[role="button"], button')).find(
          (b) => (b.textContent || '').trim() === 'Retry',
        );
        (btn as HTMLElement | undefined)?.click();
      })
      .catch(() => {});

    await page.evaluate(() => window.scrollBy(0, window.innerHeight * 2));
    await sleep(1100);
    await Promise.allSettled(pending.splice(0));

    const total = progress();
    if (total === lastSeen) idleRounds += 1;
    else {
      idleRounds = 0;
      lastSeen = total;
    }

    if (stop()) break;
  }

  for (const row of await harvestDom(page)) domRows.set(row.id, row);
  await Promise.allSettled(pending.splice(0));
}

function oldestOwnDay(
  tweets: Map<string, RawTweet>,
  users: Map<string, RawUser>,
  handle: string,
  timeZone: string,
  exclude?: ReadonlySet<string>,
): string | null {
  const me = [...users.entries()].find(
    ([, u]) => u.screenName.toLowerCase() === handle.toLowerCase(),
  );
  if (!me) return null;
  let oldest: string | null = null;
  for (const t of tweets.values()) {
    if (t.userId !== me[0]) continue;
    if (exclude?.has(t.id)) continue;
    const day = toZonedDay(t.createdAt, timeZone);
    if (day && (oldest === null || day < oldest)) oldest = day;
  }
  return oldest;
}
