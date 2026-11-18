# XORR phone layout blueprint

This blueprint lists the exact layout to build for every phone screen, written as ordered blocks with sizes. The evidence for each choice is in `LAYOUT-STUDY.md`, and the capture paths are relative to `grokbot/design-references/leader-refs/xorr-layout-study/`.

**What stays as it is:**
- **The theme:** the `#0E0E10` ground, lavender `#A79CEE` for primary actions and active states, white text, green and red only for gains and losses (plus the wordmark dot), and no outlined cards. Rows sit on the ground with `hairline` dividers. Fills only on chips, inputs, sheets and buttons.
- **The font:** Inter.
- **Every feature on the phone today.** Where a block moves, its entry says where it goes.

**Units and sizes:**
- Sizes are points on a 390×844 frame. On the 402-wide simulator the 16 pt gutters stay fixed and rows stretch.
- Type roles (`displayL`, `rowTitle`, `meta`…) are the scale at the end of `LAYOUT-STUDY.md`.

**Missing data:** where a pattern needs data XORR does not have, the screen's entry says so under **Data gap**. Nothing is to be faked.

## G. The shared system

Each screen below names these parts by their G number.

**G1. Frame**
- Gutter: 16.
- Section gap: 24.
- Divider: `hairline`, 1 px, inset 16 on the left.
- The status bar and home indicator are safe areas.
- Tab-root screens leave room for the tab bar: bar height plus 12.

**G2. Headers.** There are three kinds.

**(a) Tab-root header**, 56 tall. The content depends on the screen; Home's is given below.

**(b) Stack header**, 52 tall, with three parts:
- **Left:** a back button, a 36 circle on `control`.
- **Middle:** the title at `title` (22/700), left-aligned.
- **Right:** up to 3 icon buttons, each 36 circle.

**(c) Asset header**, 52 tall, with three parts:
- **Left:** a back button, a 36 circle on `control`.
- **Middle:** the logo (28), then the symbol at 17/600 with the name at `meta` stacked under it.
- **Right:** the icon buttons (star, bell, share), each 36.

**G3. Tab levels.** Three levels, never the same style twice on one screen.

**Level 1: text tabs**
- Height 44, 20 pt between labels, `tab` type (18/700). Active is white; idle is `ink55` at 600.
- The active tab has a 2 pt lavender underline, as wide as its label, 6 pt below the baseline.
- The row scrolls sideways when it overflows.

**Level 2: chips**
- Height 32, padding 12, radius 16, `pill` type.
- Selected: `chip` fill with white text.
- Idle: no fill, `ink55` text.
- A filter or sort control sits at the right end: a 32 chip showing the value and a ▾.

**Level 3: time chips**
- Height 28, padding 10, radius 14, `pill` type.
- Selected: `control` fill with white text.
- Idle: `ink55` text.

**G4. List rows.** Height 64, padding 16 on each side, divider after each row.

The row reads left to right:
- **Mark:** 40 circle for stocks, perps and tokens; 44 square with radius 12 for meme art.
- **Gap:** 12.
- **Left column:**
  - line 1: name at `rowTitle` (16/600), plus at most one `micro` badge;
  - line 2: meta at `meta` (13/400, `ink55`), one line, truncated.
- **Right column**, right-aligned:
  - line 1: figure at `rowValue` (16/600);
  - line 2: change pill (G5).

**G5. Change pill**
- Height 22, padding 6, radius 6, `pill` type (13/600).
- Gains: `upBg` fill with `up` text. Losses: `downBg` fill with `down` text.
- Flat (zero at the printed precision, `pnlTone`): `neutralBg` fill with `ink55` text.
- Signed, for example `+1.4%` or `−2.1%`, with no arrows.
- Used in lists and cards only. Detail headers use plain coloured text.

**G6. CTA dock**
- Pinned to the bottom of the screen. Padding: 16 on each side, 12 above, safe area below.
- One or two buttons, 52 tall, pill radius 26, `button` type.
- **Primary:** `accent` fill with `accentInk` text.
- **Secondary:** `control` fill (`#1C1C20`) with white text.
- **Never a white button.** White is reserved for text.
- On tab-root screens the dock sits above the tab bar.
- Behind the dock, a gradient fades from transparent to `bg` over its top 24.

**G7. Sheets**
- `sheetBg`, top radius 24, a grabber 36×5 at 8 from the top.
- Sheet header, 56 tall:
  - left: the title at `section` (18/600), with its subtitle at `meta` under it;
  - right: a ✕ close button, 32 circle.

**G8. Notices and errors**
- One row, 36 tall, on `surfaceAlt`, radius 10.
- Contents: a 14 icon, one line at `meta`, and a "Retry" link at `pill` in accent.
- Several failures merge into one row: "Phoenix, GMTrade didn't answer · Retry".
- **Never a paragraph.** The longer explanation goes in an (i) sheet.

**G9. Empty states**
- At most 3 lines: a title at `rowTitle`, one line at `meta`, and one accent text button.
- No 56 pt icon tiles.
- If a related real list exists (movers, public crews), show it under the empty line.

**G10. Tab bar**

**Option A (the default, no change):** keep today's floating pill with 4 icon-only tabs: Home, Trade, Chats, Wallet. Standing rule: the tab bar is not restyled without the founder's yes.

**Option B (proposal, needs his yes):** the same pill, 64 tall, with labels at `label` (12/500) under 22 pt icons.
- Optional: a fifth, raised centre slot. A 52 circle in accent with the X mark, opening the quick-trade sheet. This is pump.fun's centre + and OKX's DEX button.
- Order: Home · Trade · (X) · Chats · Wallet.

