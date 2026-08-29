# X-Grid

A GitHub-style contribution heatmap for your X (Twitter) posts and replies.

Uses your logged-in browser session (`auth_token` cookie) instead of the paid X API.

---

## Quick start (local)

```bash
npm install
npm run dev
```

Open http://localhost:3000, click **Connect Account**, and paste your handle plus the
`auth_token` cookie value from x.com (DevTools → Application → Cookies → https://x.com).

For an always-on instance that syncs by itself, see [Deploying](#deploying) — you set the
token once in an env file and never touch the dialog again.

---

## Does it track posts made from my phone?

**Yes.** The scraper reads your profile timeline from X's servers, which is the same
timeline no matter what client wrote the post — phone, web, or anything else. There is no
device-specific filtering anywhere in the pipeline.

The thing that actually decides whether a post shows up is **when a sync runs**, not where
you posted from:

| How it's running | When it picks up new posts |
| --- | --- |
| `npm run dev`, no env token | When you open the page (if the data is >15 min old) or hit refresh |
| Deployed with `X_AUTH_TOKEN` set | Every `SYNC_INTERVAL_MINUTES` (default **30 min**), around the clock |

So on a deployed instance, a reply you write on your phone at 2pm appears on the grid by
2:30pm at the latest, whether or not anyone has the page open.

---

## Deploying

### This will not run on Vercel

Worth stating plainly, since it's the obvious guess for a Next.js app. Three things rule
out serverless:

- It drives **headless Chrome** (~300MB), which blows past serverless bundle limits.
- A full sync takes **1–2 minutes**, against much shorter function timeouts.
- History is kept in a **writable `.data/` directory**, and serverless filesystems are
  ephemeral — every invocation would start from an empty grid.

Run it as a long-lived container instead: a VPS, a home server, a Raspberry Pi, Railway,
Render, Fly.io — anything that gives you a persistent disk and a process that stays up.

### Docker Compose (recommended)

```bash
cp .env.example .env
$EDITOR .env          # set X_HANDLE, X_AUTH_TOKEN, X_TIMEZONE
docker compose up -d --build
```

That's the whole setup. The app comes up at http://localhost:3000 already connected — no
dialog, no pasting a cookie into the browser. The first sync runs ~15 seconds after boot
and then repeats on the interval.

```bash
docker compose logs -f          # watch the scheduler
docker compose restart          # after changing .env
```

### Plain Docker

```bash
docker build -t x-grid .
docker run -d --name x-grid -p 3000:3000 \
  --env-file .env \
  -v xgrid-data:/app/.data \
  x-grid
```

The `-v` matters: **without a volume on `/app/.data`, every redeploy wipes your history**
and has to re-scrape a year from scratch.

### Environment variables

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `X_HANDLE` | yes | — | Your handle, without the `@` |
| `X_AUTH_TOKEN` | yes | — | The `auth_token` cookie value |
| `X_TIMEZONE` | recommended | `UTC` | IANA name. Days are bucketed in this zone |
| `SYNC_INTERVAL_MINUTES` | no | `30` | Minimum 5; `0` disables background syncing |

**Set `X_TIMEZONE`.** Days are bucketed in that zone, and the default of UTC will file
anything you post after 05:30 IST under the previous day, quietly breaking your streaks.

### Someone else running their own copy

Change two lines in `.env` — `X_HANDLE` and `X_AUTH_TOKEN` — and `docker compose up -d`.
Nothing else in the app is account-specific. One instance tracks one account; run a second
container with its own env file and volume for a second account.

### Where to find `auth_token`

1. Open x.com on a desktop browser and log in
2. Right-click → **Inspect**
3. **Application** tab (**Storage** in Firefox)
4. **Cookies** → `https://x.com`
5. Copy the value of `auth_token`

Leave that browser signed in — logging out invalidates the token and syncs start failing
with a "did not accept the auth_token" error.

### Before you put this on the public internet

- `/api/sync` and `/api/data` are **unauthenticated**. Anyone with the URL can trigger a
  sync (which can get your X account rate-limited) and read your activity counts. The
  token itself is never returned by any endpoint, but keep the deployment behind
  Tailscale, a VPN, or reverse-proxy basic auth rather than exposing it openly.
- `X_AUTH_TOKEN` is a **full session credential**. Treat the `.env` file like a password:
  it is gitignored, never baked into the image, and never logged.
- Don't commit `.env`. `.env.example` is the one that's tracked.

---

## How the sync works

**Both profile tabs get scraped**, because neither is a superset of the other:

| URL | endpoint | contains |
| --- | --- | --- |
| `x.com/<handle>` | `UserTweets` | original posts + reposts |
| `x.com/<handle>/with_replies` | `UserRepliesTimeline` | replies only |

`with_replies` used to carry everything, which is why it was tempting to scrape it alone —
but it no longer does, and doing so silently drops every original post you write.

The sync reads the **GraphQL responses the page fetches for itself** rather than scraping
the rendered DOM. This matters because X virtualizes the timeline (rows are destroyed as
you scroll past them), reposts render the *original* author's timestamp, and quoted tweets
nest a second `<time>` element inside the row — all of which corrupt a DOM scrape. Tweets
are attributed by numeric author id, so the replies you wrote are counted and the
conversation context around them is not.

Timestamps are bucketed into day keys **in your timezone**, not UTC. A post written at
01:30 IST is 20:00 UTC the previous day; keying off the raw ISO string puts it on the wrong
square and silently breaks streaks.

## Persistence

Each sync merges into `.data/<handle>.json` keyed by tweet id, so history accumulates
across runs. This matters because X rate-limits how far back you can scroll in one pass —
a single sync often can't reach a full year, but successive ones fill in the gaps. On a
deployed instance this happens on its own; locally, hit refresh a few times over a day.

When you connect through the browser dialog the token is saved to
`.data/tokens/<handle>.txt` (mode 0600) so re-syncs work without re-pasting it. A token
that comes from `X_AUTH_TOKEN` is *not* written to disk — the environment owns it.

`.data/` is gitignored.

## Limits

- X rate-limits aggressively. A throttled sync saves what it got and resumes next run.
- Only the last 365 days are rendered.
- One account per instance.
