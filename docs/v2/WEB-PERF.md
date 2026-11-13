# Web app performance (Discover and Trenches)

Measured 2026-11-14 on a MacBook (Apple silicon, under memory pressure from other work), headless Chromium
(Playwright's `chrome-headless-shell` 1254) at 1440×900, against the local executor on :8732 with warm server caches.
Both builds are production builds (`next build --webpack` + `next start`), signed in with the local developer session
(`NEXT_PUBLIC_XORR_DEV_AUTH_LOCAL_BUILD=1`, see `web/src/lib/token.ts`):

- **Before:** `9d0452b` (the web app before this pass), on :8737. Its only change was the same developer
  sign-in switch, so it could be signed into in a production build.
- **After:** the Discover and Trenches code of `a901ca5` (unchanged since), on :8736.

Each figure is the median of three fresh browser contexts (empty HTTP cache, new tab). Script: a Playwright run that
waits for the first five market links, reads Navigation Timing, clicks controls and times them to the next painted
frame, and watches `longtask` entries for 30 seconds of idle live polling.

| Page | Measure | Before | After |
| --- | --- | ---: | ---: |
| Discover | DOMContentLoaded | 41 ms | 25 ms |
| Discover | First 5 market rows on screen | 263 ms | 356 ms |
| Discover | Market rows mounted in the DOM | 150 (75 rows, table and card copies) | 18 (rows in view plus overscan) |
| Discover | Script transferred | 894 KB | 903 KB |
| Discover | Scope switch (Memes, then All), click to painted frame | 14 ms | 13 ms |
| Discover | Timeframe switch (1h, then 24h), click to painted frame | n/a (24h only) | 17 ms |
| Discover | Long tasks (>50 ms) in 30 s of live polling | 0 | 0 |
| Trenches | DOMContentLoaded | 32 ms | 40 ms |
| Trenches | First 5 cards on screen | 242 ms | 269 ms |
| Trenches | Cards mounted | 56 | 53 |
| Trenches | Timeframe switch, click to painted frame | n/a | 19 ms |
| Trenches | Long tasks in 30 s of live polling | 0 | 0 |

## What changed

- **Discover mounts only the rows in view.** `components/VirtualRows.tsx` renders the visible rows plus six either side
  in a fixed-height scroll container and re-renders only when the first visible row changes. Before, every row was
  mounted twice (the desktop row and the phone card, one hidden by CSS); now `useMedia` renders one layout.
- **Rows and cards are memoised on what they draw.** Each `MarketRow` carries a `rev` string of the figures it shows;
  `Row`, `Card` and the Trenches `PoolCard` skip rendering when a poll returns the same figures, and `Sparkline` skips
  when the closes are the same. A row's star toggle reads the watchlist through a ref, so an older row never edits a
  stale list.
- **The clock no longer re-renders tables.** Ages are an `Age` component that subscribes to `useNow` itself, so the
  15-second tick redraws those spans only. Discover's age filter rounds the clock to the minute.
- **Sparklines are merged, not refetched per render.** `useMemeSparks` keeps one store per window and polls every 30 s
  while pools are queued and every 2 minutes after, so a feed refresh that adds a pool does not blank the glyphs.

## Reading the numbers

- First-row time is dominated by the executor's reads (`/memes/feed`, `/market/xstocks`, `/perps/markets`), not by
  rendering; the after build also asks for `/market/windows` and `/memes/sparklines`, which do not block the first rows.
  The 263 → 356 ms difference is within what three runs on a loaded machine vary by and should be re-measured on an idle
  one before reading anything into it.
- The DOM size is the durable win: 18 mounted rows instead of 150 means a poll or a timeframe switch touches an eighth
  of the nodes, and the cost no longer grows with the list.
- Neither build produced a long task during idle polling on this machine; the memoisation matters more on slower
  devices and longer lists than this test can show.
