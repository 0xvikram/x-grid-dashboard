# X-Grid

A GitHub-style contribution heatmap for your X (Twitter) posts and replies.

Uses your logged-in browser session (`auth_token` cookie) instead of the paid X API.

## Running it

```bash
npm install
npm run dev
```

Open http://localhost:3000, click **Connect Account**, and paste your handle plus the
`auth_token` cookie value from x.com (DevTools → Application → Cookies → https://x.com).

## How the sync works

**Both profile tabs get scraped**, because neither is a superset of the other:

| URL | endpoint | contains |
| --- | --- | --- |
| `x.com/<handle>` | `UserTweets` | original posts + reposts |
| `x.com/<handle>/with_replies` | `UserRepliesTimeline` | replies only |

`with_replies` used to carry everything, which is why it was tempting to scrape it alone —
but it no longer does, and doing so silently drops every original post you write.

The sync reads the **GraphQL responses the page fetches for itself** rather than scraping the
rendered DOM. This matters because X virtualizes the timeline (rows are destroyed as you
scroll past them), reposts render the *original* author's timestamp, and quoted tweets nest a
second `<time>` element inside the row — all of which corrupt a DOM scrape. Tweets are
attributed by numeric author id, so the replies you wrote are counted and the conversation
context around them is not.

Timestamps are bucketed into day keys **in your local timezone**, not UTC. A post written at
01:30 IST is 20:00 UTC the previous day; keying off the raw ISO string puts it on the wrong
square and silently breaks streaks.

## Persistence and background sync

Each sync merges into `.data/<handle>.json` rather than replacing it, so history accumulates
across runs — useful because X rate-limits how far back you can scroll in one go. Run the
sync a few times over a day or two to backfill a full year.

The `auth_token` is stored separately in `.data/tokens/<handle>.txt` (mode 0600) so re-syncs
can run without pasting the cookie again. `.data/` is gitignored. **That file is a full
session credential for your X account** — anyone who can read it can act as you. Disconnecting
in the UI deletes both files.

Opening the dashboard automatically re-syncs when the stored data is more than 15 minutes
old, which is what picks up the posts and replies you made from your phone. To sync on a
schedule instead, hit the endpoint from cron:

```bash
curl -X POST http://localhost:3000/api/sync \
  -H 'Content-Type: application/json' \
  -d '{"handle":"yourhandle","timeZone":"Asia/Kolkata"}'
```

Omitting `token` makes it reuse the stored one. The endpoint is unauthenticated, so don't
expose this app beyond localhost or a trusted network.

## Limits

- Logging out of the browser you copied the cookie from invalidates the token; you'll be
  asked for a fresh one.
- X rate-limits aggressively. A throttled sync saves what it got and tells you to retry.
- Only the last 365 days are rendered.