**G11. Figures**
- **Balances:** whole part white, decimals in `ink55`.
- **Prices under $0.001:** subscript zeros, for example `$0.0₄166`.
- **Market cap, volume and liquidity:** `compactMoney` with 3 significant figures.
- **Leverage:** "25×".
- **Time:** "2h", "3d" in `meta`.

---

## 1. Home

**Copies:** OKX Wallet Home (`okx-wallet/appstore-01`), with pump.fun's header (`pumpfun/appstore-02`) and fomo's top-trades strip (`fomo/appstore-03`).

**Better than OKX:** the strip under the list shows calls from the person's own crews, with entry and the move since the call. OKX shows generic boosts.

**Blocks:**

1. **Header (G2a), 56:**
   - Wallet mark (32), which opens Wallet.
   - Search field: 40 tall, radius 20, `inputBg`, placeholder "Search stocks, perps, memes, markets" at 15/400 `ink55`. Opens Find. This replaces the search icon.
   - Bell (36 circle), with the unread badge.
2. **Balance, 104:**
   - Label "Balance" at `label`.
   - Figure at `displayL` (40/600), decimals dimmed.
   - Change line at 14/500, coloured: "+$12.40 (+1.2%) today".
   - **Right side:** a 96×40 sparkline of today's account value, only when there are 2 or more recorded points. Value history is recorded every 15 minutes, so it is real data. Otherwise nothing.
   - The hide-balances tap stays.
3. **Actions, 76:** 4 circles of 48 with labels at `label`: Deposit · Trade (accent fill) · Send · Agent. Unchanged.
4. **Get started**
   - **What it is:** one row of 64. Left: a 4 pt segmented progress bar over "Get started · 2 of 5" at `rowTitle`. Right: the next step's button, 32 tall, accent text (for example "Deposit").
   - **Interaction:** tapping the row opens today's checklist in a sheet (G7). All 5 steps stay.
   - **Lifetime:** the row disappears when all 5 steps are done or it is dismissed.
5. **Level-1 tabs (G3), 44:** Holdings · Watchlist · Movers.
6. **Rows (G4), 5 or more visible:**
   - **Holdings:** asset rows showing the value and the person's change. Perp positions show their P&L pill. This takes over `PositionsStrip`.
   - **Watchlist:** the starred markets.
   - **Movers:** today's `Movers`.
   - **No holdings:** the Holdings tab shows the G9 line "Nothing held yet" with a Deposit button, followed by the Movers rows. The first screen is never empty.
7. **"From your crews" strip.** A section header (`section` plus "Crews ›") and a horizontal scroller of cards, each 168×116, radius 16, `surfaceAlt`. Each card holds, top to bottom:
   - the caller's avatar (24) and name at `meta`;
   - the call ("Long SOL 3×") at `rowTitle`;
   - the since-call pill (G5);
   - "from $81.14" at `meta`.
   
   If the person is in no crew, the same cards come from the public top callers (Top callers data). If neither exists, the strip is hidden.
8. **Agent row, 56:** the agent orb (32), then "Agent paused" or what it is doing at `rowTitle`, then the kill-switch chip on the right. This replaces the pill.
9. **Feature slot.** One card, 72 tall, radius 16, `surfaceAlt`, swipeable among real XORR features only:
   - Swipe the market (deck);
   - xorrpad;
   - Strategy Market;
   - the perps setup cards, while setup is incomplete.
   
   A dots indicator sits under the card. No ads.

**Above the fold:** blocks 1–5 plus about 4 rows of block 6.

**Data gap:** none.

## 2. Trade: shared frame for the four lists

**Copies:** OKX Wallet's market tabs (`okx-wallet/web-01`), with the column header from Hyperliquid (`hyperliquid/web-03`).

**Blocks:**

1. **Level-1 tabs (G3), 52, in the header position:** Stocks · Perps · Predict · Memes. This replaces the pill segment.
   - **Right end:** the compass icon button (36), which opens the Discover deck. It stays.
2. **Search, 40.** Full width, radius 20, `inputBg`. The placeholder changes per tab: "Search stocks", "Search perps", "Search markets", "Search or paste a mint".
3. **Filter row (G3 level 2), 32.** Per tab, given in the sections below. The sort control sits at the right end.
4. **Column header, 28:** `label` text, `ink55`. Left: "Name"; right: "Price · 24h" (the wording varies per tab).
5. **Rows (G4).**
6. **Notices (G8):** above the column header, at most one.

## 2a. Trade: Stocks

**Copies:** pump.fun's row emphasis (the filled change pill, `pumpfun/appstore-02`) and OKX's stock list (`okx-wallet/web-02`).

**Blocks:**
- **Filters:** All · Tech · Consumer · Financials · Comms · ETFs. These are the categories the xStocks screen already uses.
- **Sort chip:** "24h move ▾", with the options Top movers and A–Z.
- **Row:**
  - mark: the real logo (40);
  - line 1: the xStock ticker "NVDAx";
  - line 2: the company "NVIDIA Corporation";
  - right: the price, with the 24h pill under it.
- **Optional:** a 56×24 sparkline before the price column, only if the 1-day series is already cached for the list. Otherwise omit it.

**Data gap:** OKX sorts by turnover and shows market cap and P/E. XORR's list has no volume or market cap per xStock. Offer those sorts only after the server returns those fields. Until then the sort is 24h move or A–Z.

