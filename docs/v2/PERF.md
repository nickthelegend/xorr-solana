# Phone app performance (2026-11-13)

Measured on the iPhone SE simulator (375×667, iOS 26, `95BFE862…`) against the local stack (server on 8732,
`solana-localnet`, Metro dev bundle on 8730), signed in with the developer session. Development builds only: the numbers
are for comparing before and after on the same machine, not absolute release figures.

## How it is measured

`src/perf/probe.ts` (a no-op outside `__DEV__`) logs one `[perf]` JSON line per event to Metro:

- **Cold start.** `src/perf/t0.js` reads the clock as the first line of the bundle. Home's first layout logs
  `home-paint` with `sinceJsStartMs`. "Launch → paint" is the host clock at `xcrun simctl launch` subtracted from the
  logged epoch time of `home-paint` (the simulator shares the host clock). Bundle already cached by Metro; app
  terminated between runs; three runs each.
- **JS-thread frame rate.** A `requestAnimationFrame` counter runs from the start of a drag until its momentum ends:
  frames per second, frames over 32 ms (dropped at 60 Hz), and the longest gap.
- **Re-render counts.** `useRenderCount` in Home, Home's movers, the Trade screen and its segments, the row components
  and `Row`. Counts are reported, then zeroed, at each probe: 10 s after the cold Home paint, and at the end of each
  list's fling.

Scenario for the list numbers, both runs: cold launch → wait for Home → Trade › Stocks, one fling → Memes, one fling →
Perps, one fling.

## Results

| Measure | Before (6a27cc2) | After | Change |
| --- | --- | --- | --- |
| Launch → first Home paint | 3,302 / 3,364 / 3,977 ms (median 3,364) | 2,903 / 3,057 / 3,209 ms (median 3,057) | −9% |
| First JS line → Home paint | 1,156 / 1,183 / 1,212 ms (median 1,183) | 833 / 888 / 889 ms (median 888) | −25% |
| Home renders, first 10 s (Home / movers / `Row`) | 7 / 8–10 / 12–16 | 8–9 / 4 / 8 | movers −55%, rows −40% |
| Stocks: renders to open + fling (`Row`) | 34 | 22 | −35% |
| Memes: renders to open + fling (`Row`) | 24 | 24 | none |
| Perps: renders per market row to open + fling | 3.0 (30 for 10 rows) | 2.0 (40 for 20 rows) | −33% per row, twice the rows |
| Perps: `/perps/quote` requests to open the list | 10 (each fans out to all 8 venues) | 0 | −100% |
| JS FPS during a fling: Stocks / Memes / Perps | 60 / 60 / 60, 0 long frames | 61 / 60 / 60, 0 long frames | held |

## What changed

1. **Inline requires** (`metro.config.js`). Expo's transform evaluates every import when its importer loads, and Expo
   Router requires every route at start, so the desktop layouts each phone route imports, the chart and order code and
   the Solana libraries all ran before Home could paint. With inline requires a module runs at its first use. The
   polyfills in `index.js` are side-effect imports and still run first, in order. This is the cold-start win.
2. **Memoised rows with a stable open handler** (`app/(tabs)/trade.tsx`). `StockRow`, `MemeRow` and `PerpRow` are
   `React.memo` on their own figures; `useOpenAsset` is a `useCallback`. A logo arriving or a cache refresh no longer
   re-renders every row.
3. **No quote per perp row.** Each row asked `/perps/quote` for a reference size, which asks all eight venues: ten
   rows meant eighty venue quotes on the same public mainnet RPC the onboarding reads use, which answered 429 during
   this session's testing. The row now shows the mark and the venue count; the order sheet compares venues at the person's own size and
   opens on the best (or best ready) one.
4. **Home's movers memoised.** Home's own reads (balance, history, agent, checklist) landing no longer re-render the
   movers list.
5. **Animations on the UI thread.** Everything added this round (deck, dial, hold ring, pull-to-find, tour pager)
   runs in Reanimated worklets driven by gesture or scroll handlers; the JS thread only hears discrete events (a
   throw, a step, a threshold).
6. **Prefetch on open** was already in place (`useOpenAsset` prefetches the snapshot and the chart before the push).

## Tried and reverted

- **FlashList for the Trade lists.** With FlashList 2.0.2 the lists mount rows as they scroll into view, and the JS
  thread did that work during the fling: 55–57 fps with 1–2 long frames (66–151 ms) on Memes and Perps, against 60 fps
  and none for a memoised `ScrollView`. These lists are 20–60 rows, short enough that mounting them up front costs less
  than virtualising them, so they stay `ScrollView`s with memoised rows and Perps keeps a page of 20.

## Not measured

- Chart scrub frame rate: the probe is wired to the line chart's scrub (`chart-scrub`), but the run in the line mode
  did not log a sample, so there is no before/after number for it.
- Release builds. These are dev-bundle numbers; a release bundle (Hermes bytecode, minified) starts faster in absolute
  terms.