## 2b. Trade: Perps

**Copies:** Hyperliquid's market list (`hyperliquid/web-03`).

**Better than Hyperliquid:** XORR routes each market across 8 venues.

**Blocks:**
- **Filters:** All · Majors · Memes · Stocks · New. Sort chip: "Volume ▾" or "Leverage ▾".
- **Row:**
  - mark: the logo (40);
  - line 1: "SOL", plus a `micro` chip "25×";
  - line 2: "8 venues · funding 0.0013%/h";
  - right: the price, with the 24h pill under it.
- **No price:** if a market has no price, line 1 on the right shows "—" in `ink55` and line 2 is empty. Never "No price" as a figure.
- **Venue failures:** they merge into one G8 row at the top: "Phoenix, Adrena didn't answer · Retry". This replaces today's two 2-line rows.

**Data gap:** the perp rows have no 24h change today (the 2026-11-18 judging notes the same). The candle feed behind the detail page can supply it, but only through one call per market.
- **Ship order:** first, the pill shows "—" in `ink55`. Then add a server field `change24h` per market from the venues' daily candles.
- **Volume sort:** only once the venues report volume.

## 2c. Trade: Predict

**Copies:** Polymarket's event list (`polymarket/appstore-02`) and Robinhood's prediction cards (`robinhood/appstore-03`).

**Blocks:**
- **Filters:** All · Triad · World · XORR · Crypto, plus the (i) button at the end. The notice "Jupiter is not available on this server" becomes a G8 row.
- **Event card, binary market:** 112 tall, divider below. Contents, top to bottom:
  - **Line 1:** the event icon (32), then the title at `rowTitle`, at most 2 lines. On the right, the leading chance at 20/600 with "chance" under it at `label`.
  - **Line 2:** "Triad · Ends 15 Jul · $Vol" at `meta`.
  - **Line 3:** two buttons of 36, side by side, each half the width minus 4.
    - "Yes 54¢": `accentBg` fill, accent text.
    - "No 46¢": `control` fill, white text.
- **Event card, several candidates in one event:** at most 3 outcome rows of 40 inside one card. Each row: the name at 15/500, the % at 15/600, then Yes and No mini-buttons (56×28). Under them, "See all 6".
- **Target:** at least 5 binary cards, or 3 grouped events, per screen. Today it is 3.

**Data gap:** grouping needs a shared event key from the venue.
- **Triad and World:** if they expose a group or event id, group by it. If not, keep one card per market. Never group by matching names.
- **Volume:** shown only where the venue returns it.

## 2d. Trade: Memes

**Copies:** pump.fun's list (`pumpfun/appstore-02`), with GMGN's time chips and quick-buy (`gmgn/web-01`).

**Better than pump.fun:** every row carries XORR's safety badge, and a buy lands in the person's own wallet with the fill time shown.

**Blocks:**
- **Filters:** Hot · New · Saved. The amount chip "0.1 SOL ▾" stays at the right end.
- **Time chips (level 3):** 5m · 1h · 6h · 24h, if the feed returns those windows. Otherwise a single "24h" label.
- **Row:**
  - mark: the art, as a 44 square;
  - line 1: the name, plus the safety badge as a `micro` badge;
  - line 2: "Vol $1.4M · 2h";
  - right column:
    - top: **market cap** at `rowValue`;
    - bottom: the change pill;
    - outside it: the quick-buy button, a 36 square, radius 10, on `accentBg`, with the + in accent.
  - Tapping the row opens the meme page.
- **The price moves to the meme page.** Where a price is shown, it uses subscript zeros (G11). That fixes GEKKO printing "$0.0001".

**Data gap:** windowed changes (5m, 1h, 6h) need GeckoTerminal's `price_change_percentage` windows in `/memes/feed`. Today the feed returns a single change.

## 3. Asset detail (xStock)

**Copies:**
- the identity and price layout from Jupiter's token page (`jupiter/web-02`);
- the full-bleed chart and docked CTA from Robinhood (`robinhood/web-01`);
- the position card from pump.fun (`pumpfun/appstore-06`).

**Better than all three:** XORR shows the token's price next to the real share price, so the premium or discount is visible. It also marks the person's own fills and their crews' calls on the chart.

**Blocks:**

1. **Asset header (G2c):** logo, "NVDAx" and "NVIDIA Corporation", plus ★, the alert bell, and share (new).
2. **Price block, 84:**
   - **Left:**
     - the price at `displayM` (34/600);
     - under it, the change at 14/500, coloured: "+$2.10 (+1.4%) today";
     - then "−8.15% past week" at `meta`.
   - **Right**, right-aligned:
     - "Share price" at `label`;
     - "$162.93" at `rowValue`;
     - "+1.9% vs token" at `meta`.
3. **Chart, 260, full-bleed** (no gutters):
   - **Markers:** the person's fills (existing `chartFills`). The entry points of calls on this asset from the person's crews, as 18 pt caller avatars, if any.
   - **Moved text:** the hint "Tap a candle to read it" moves into the (i) sheet.
4. **Range row, 40:** time chips (G3 level 3) 1D · 1W · 1M · 3M · 1Y. Right end: the Line/Candle toggle as one icon button (32).
5. **Your position, 64.** Only when held. A G4-style row:
   - left: "Your position" at `label`, then "$248.24" at `rowValue`;
   - right: the P&L pill, then "avg $151.20" at `meta`.
6. **Level-1 tabs:** Overview · Calls · About.
   - **Overview:** a 2×2 stat grid, flat, separated by dividers, each cell 64 tall:
     - label at `label`, value at `rowValue`;
     - the four cells: Sector · Share price · Liquidity · Venue;
     - the mint-status line becomes a G8 row only when the mint did not answer, and that row carries no red dot.
   - **Calls:** the calls on this asset in the person's crews, as compact call rows (see 11). Empty: a G9 line with "Find a crew".
   - **About:** the corporate-action notes and the dividend yield, which exist today.
7. **CTA dock (G6):**
   - **Held:** Buy (primary) and Sell (secondary).
   - **Not held:** one full-width Buy.

**Data gap:** OKX's market cap, turnover and P/E are not in XORR's stock data, so they are left out.

## 4. Perp detail

**Copies:** Hyperliquid's header and tabs (`hyperliquid/web-01`), with Jupiter and OKX's docked CTA.

**Better than Hyperliquid:** a Venues tab compares XORR's 8 venues for this market and names the one the order will route to.

**Blocks:**

1. **Asset header (G2c):** logo, "ETH-PERP" and "Perpetual", then ★, 🔔 and (i).
2. **Price block, 84:**
   - **Left:**
     - the price at `displayM`;
     - the change line at 14/500;
     - a `micro` chip "up to 25×".
   - **Right**, two stacked stats:
     - "Funding" over "0.0013%/h";
     - "Yearly" over "11%".
3. **Chart, 240, full-bleed.** The spot reference price line, the person's fills, and their crews' call entries.
4. **Time chips:** 1H · 1D · 1W · 1M, and the Line/Candle icon.
5. **Your position, 72.** Only when one is open:
   - side and leverage: "Long 2×";
   - size;
   - entry → mark;
   - liquidation;
   - the P&L pill;
   - a "Close" text button.
6. **Level-1 tabs:** Overview · Venues · Funding.
   - **Overview:** a stat grid with Max leverage · Funding · Funding yearly · Venue (BEST).
   - **Venues:** one row per venue: venue name; "25× · 0.0013%/h"; price on the right. The routed venue carries a "BEST" `micro` badge.
   - **Funding:** the funding history list, if the venue returns it.
7. **CTA dock:** Long (primary) and Short (secondary).

**Data gap:** Hyperliquid's open interest and order book are not in XORR's per-venue data.
- **Open interest:** leave it out.
- **Order book:** the Book tab ships only for venues that expose a book, starting with Phoenix.

## 5. Meme detail

**Copies:**
- the identity, holders line, position card and Audit idea from pump.fun's token page (`pumpfun/appstore-06` and the founder's description);
- the stats block from DEX Screener (`dexscreener/web-02`).

**Better than pump.fun:**
- The Audit tab uses XORR's real safety reads: mint and freeze authority, LP status, Rugcheck risk, holders.
- The chart shows the person's own fills and their crews' calls, not anonymous holders.

**Blocks:**

1. **Header (G2c, variant):** back, then ★ and share on the right. The identity sits in block 2.
2. **Identity, 72:**
   - **Left:** the art as a 56 square, radius 14.
   - **Middle:**
     - line 1: the name at 18/700, plus the safety badge;
     - line 2: "$CATE · 7d", then the copy-mint icon and the X link if one exists, all at `meta`.
   - **Right:** the price (subscript zeros) at 14/600, with the change pill under it.
3. **Market cap, 64:** "Market cap" at `label`, the figure at `displayM`, then "Liquidity $1.2M · FDV $9.1M" at `meta`.
4. **Holders line, 24:** "12,402 holders" at `meta`, from `safety.holders`.
   - No avatars. XORR does not know who the holders are, so it does not invent faces.
   - If any crew member holds the token (from their calls), add "3 from your crews" with their avatars.
5. **Chart, 240, full-bleed,** with fill and call markers.
6. **Time chips:** 1m · 5m · 1h · 4h · 1d, as many as `/memes/chart` supports.
7. **Your position, 64:** when held. Value, P&L pill and avg entry MC.
8. **Level-1 tabs:** Stats · Audit · Calls.
   - **Stats:** level-3 chips 5M · 1H · 6H · 24H. Under them, for the chosen window:
     - the price change (`rowValue`);
     - Buys versus Sells: two counts, with a 6 pt split bar under them, lavender for buys and `ink30` for sells (buys and sells are not gains or losses, so not green and red);
     - Buyers versus Sellers, drawn the same way;
     - Volume (`rowValue`).
   - **Audit:** one row per check, 48 each:
     - mint authority;
     - freeze authority;
     - LP status;
     - Rugcheck risk;
     - top holders.
     
     Each row has a ✓ or ! glyph on the left and the value on the right. The safety warning line sits above the rows as a G8 row.
   - **Calls:** as on the asset page.
9. **CTA dock:**
   - **Above the buttons:** a row of 3 amount chips, 36 tall (0.1 · 0.5 · 1 SOL; they follow the list's amount chip).
   - **The buttons:** Buy (primary) and Sell (secondary). Sell shows only when the token is held.

**Data gap:**
- **The Stats tab:** needs `transactions.{m5,h1,h6,h24}.{buys,sells,buyers,sellers}`, `volume_usd` per window and `price_change_percentage` per window. GeckoTerminal's pool endpoint carries all of these, but `/memes/tokens/:mint` (`TokenPage` in `src/memes/api.ts`) does not return them yet. The server must add the fields before the tab ships.
- **Buy volume versus sell volume:** GeckoTerminal does not split it. The bars show counts, not dollar volume as DEX Screener does.

## 6. Order ticket (one sheet for stocks, memes and perps)

**Copies:** pump.fun's ticket (`pumpfun/appstore-03`) and GMGN's (`gmgn/appstore-01`), plus Hyperliquid's side segment and detail rows for perps (`hyperliquid/web-02`).

**Better than all of them:**
- the hold-to-confirm, signed in the person's own wallet;
- the "BEST" venue routing;
- the 0% XORR fee line.

**Blocks:**

1. **Sheet header (G7), 56:**
   - logo (32);
   - "Buy NVDAx" or "Long ETH" at `section`;
   - "via Jupiter" or "via Bullet · best of 8" at `meta`;
   - ✕ to close.
2. **Side segment, perps and sells only, 40.** The two halves are Long | Short (or Buy | Sell). The selected half takes the side's dock colour (lavender for Long or Buy, `control` for Short or Sell). The other half is a transparent label in `ink55`.
3. **Amount, 96:**
   - the figure, centred, at `amount` (48/600);
   - under it, at `meta`: "USDC · ≈0.155 NVDAx", or for perps "$50.00 position at 2×".
4. **Balance line, 24:** "Available 120.00 USDC" at `meta`, with "Max" as an accent text button on the right.
5. **Presets, 36:** 4 equal chips, $25 · $50 · $100 · Max. pump.fun and GMGN both use 4; today XORR has 3.
6. **Perps only, leverage row, 56:** "Leverage" at `label`, the existing dial (kept) to its right, and the ± steppers. Under the row, "Est. liquidation $1,612" at `meta`.
7. **Order details, 44:** one collapsed row, "Order details ▾", with the fee summary "0% XORR fee" on the right.
   - **Expanded:** Venue (BEST Bullet ›) · XORR fee · Max slippage › · Est. liquidation.
   - **Effect:** today these rows push the keypad down; collapsed, they don't.
8. **Keypad:** 4×3 keys, each 56 tall, digits at 24/500. Unchanged.
9. **CTA dock:**
   - **Enter step:** a full-width "Review" button (primary).
   - **Review step:** the existing summary, then the `HoldButton` ("Hold to buy $25").
   - **Developer sign-in:** the dock shows "Developer sign-in cannot sign trades" as a disabled secondary button. Unchanged.

**Data gap:** none.

## 7. Prediction market page

**Copies:** Polymarket's market page (`polymarket/appstore-07`, chat from `appstore-05`).

**Better than Polymarket:** the discussion is the person's own crews, and each message shows the member's real position. Polymarket's is a public room of strangers.

**Blocks:**

1. **Stack header:** back, then share and 🔔 on the right.
2. **Title, 88:**
   - the event icon (40);
   - the title at 20/700, up to 3 lines;
   - "Triad · Ends 15 Jul 23:59 UTC · $Vol" at `meta`.
3. **Hero, 64:**
   - **Binary:** "54%" at `displayM` plus "chance" at `meta`, with the move since yesterday as plain coloured text.
   - **Several outcomes:** the leading outcome's name and %.
4. **Probability chart, 200, full-bleed.**
   - **Lines:** lavender for Yes, or for the leader. White at 60% for the second line. `ink30` for the rest.
   - **Line ends:** each line ends in its % label (Polymarket's line-end labels).
5. **Time chips:** 1D · 1W · 1M · All.
6. **Outcomes:**
   - **Binary:** skip this block; the dock carries the two buttons.
   - **Several outcomes:** one row per outcome, 56 each:
     - the name at `rowTitle`;
     - the % at `rowValue`;
     - Yes (`accentBg`) and No (`control`) mini-buttons, 64×32.
7. **Level-1 tabs:** Rules · Activity · Crews.
   - **Rules:** the resolution source and end time.
   - **Activity:** the person's own fills here.
   - **Crews:** calls and messages from the person's crews that reference this market. Each carries a position badge (`micro` chip "Yes $20").
8. **CTA dock:**
   - **Binary:** two buttons. "Buy Yes 54¢" (primary) and "Buy No 46¢" (secondary).
   - **Several outcomes:** the dock appears after a row is picked.

**Data gaps:**
- **Chart:** it needs a price history per market. Draw it only where the venue serves one (pm-AMM does on XORR Markets). Where none is served, hide the chart block rather than drawing a flat line.
- **Crews tab:** it needs crew calls that reference prediction markets. It ships only when calls can carry a prediction market. Today calls are perps and spot, so until then the tab is hidden.

## 8. Crews list

**Copies:** fomo's Clans list (`fomo/appstore-08`), with the Squads join row from Polymarket (`polymarket/appstore-05`).

**Better than fomo:** crews rank by the honest record of their calls (the move since each call), not by members' unverified P&L.

**Blocks:**

1. **Stack header:** "Crews", with + (new crew) on the right.
2. **Level-1 tabs:** Yours · Discover · Top callers. Top callers moves in here from its own screen.
3. **Search, 40:** "Search crews".
4. **Invite code row, 56:** a 36 icon, then "Have an invite code?" at `rowTitle` and "Join an invite-only crew" at `meta`, then ›.
5. **Crew rows, 72 each:**
   - the crew avatar (48);
   - line 1: the name, plus a `micro` badge "Public" or "Invite";
   - line 2: "3 members · 2 calls · last call 2h";
   - on the right:
     - for a non-member, a Join button, 32 tall (accent);
     - for a member, the 30-day call pill (average move since call) with an unread badge.
6. **Top callers tab:** rank (24, `rankFirst` for #1), avatar (40), name, and "1 call · 1 crew", with "copies 12" on the right.

**Data gap:** the 30-day call pill needs an aggregate over the crew's calls. The data exists (`callMove`, `traderRecord`), but there is no endpoint for it yet.
- **Before the endpoint ships:** show "2 calls" instead.
- **Under 3 calls:** show no pill.

## 9. Crew room

**Copies:** Polymarket's chat (position badges, docked actions; `polymarket/appstore-05`), with fomo's one-line trade events (`fomo/appstore-04`).

**Better than both:** a call is copyable at the member's own size from their own wallet, and every call carries a stop.

**Blocks:**

1. **Header, 56:**
   - back;
   - the crew avatar (36), then the name at `rowTitle` and "3 members · 2 calls" at `meta`;
   - ⋯ on the right, which opens Crew info.
2. **Pinned call strip, 48:**
   - a 3 pt lavender bar on the left;
   - "Pinned · LONG SOL 3×" at 14/600, with the since-call pill;
   - "Copy" text button on the right, in accent.
3. **Messages:**
   - **Bubble:** the avatar (28) at the start of each run, the name at 13/600, the CALLER `micro` badge for callers, the time at `label`, the text at `body` (15/400), and a max width of 300.
   - **Position badge:** if the sender holds the called asset, a `micro` chip after the name: "Long SOL 3× · +1.8%".
   - **Replies:** a quoted strip inside the bubble. It stays.
   - **Calls:** inline call cards (see 10).
   - **Trade events:** member copies and closes become one line each, centred:
     - left: avatar 16;
     - text: "Mochi copied · $50 · +1.8%" at `meta`.
   - **System lines:** consecutive joins merge into one line: "3HyK…, AndG… joined · Fri".
4. **Composer, 56:**
   - members get a field and a "Call" button (callers only, which opens `CallComposer`);
   - non-members get the dock button "Join SOL Majors" (primary).

**Data gap:** none. All of this is existing room data.

## 10. Call card

**Copies:** pump.fun's embedded position card (`pumpfun/appstore-04`), with the inline holding and P&L from GMGN's token pill (`gmgn/web-03`).

**Better than both:** entry, now, stop and size are all there, and it copies in one tap from the member's own wallet.

**Card:**
- **Size and fill:** max width 300, padding 14, radius 16, `surfaceAlt` fill (filled, never outlined).
- **Height:** about 176.

**Blocks:**
1. **Head, 24:** the caller's avatar (20), the name at 13/600, the CALLER badge, then "perps · 34m" at `label`.
2. **Call, 32:** the side word as a `micro` chip ("LONG" on `accentBg`, "SHORT" on `control`), then "SOL 3×" at 22/700.
3. **Figures, 48.** Three columns, each with the label at `label` above the value at `rowValue`:
   - Entry $74.81;
   - Now $75.27;
   - Since call, as a pill (G5).
4. **Terms, 20:** "Size $50 · Stop $71.00 · Live at the Phoenix mark" at `meta`.
5. **Footer, 36:**
   - left: "4 copied" at `meta`, or "You're in · +$0.90";
   - right: Copy (32 tall, accent).
   
   The ask-the-agent icon (28) stays next to Copy.

**Compact call row** (used on the asset, meme and prediction pages), 64 tall:
- the caller's avatar (32);
- line 1: "LONG SOL 3×";
- line 2: "Mochi · SOL Majors · 2h";
- right: the since-call pill.

## 11. Chats

**Copies:** a messenger list: Telegram rows, and Polymarket Squads' list (`polymarket/appstore-05`).

**Better:** agents and crews sit in one inbox. The agent's line shows what it is doing, not a static name.

**Blocks:**

1. **Stack header:** "Chats", with search and + on the right.
2. **Agents strip, 92.** A horizontal list of 56 orbs, each with its name at `label` under it:
   - the XORR Agent first;
   - then the hired agents;
   - then the roster (Momentum Scout, Earnings Desk, …), each with a "Not hired" `micro` badge under its name;
   - then "+ New agent".
   
   This replaces today's roster sheet as the entry point; the sheet stays reachable.
3. **Conversation rows, 72 each:**
   - the avatar or orb (48);
   - line 1: the name at `rowTitle`, with the time on the right at `label`;
   - line 2: the last message at 14/400 `ink55`, one line, with the unread badge (20, accent) on the right.
   
   The XORR Agent row is pinned first. Its line 2 reads "No agent is trading right now", or the agent's latest action.
4. **Suggestions:** the chips ("What moved today?") move into the agent chat (12). They are no longer on the list.
5. **No crews:** one G9 row: "Trade with a crew", "Callers post calls; copy at your size", and a "Find a crew" link. The big "Create a crew" button goes.
   - Create sits under +.
   - Browse sits under Crews › Discover.

**Data gap:** none.

## 12. Agent chat

**Copies:** XORR's own structure, already close. Docking follows Polymarket's chat; quote chips follow GMGN's inline token pill.

**Better:** every quote is live, and proposals carry Approve and Decline inside the limits the person signed.

**Blocks:**

1. **Header, 56:**
   - back;
   - the orb (36), then the name at `rowTitle` and the status at `meta` ("Not hired · Buys xStocks breaking out…");
   - (i) on the right, which opens the agent page.
2. **Messages:**
   - **Agent bubbles:** `bubble` fill, 15/400.
   - **The person's bubbles:** `accent` fill with `accentInk` text.
   - **Quote chip, 48 tall:**
     - logo (28);
     - symbol at 14/600 and price at 14/600;
     - the change pill;
     - ›.
   - **Proposal card:** as the call card (10), with the footer showing Approve (primary) and Decline (secondary). The existing strategy-signal proposal cards keep their labels.
3. **Suggestion chips, 40, above the composer:** a horizontal row of level-2 chips ("What moved today?", "How is SOL trading?", …). Hidden after the first message of a session.
4. **Composer, 56:** the field, emoji, the sparkle (prompt ideas) and send. Unchanged.

## 13. Strategy Market list

**Copies:** fomo's and GMGN's leaderboards (`fomo/appstore-02`, `gmgn/appstore-02`), with OKX's level-1 text tabs.

**Better:** each row shows the luck verdict and the deflated Sharpe, and each record is anchored on Solana. Nobody else shows whether a track record is luck.

**Blocks:**

1. **Stack header:** "Strategy Market", with "My strategies" (icon) and + on the right.
2. **Level-1 tabs:** Proven live · Deflated Sharpe · Subscribers · Newest.
3. **Filters:** All · Stocks · Perps · SOL · Robust · Fragile.
4. **Disclaimer, 20:** one line at `meta`: "Past performance says nothing about tomorrow." The 2-line intro moves into the (i) sheet.
5. **Rows, 76 each:**
   - the asset logo (40);
   - line 1: the title at `rowTitle`, one line, truncated;
   - line 2: the luck badge (`micro`), then "NVDAx · 1d · long · 12 subs";
   - on the right:
     - the forward return as a pill (G5);
     - under it, "$10/mo" or "20% profit" at `meta`;
     - "Under a day live" moves to line 2 as "<1d live".
   
   The "DSR 0.07" figure moves into the badge line: "Likely luck · DSR 0.07".

**Data gap:** none.

## 14. Strategy detail

**Copies:** the profile skeleton from fomo and GMGN (`fomo/appstore-07`, `gmgn/appstore-05`), with Robinhood's docked CTA.

**Better:** a proof block that nobody else has, placed second on the page, not at the bottom.

**Blocks:**

1. **Stack header:** back, then share on the right.
2. **Identity, 88:**
   - the logo (24), then "SOL-PERP · 1d · short 2×" and "by CDRs…m7No" at `meta`;
   - the title at 22/700, 2 lines;
   - the description at `body`, at most 2 lines, with "More" if longer.
3. **Hero, 72:**
   - "Forward return" at `label`;
   - the figure at `displayL` (40/600);
   - "Live since Nov 18 · 0 closed trades" at `meta`.
4. **Proof strip, 56.** One row:
   - left: a status icon, then "Verified on Solana" (or "Anchor mismatch") at `rowTitle`;
   - right: "1 signal · head 4eed…4807" at `meta`, then ›.
   
   Tapping it opens the Proof tab.
5. **Luck verdict, 72:**
   - the luck badge, then "Deflated Sharpe 0.62" at `meta`;
   - the one-sentence verdict at `body`, at most 2 lines.
   
   The full explanation goes to the Luck tab.
6. **Chart, 200:** with a level-2 chip pair Forward · Backtest above it. This replaces the large segmented control.
7. **Stats grid:** 2×3 cells, 64 each, flat with dividers: Total return · Sharpe · Max drawdown · Win rate · Time in market · Variants tried.
8. **Level-1 tabs:** Trades · Luck · Costs · Proof.
   - **Luck:** tuned on the first 70%, run on the last 30%, as written.
   - **Costs:** fee, slippage, funding, and the assumptions.
   - **Proof:** chain from genesis, head, the anchors with their explorer links, and "Check again".
9. **CTA dock:** "Subscribe · 20% of profit" (primary). It opens the existing Subscribe sheet, unchanged in content. The sheet uses G7 and G6.

**Data gap:** none.

## 15. Strategy builder

**Copies:** ChatGPT-style composer at the bottom; the review step from Robinhood.

**Better:** a plain-language rule is backtested on real candles and judged for luck before it can be listed.

**Blocks:**

1. **Stack header:** "New strategy".
2. **Stepper, 28:** three segments (Describe · Backtest · List), with the state of each at `label` under it.
3. **Describe:**
   - the person's message bubble;
   - the parsed rule as labelled chip groups (Trades · Enters when · Size · Exits) with `label` headings in sentence case, not caps;
   - the one-line summary at `body`;
   - "Composed by claude-haiku" at `label`.
4. **Backtest:**
   - the chart (200);
   - the stats grid (as in 14);
   - the data source line at `label`, one line, with the full source in (i);
   - the luck badge and its verdict.
5. **List:**
   - the luck verdict row;
   - Sealed rules | Open rules as a level-2 chip pair, with a one-line explanation;
   - Monthly | Share of profit as a chip pair;
   - the price field (56);
   - "Type 0 to list it free" at `label`.
6. **CTA dock, one per step:** "Backtest on real candles", then "List it", then "Open the listing". The dock sits directly above the composer ("Describe it again", 48), which stays at the bottom.

## 16. Portfolio

**Copies:** fomo's profile value block (`fomo/appstore-07`), with Robinhood's chart and ranges.

**Better:** one allocation view across cash, stocks, memes, predictions and perps.

**Blocks:**

1. **Stack header:** "Portfolio".
2. **Hero, 104:**
   - "Account value" at `label`;
   - the figure at `displayL`, decimals dimmed;
   - "+$0.00 this month" in colour.
3. **Chart, 200, full-bleed.**
   - **No points yet:** show a G9 line instead: "No history yet · Value is recorded every 15 minutes". That replaces the 3-line paragraph.
4. **Time chips:** 1D · 1W · 1M · All.
5. **Allocation bar, 8 tall, radius 4:** segmented by class, with a 2 pt gap between segments. Fills: lavender for the largest class, then white at 70%, `ink55`, `ink35`.
6. **"Where it sits" rows (G4), 56 each:**
   - a 10 dot;
   - line 1: the class name;
   - line 2: a one-line meta ("xStocks at Jupiter price");
   - right: the value and the %.
   
   **SOL:** the line-2 meta reads "Pays network fees · not in total". **Perps:** "None open", or the P&L pill.
7. **Profit and loss:** level-1 tabs Realized · Unrealized, then rows per asset with a P&L pill.

## 17. Profile

### 17a. The person's own profile (Wallet tab)

**Copies:** Phantom's identity head (`phantom/appstore-01`) and OKX's "More" grid idea.

**Blocks:**

1. **Head, 120:**
   - the wallet mark (64);
   - the address at `rowTitle`, with a copy chip;
   - "Solana" `micro` badge;
   - "Wallet made with your email" at `meta`.
2. **Quick grid, 88.** Four 48 circles with labels, in one row: Deposit · Withdraw · History · Invite.
3. **Sections:** each section title is sentence case at `section`, no caps. Rows are 56 (G4 without the right figure).
   - **Money:** Portfolio · Watchlist · Agent activity.
   - **Safety:** Permissions · Recovery (with the yellow "Review" kept) · Return funds.
   - **App:** Notifications · Settings · xorrpad · Help.
4. **Footer:** the version, at `label`.

### 17b. A trader's public profile (crew caller)

**Copies:** fomo's profile (`fomo/appstore-07`), with pump.fun's Open | Closed tabs.

**Better:** the record shown is calls, not unverifiable P&L.

**Blocks:**

1. **Head, 128:**
   - the trader mark (64);
   - the name or address at 20/700;
   - "Caller in 2 crews" at `meta`;
   - a Follow or "Join their crew" button, 32, on the right.
2. **Record, 72.** Three columns, each with its figure at `rowValue` over its label at `label`:
   - Calls: 12;
   - Copies: 40;
   - Avg since call: a pill.
3. **Level-1 tabs:** Open calls · Closed · Crews. Calls render as compact call rows (10).

**Data gap:** followers do not exist in XORR. Follow ships only if a follow model is built. Until then the button is "Join their crew".

## 18. Discover

**Copies:** OKX Explore (`okx-wallet/appstore-03/04`): search, then a hot-categories grid, then sections.

**Better:** the categories cover four markets plus crews and strategies in one place.

**Blocks:**

1. **Stack header:** "Discover".
2. **Search, 40.**
3. **Category grid:** 3×2 tiles, each 112×88, radius 14, `surfaceAlt`. Each tile:
   - the name at 14/600;
   - one live stat at `pill` in colour;
   - a 72×24 sparkline, only where a series exists.
   
   The six tiles and their stats:
   - Stocks: top mover's %;
   - Perps: SOL 24h;
   - Memes: hot count;
   - Predict: markets live;
   - Strategy Market: listed count;
   - Crews: public crews.
   
   Tapping a tile opens that list.
4. **Sections:** each has a `section` header with "See all", followed by 3–5 G4 rows. The 3-column cards go.
   - Top gainers;
   - Top losers;
   - Perps majors;
   - Hot memes;
   - Strategy Market (rows as in 13);
   - Top callers.
5. **Swipe deck:** stays, behind the compass button on Trade and in the Home feature slot.

**Data gap:** tile sparklines need a cached series for each category. Without one, a tile shows only its stat.

## 19. Inbox

**Copies:** GMGN and pump.fun's notification rows, with OKX's text tabs.

**Blocks:**

1. **Stack header:** "Inbox", with the notification settings icon on the right.
2. **Level-1 tabs:** All · Calls · Alerts · Agent.
3. **Rows, 64 each:**
   - a 36 icon or avatar;
   - line 1: the title at 15/600, with the time on the right at `label`;
   - line 2: one line at `meta`;
   - a 6 pt unread dot before the icon.
   
   Calls rows carry the since-call pill on the right.
4. **Empty:** G9: "Nothing needs you". Under it, one `meta` line listing what will land here. Then a "Find a crew" link. The bell tile goes.

---

## Screens not listed above

Settings, Safety, Activity, Deposit, Send, perps setup, New crew, Crew info, xorrpad and onboarding keep their content and take the shared system:
- G2 headers;
- sentence-case `section` titles instead of caps eyebrows;
- G4 rows;
- G6 docks (white buttons become `control`);
- G8 notices;
- G9 empty states.

They have no new layout.

## Build order (highest visible gain first)

1. **Shared system:** G3 tab levels, G4 rows with G5 pills, G6 dock colours, and G11 figures. This touches every list.
2. **The core screens:** Home (1), Trade lists (2a–2d), and the asset, perp and meme pages (3–5).
3. **Social:** the crew room and call card (9, 10), and Chats (11).
4. **Predict:** the prediction page (7) and the Predict list (2c).
5. **Strategy Market:** 13–15.
6. **The rest:** Portfolio, profile, Discover and Inbox (16–19).

**Server work this order depends on:** windowed meme stats, perp `change24h`, and the crew call aggregate.

**Before touching the tab bar:** ask the founder whether to keep Option A or build Option B.
