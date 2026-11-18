# XORR phone layout study: ten trading apps against XORR, 2026-11-18

The founder asked for this study. He said that layout is the only problem, asked us to copy layouts from apps that do them well (pump.fun first), and asked us to judge the fonts. Later he added: "Why is our app styled differently from other trading apps like OKX Wallet? Check their UI and see why ours is shit." This document answers both. `LAYOUT-BLUEPRINT.md` turns the answers into a block-by-block build list for every XORR phone screen.

**Out of scope:** the theme. That means the `#0E0E10` ground, the lavender `#A79CEE` accent, white text, green only on the wordmark dot and for gains and losses, and no outlined cards. Everything below is about layout and type.

## Sources

**Captures.** All captures were made on 2026-11-18. They are internal references and must never be copied into this repo. They live under:

`grokbot/design-references/leader-refs/xorr-layout-study/` (called `REFS/` below)

- **`web-*.jpg`:** real captures from the Claude browser pane with the viewport set to 390×844. No sign-in was used, no human check was solved, and non-essential cookies were rejected.
- **`appstore-*.jpg`:** each app's own public App Store screenshots. They were pulled through the iTunes lookup API. Each app's store URL, version and the raw screenshot URLs are in `REFS/appstore-meta/<app>.json`.
- **Font measurements:** `REFS/fonts-measured.json`, taken with `getComputedStyle` on the live pages.

**XORR today:**

| Sheet | What it shows |
| --- | --- |
| `grokbot/runs/xorr-purple/sheet-1-home.jpg` | Home |
| `sheet-2.jpg` | Trade lists; stock, perp and order tickets |
| `sheet-3.jpg` | Chats, agent chat, Crews, crew room, Discover, Inbox |
| `sheet-4.jpg` | Wallet, Settings, Portfolio, Watchlist, history, profile, xorrpad |
| `sheet-6.jpg` | Discover deck, xStocks, Strategies, Safety, Activity, Top callers |
| `grokbot/runs/xorr-market/sheet-1..3.jpg` | Strategy Market |

Grid cells are named rRcC (row, column), counted from the top left.

**The apps covered, and what was substituted:**

| # | Asked for | Covered by | Captures |
| --- | --- | --- | --- |
| 1 | pump.fun | pump.fun's iOS app (App Store, v35.0.0) plus the founder's description of its token page. **The pump.fun web app is blocked by a Cloudflare "verify you are human" check, which we did not solve.** | `pumpfun/appstore-01..06`, `pumpfun/web-blocked-cloudflare.jpg` |
| 2 | Phantom | Phantom iOS (App Store) plus phantom.com's public token page | `phantom/appstore-01..04`, `phantom/web-01-token-detail-WSOL.jpg` |
| 3 | Axiom | **Substitute: DEX Screener.** axiom.trade sits behind the same Cloudflare human check. The App Store has no official Axiom app ("Axiom Pro: SOL" and "Axiom - Social Trading" are unrelated third parties). DEX Screener does the same job: a Solana pair list plus token stats. | `axiom/web-blocked-cloudflare.jpg`, `dexscreener/web-01..02`, `dexscreener/appstore-01..05` |
| 4 | GMGN | GMGN mobile web plus its iOS app | `gmgn/web-00..03`, `gmgn/appstore-01..08` |
| 5 | Photon or BullX | **Substitute: OKX Wallet** (the founder's own addition). Photon's app needs a sign-in. BullX Neo redirects to a Telegram login and shows "Trading on this version of the app has been disabled". | `photon/web-gated-*.jpg`, `okx-wallet/web-01..03`, `okx-wallet/appstore-01..06` |
| 6 | Jupiter | jup.ag mobile web (swap, token page, Pulse) plus Jupiter Mobile (App Store) | `jupiter/web-01..03`, `jupiter/appstore-01..08` |
| 7 | Hyperliquid | app.hyperliquid.xyz mobile web: SOL perp, order panel, market list | `hyperliquid/web-01..03` |
| 8 | Polymarket | Polymarket iOS (App Store) only. **The browser refused polymarket.com, and curl could not connect to it from this network. kalshi.com was refused the same way.** | `polymarket/appstore-01..08` |
| 9 | Robinhood | Robinhood iOS (App Store) plus robinhood.com's public NVDA page | `robinhood/appstore-01..09`, `robinhood/web-00..01` |
| 10 | Social or copy-trading app | fomo iOS (App Store) plus the fomo.family landing page | `fomo/appstore-01..09`, `fomo/web-00-fomo-landing.jpg` |
| extra | Binance / Bitget Wallet | App Store screenshots only. Both are mostly light-mode, so they were used only to confirm a few patterns. | `binance/appstore-01..07`, `bitget-wallet/appstore-01..10` |

**On the App Store screenshots:** they are each company's own marketing frames of its real app. Treat them as the layout the company chose to show off, not as a pixel-accurate capture.

---

## Why XORR looks different, and worse

Most of this gap is layout and type. It is not the colours. OKX Wallet, pump.fun, GMGN, fomo, Jupiter and Robinhood share one grammar, and XORR breaks it in nine places. Each point below gives the evidence (a capture for each side) and the fix.

### 1. Density: XORR shows almost no market on its main screens

**Evidence:**
- **OKX Wallet Home** (`okx-wallet/appstore-01.jpg`) fits all of this above the fold: a search bar, an account switcher, the balance with its 1-day move and a sparkline, 4 actions, 4 asset tabs and 7 token rows.
- **XORR Home** (`xorr-purple/sheet-1-home.jpg`, middle) fits the balance, 4 actions and a 5-row "Get started" checklist. Not one price is visible until you scroll to "Top movers".
- **OKX's meme list** (`okx-wallet/web-01-trending-list.jpg`) shows 9 rows in 844 pt, and so does GMGN's (`gmgn/web-01-trending.jpg`).
- **XORR Predict** (`sheet-2` r1c3) shows 3 markets per screen, because every market gets two full-width Yes/No buttons.

**Fix:**
- Every list or home screen shows at least 5 data rows above the fold.
- The checklist collapses to a single progress row.
- Predict rows move their buttons onto the row itself (Polymarket's pattern).

### 2. Prose versus numbers: XORR explains, the leaders show

**Evidence.** XORR screens carry full sentences in grey:
- Portfolio: "Nothing was held in this range, so there is no line to draw yet. Fund the wallet and…" (3 lines)
- Strategy Market: a 2-line intro above the list
- Perps: two 2-line "could not be read right now" rows
- Predict: "Jupiter is not available on this server; the rest are listed."
- The Chats crew pitch takes half the screen.

In code, the grey small-text roles (`secondary`, `secondarySm`, `footnote`) are used **1,017 times**. The main row role (`rowPrimary`) is used 223 times.

OKX, Hyperliquid, GMGN and pump.fun have **no sentences at all** on list screens. They use labels and figures only (`okx-wallet/web-01`, `hyperliquid/web-03`, `pumpfun/appstore-02`).

**Fix:**
- At most one line of grey copy per screen.
- Explanations move behind an (i) button into a sheet.
- A venue error becomes one 36 pt "2 venues didn't answer · Retry" row.

### 3. Text contrast: too many greys, used too small

**Evidence.** XORR has **11 grey inks**:

| Ink | Value on the ground | Contrast on `#0E0E10` |
| --- | --- | --- |
| `ink70` | `#B7B7B7` | 9.6:1 |
| `ink65` | `#ABABAB` | 8.4:1 |
| `ink55` | `#8E8E96` | 5.9:1 |
| `ink50` | `#868688` | 5.3:1 |
| `ink45` | `#7A7A7C` | 4.5:1 |
| `ink40` | `#6E6E70` | 3.8:1 |
| `ink38` | `#6A6A6B` | 3.6:1 |
| `ink35` | `#626264` | 3.2:1 |
| `ink32` | `#5B5B5C` | 2.8:1 |
| `ink30` | `#565658` | 2.6:1 |
| `ink28` | `#515153` | 2.4:1 |

- Inks below 4.5:1 (`ink40` down to `ink28`) are referenced 259 times in `app/` and `src/`, chevrons and icons included, and `ink45` (exactly 4.5:1) another 295 times.
- That text is drawn at 9.5–11.5 pt (`tagSm`, `tabLabel`, `footnoteSm`, `secondarySm`).
- OKX uses **one** grey, `#969696` (7.1:1 on black), for all secondary text, set at 12 px (measured in `fonts-measured.json`). Its only 10 px text is inside badges.

**Fix:**
- Two inks for text: white, and `ink55` for everything secondary.
- `ink35` is only for disabled controls.
- Nothing below 11 pt, and grey text not below 12 pt.

### 4. List row anatomy: small logo, small name, a bare change figure

**Evidence:**
- **XORR row** (`sheet-2` r1c1): 34 pt mark, ticker at 14.5/600, company at 12.5 grey, price at 14.5/700, and the change as bare coloured text at 12 pt.
- **OKX** (`okx-wallet/web-01`): 40 pt logo with a chain badge, name at 16, meta at 12, value at 14.
- **pump.fun** (`pumpfun/appstore-02`): 56 pt square token art, market cap as the big right-hand figure, and the change as a **filled pill** with an arrow.
- **Phantom** also puts the change in a filled pill (`phantom/web-01`).
- **Memes:** pump.fun, GMGN and OKX all put **market cap** first. XORR puts the price first, and a $0.0000x price rounds to "$0.0001" (GEKKO in `sheet-2` r1c4).

**Fix:**
- Rows are 64 pt with a 40 pt logo, name at 16/600, meta at 13, and price at 16/600.
- The change sits in a filled pill 22 pt tall, using `upBg`/`downBg` with `up`/`down` text.
- Meme rows lead with market cap.
- Tiny prices use subscript-zero notation.

### 5. Tabs and segmented controls: one pill style for three levels

**Evidence.**
- **XORR** draws the same filled pill-in-a-track for all three levels: the market switch (Stocks / Perps / Predict / Memes), the filters (All / Triad / World; Hot / New / Saved) and the time ranges (1D / 1W / 1M) (`sheet-2`). Nothing tells you which level you are on.
- **OKX** (`okx-wallet/web-01`) uses three distinct styles:
  - level 1 is big text tabs (Trending · Top · Stocks, 18/700, white versus `#969696`, no pill);
  - level 2 is small filled chips;
  - level 3 is tiny time chips.
- **GMGN, fomo and pump.fun** follow the same three levels (`gmgn/web-01`, `fomo/appstore-03`, `pumpfun/appstore-02`).

**Fix:**
- Level 1 is text tabs at 18/700 with a 2 pt lavender underline.
- Level 2 is chips 32 pt tall.
- Level 3 is 28 pt time chips.

### 6. The Home layout: no search field, no list, no shortcuts

**Evidence.**
- **OKX Home** (`okx-wallet/appstore-01`): a search **field** (not an icon) opens the screen. Then come the account and balance, round actions, asset tabs and a token list.
- **Jupiter Mobile** (`jupiter/appstore-01`) adds an 8-icon quick-entry grid: Send, Deposit, Scan, Swap, Earn, Perps, Refer, More.
- **pump.fun and fomo** (`pumpfun/appstore-02`, `fomo/appstore-03`) open on the balance with a Deposit pill, then a horizontal strip of top trades or callouts, then the list.
- **Binance and Bitget** add a banner slot.
- **XORR Home** has a search icon, a bell, the balance, 4 actions, then a checklist, an agent pill, a "Swipe the market" card, and only then movers.

**Fix:**
- Search field, then balance, actions, Holdings / Watchlist / Movers tabs and rows.
- After those, one strip of crew calls and one banner slot for XORR's own features (swipe deck, xorrpad, Strategy Market).

### 7. The bottom nav: four unlabelled icons

**Evidence.**
- **OKX:** 5 labelled tabs with a raised lime **DEX** button in the centre (`okx-wallet/appstore-01`).
- **GMGN:** 5 labelled tabs (`gmgn/appstore-04`); GMGN's web version has 8.
- **Jupiter web:** 6 labelled tabs (`jupiter/web-01`).
- **Hyperliquid:** 3 labelled tabs (`hyperliquid/web-01`).
- **Polymarket:** 5 labelled tabs (`polymarket/appstore-02`).
- **pump.fun:** 4 icons plus a search circle, unlabelled (`pumpfun/appstore-02`).
- **XORR:** 4 unlabelled icons in a floating pill (`sheet-2`). The labels exist only for screen readers.

Five of the six trading apps label their tabs.

**Fix: the founder's call.** Standing rule: the tab bar is not restyled without his yes. The two options are spelled out in the blueprint.
- **Option A (no change):** keep the bar exactly as it is.
- **Option B:** add 11 pt labels under the icons. This could also mean pump.fun and OKX's raised centre action: a fifth, raised X slot that opens a quick trade.

### 8. Buy and sell colours, and where the CTA sits

**Evidence.**
- **Single bottom CTA:** most leaders put one dominant, full-width CTA at the very bottom:
  - OKX: a lime "Trade" (`okx-wallet/web-03`);
  - Jupiter: a lime "Buy" plus a quick-buy bolt (`jupiter/web-02`);
  - pump.fun: a white "Get with Pay" (`pumpfun/appstore-06`);
  - Robinhood: a green "Trade" (`robinhood/web-01`).
- **Two sides:** where two sides sit side by side, the primary side is filled and the other is not loud (GMGN, `gmgn/appstore-08`).
- **XORR** places a lavender **Buy** next to a **white Sell** (`sheet-2` r2c1). White on black is the highest-contrast thing on the screen, so the eye lands on Sell, which is the wrong button.

**Fix:**
- Buy and Long use the lavender fill.
- Sell and Short use the dark `control` fill (`#1C1C20`) with a white label.
- With no holding, show a single full-width Buy.
- Buy is never green: under the theme, green is gains and losses only.

### 9. Number typography: heavy, tight and imprecise

**Evidence:**
- **XORR:** every figure is Inter 700 with −1 to −2 pt tracking. That means 42 on a price, 46 on the balance and 52 on the ticket amount.
- **The leaders draw big figures lighter:**
  - Robinhood: 32/500 (`robinhood/web-01`);
  - Phantom: 30/400 (`phantom/web-01`);
  - Jupiter's token price: 20/500 (`jupiter/web-02`);
  - Hyperliquid: 20/400.
- **Decimals:** fomo and GMGN dim the decimals of a balance ($917,526**.86**, `fomo/appstore-03`).
- **Tiny prices:** GMGN and Jupiter use subscript zeros ($0.0₅48827 in `gmgn/appstore-08`; $0.0₃349 in `jupiter/web-03`).
- **XORR's tiny prices:** they print "$0.0001" and lose the figure.

**Fix:**
- Hero figures at 600.
- Tracking of −2% instead of −1 to −2 pt.
- Balance decimals in `ink55`.
- Subscript zeros below $0.001.
- K/M/B for market cap and volume.
- See the type scale at the end of this document.

---

## The apps, one by one

### 1. pump.fun: social trading on a meme list

Captures: `pumpfun/appstore-01..06`. The web app is blocked.

- **Home and list** (`appstore-02`):
  - The header shows an avatar, the balance ($67,420.01) with its day move in a green pill, a Deposit pill and a bell.
  - Text tabs: Trending | Movers.
  - **Rows** are about 64 pt:
    - left: square 56 pt art with a verified tick;
    - middle: the name with a HOT tag, and the ticker with a stack of holder avatars under it;
    - right: market cap in big bold type with the change in a filled pill under it.
  - Each row is tinted faintly in its direction.
- **Feed** (`appstore-04`): posts show avatar, name and time, then text, then an **embedded position card** (token, "Position $370.41K", "Net PnL +$432.28K"), then share, like, repost, reply and views.
- **Token page** (`appstore-06`; it matches the founder's description):
  - **Header:** a back button, the ticker, age, holder count, star and share.
  - **Identity:** big art, name, ticker, copy and X.
  - **Price and holders:** the price sits top right, small, with a pill. Under the identity: "165K holders, including 0xOmnia and SossaDotKek", with friend avatars.
  - **Chart:** holder-avatar markers, and the buys listed down the left edge.
  - **Below the chart:** time chips (1h 4h 1d 1w 1mo) plus Alert.
  - **Open position card:** Position $248.24, the profit and loss, and Take profit.
  - **CTA:** a full-width white CTA.
  - **Per the founder:** Stats and Audit tabs with 5M/1H/24H, buy and sell counts, volume bars, and a 5-item nav with a centre +.
- **Ticket** (`appstore-03`):
  - A sheet: token row plus an Auto toggle.
  - A $1,000 amount, centred and huge, with "Acquiring Jimothy" under it.
  - A payment chip, then **4 equal preset chips** ($50, $100, $250, $500).
  - A keypad, an "Order details ▾" expander, then a full-width white CTA.
- **Profile** (`appstore-05`):
  - **Head:** a cover image, avatar, Follow pill and handle.
  - **Big P&L figure:** $578,392.16 on the right, with +$ and % and a 7D picker.
  - **Social line:** "2 Following, 11.3K Followers, 0 Coins", and "followed by…".
  - **Tabs:** Open | Closed | Replies | Activity.
  - **Position rows:** each carries the caller's thesis note.
- **Nav:** a floating pill of 4 icons plus a separate search circle.
- **Better than XORR:** every social object carries the poster's own position and P&L, and the list is a wall of figures.

### 2. Phantom: the theme's own source

Captures: `phantom/appstore-01..04`, `web-01`.

- **Navigation:** a top segmented pill (Home | Trade | Explore) next to the avatar. The redesign has no bottom tab bar.
- **Home:**
  - The balance is left-aligned with "+$534.56 Today".
  - A Cash row comes next.
  - A "Tokens" title follows, with rows in grouped filled cells: logo, name, amount, value and change.
- **Trade:** You pay / You receive boxes, then a token table ranked by market cap with filters (Rank · Solana · 24h).
- **Explore:** chips (Tokens · People · Sites), Trending Tokens rows, Trending Sites.
- **Token page (web):**
  - Logo 56, name 20/400, price 30/400.
  - Change shown as `+$2.43` plus a **filled green pill** `+3.38%` plus "Today".
  - A full-bleed chart.
  - Range chips with the active one filled.
  - Facts in 2-up tiles, and a **sticky lavender "Buy WSOL"** at the bottom.
- **Better than XORR:** Phantom is the light-weight version of XORR's own palette. Its numbers are regular weight, and its CTA docks at the bottom.

### 3. DEX Screener (substitute for Axiom)

Captures: `dexscreener/web-01..02`, `appstore-01..05`.

- **List:** a table with header stats (24h volume, transactions, latest block), a trend selector (5M 1H 6H 24H) and columns for token, MCAP and price.
- **Token page (`web-02`):** this is the **stats block the founder described on pump.fun**:
  - Price in USD, price in SOL, Liquidity, FDV and Market cap in boxes.
  - Then a 5M | 1H | 6H | 24H switch showing the change for each window.
  - Below the switch, three pairs, each with a two-colour split bar:
    - TXNS, with BUYS and SELLS;
    - VOLUME, with BUY VOL and SELL VOL;
    - TRADERS, with BUYERS and SELLERS.
  - A bottom bar: Info | Chart+Txns | Chart | Txns.
- **Better than XORR:** XORR's meme page has no flow data at all. XORR's `/memes` API does not return buy or sell counts (`src/memes/api.ts`).

### 4. GMGN: dense meme terminal plus callouts

Captures: `gmgn/web-00..03`, `appstore-01..08`. Font: Geist.

- **Trending** (`web-01`):
  - Time chips (1m 5m 1h 6h 24h).
  - Columns: Token / Age, then MC, then a quick-buy bolt button.
  - Each row:
    - left: a 40 pt token image with a launchpad badge;
    - middle: the name, plus age in orange and the shortened mint;
    - right: MC in cyan, with the change below it.
- **Token page (`web-02`):**
  - **Identity:** image, name, age, holders and social links.
  - **Top right:** "Total Tax" and MC $35.32K at 20/500.
  - **Change pills by window:** 5m, 1h, 6h, 24h.
  - **Chart:** an interval row above it.
  - **Below the chart:** tabs for Trades | Positions | Holders 672.
- **Callout feed (`web-03`):** each card has avatar, name, platform badge and time, then the message, then a **token pill**: logo, ticker, "MC $8.13K, Hold $151.46, +$42.67". This is the poster's own holding and P&L, inline.
- **App:**
  - **Ticket (`appstore-01`):** a sheet with the token and MC, then $100, then 4 preset chips, then a keypad, then a Pay CTA.
  - **Leaderboard (`appstore-02`):** a podium-ranked trader list with PnL.
  - **Profile (`appstore-05`):** Following / Followers / X, avg hold, trades, joined, the balance with dimmed decimals, 24h/7d/30d/All, a chart, then Positions | Callouts.
  - **Token page (`appstore-08`):** price with subscript zeros, a chart with **avatar markers for smart money and friends**, Holders / Activity / Trader / Order tabs, a "Best Callout" quote, and **green Buy and pink Sell side by side**.
- **Nav:** 5 labelled tabs in the app (Discover, Trenches, Track, Traders, You) and 8 on the web.

### 5. OKX Wallet (substitute for Photon/BullX; the founder's reference)

Captures: `okx-wallet/web-01..03`, `appstore-01..06`. Font: OKXSans.

- **Home (`appstore-01`), top to bottom:**
  - A grid icon, a **search field** ("Crypto, address, DApp"), a globe and a messages icon.
  - The account switcher, the balance at about 30/600, and "−$0.10 (−0.11%) 1D" with a **pixel sparkline**.
  - **4 round actions:** Send, Receive, History, More.
  - **Tabs:** Crypto | DeFi | DApps | Approvals.
  - **Token rows:**
    - left: a 40 pt logo, the name, an APY badge, and the amount;
    - right: the value, with the price and change.
  - **Nav:** 5 labelled tabs with a raised lime DEX button in the centre.
- **Explore (`appstore-03/04`):**
  - A search field.
  - **Hot categories** as a 3×2 tile grid (OKX Boost, Web3 AI, AI Stocks, Wallstreet, Stocks, Mag 7). Each tile has a % move and a sparkline.
  - An **RWA** section with chips (All · Stocks · Precious metals) and stock-token rows.
- **Trade (`appstore-05`):**
  - Tabs: Swap | Advanced | Bridge | Copy trading.
  - A chart over a split panel: the order form (Buy / Sell segment, order type, pay-with, amount and slider) on one side, the order book on the other.
- **Trending web (`web-01`):**
  - Level-1 text tabs (Trending · Top · Stocks · OKX Boost) at 18/700.
  - A time chip, a filter count and a network picker.
  - **Rows:** image 44, then name 16/400 with badges, then "age · mint · copy · watchers" at 12 in `#969696`; MC at 14 (orange) and change at 12 on the right.
- **Stocks list (`web-02`):** the company name leads, with the xStock ticker and a country flag under it. Columns: price, 24h change, market cap, turnover and P/E. The default sort is turnover.
- **Token page (`web-03`):**
  - A one-line identity: logo, symbol, name, age and mint.
  - Price top right with "+3.49% (24h)".
  - Tabs: Chart | Info | Risk | DeFi.
  - Small filled interval chips, then the chart.
  - Then Positions | Trades | Orders plus an "Instant trade" chip.
  - A **full-width lime Trade** button docked at the bottom.
- **Better than XORR:** search first; the list as the home; one grey; three tab levels; a labelled 5-tab nav; one docked CTA.

### 6. Jupiter: Solana's reference app

Captures: `jupiter/web-01..03`, `appstore-01..08`. Font: Inter.

- **Swap (`web-01`):**
  - Market | Limit | DCA tabs.
  - A Sell box, a flip button, a Buy box, and a full-width lime CTA.
  - Token chips below.
- **Token page (`web-02`):**
  - **Header:** identity (logo 40, name 16/600, verified tick, sub-name and copy), then star, share and more.
  - **Price row:** price 20/500 tnum, change with an arrow and "24h", and **Market cap on the right**.
  - **Chart:** interval chips (Auto 4h 15m 1h 1D) above it.
  - **Tabs:** Overview | Holders 3.82M | Trades, then Liquidity / 24h Vol tiles.
  - **Sticky dock:** a quick-buy bolt circle plus a big **Buy** pill.
- **Pulse (`web-03`):**
  - A Fear & Greed card, then category chips: All · DeFi · **Stocks** · Bridged · Memes. Stocks and memes share one list.
  - Rows: star, avatar with a launchpad badge, name, age and social icons.
  - Price with subscript zeros ($0.0₃349), and the change or multiple ("67x"), then market cap.
- **Jupiter Mobile (`appstore-01/02`):**
  - **Home:** the balance centred, then an **8-icon quick grid**, then Spend balance, then a watchlist.
  - **Tokens:** Tokens | Stocks | Earn tabs, filter chips (Trending · Top Traded · Alphascan), time chips (24h 6h 1h 5m) and filters (New · Soon · Bonded).
  - **Rows:** star, art, and stats icons.
- **Nav (web):** 6 labelled tabs: Swap, Pulse, Baskets, Perps, Lend, Portfolio.

### 7. Hyperliquid: the perp standard

Captures: `hyperliquid/web-01..03`. Font: Inter, regular only.

- **Perp (`web-01`):**
  - **Header:** the pair "SOL-USDC" at 20, a **leverage chip "20x"** under it, and the price at 20 with "+2.251 / +3.11%".
  - **Tabs:** Chart | Order Book | Trades | Funding.
  - **Chart controls:** interval chips (5m 1h D), then the chart.
  - **Below the chart:** Balances | Positions | Open Orders | TWAP | Trade History.
- **Order panel (`web-02`):**
  - Market ▾ · Cross ▾ · 20x ▾.
  - A **Buy / Long | Sell / Short** segment.
  - Available to trade, then size with its unit, then a % slider with input.
  - Reduce Only, then TP/SL.
  - Liquidation price, order value, margin required and slippage.
  - The CTA, with the order book beside the form.
- **Market list (`web-03`):**
  - A search field, then Strict / All.
  - Tabs: All · Perps · Spot · Crypto · Tradfi · HIP-3.
  - **Rows:**
    - left: the name with a leverage chip;
    - middle: Volume / Open interest;
    - right: last price / 24h change.
- **Nav:** 3 labelled tabs (Markets, Trade, Account).
- **Better than XORR:** every perp row has its 24h change and volume. XORR's perp rows have neither (`sheet-2` r1c2).

### 8. Polymarket: prediction detail and group chat

Captures: `polymarket/appstore-01..08`.

- **Home (`02`):**
  - Category icons, then Games / Futures chips.
  - A featured banner.
  - Trending and Live lists: each team row has its score and a % chip.
  - A floating "Build a Combo" button.
- **Nav:** Home, Live, Portfolio $97, Squads, Search.
- **Combo (`04`):** cost, then to-win, then legs with %, then a full-width Buy.
- **Market detail (`07`):**
  - A live meta line, then the title in caps.
  - The scoreboard.
  - A **multi-line probability chart** with each outcome's % at its line end (67% / 33%).
  - All | Game | Live, then "**37,854 chatting**" with a live chat preview.
- **Chat (`05`):**
  - Each message carries the poster's **position badge** ("FCB $20").
  - Emoji reactions.
  - A "Say something" composer.
  - Outcome buttons, coloured as the outcomes, docked under the chat.
- **Squads (`05`):** group chats with friends ("Logan and friends, 121,234 members, Join").
- **Live trade (`06`):** a huge price, "42% chance to win", and **3 one-tap amount buttons** ($1 $5 $10).
- **Better than XORR:** one event card per question (XORR lists each candidate as a separate market), probability as the hero figure, and chat attached to the market.

### 9. Robinhood: the simple bar

Captures: `robinhood/appstore-01..09`, `web-00..01`. Font: Capsule Sans.

- **Home (`01`):** "Investing" over the value, left-aligned. A full-bleed line chart, then range chips (1D 1W 1M 3M YTD 1Y ALL), with the active chip filled.
- **Stock page (`web-01`):**
  - Name 32/500, then price 32/500.
  - The change at 13/700 with the session label.
  - "24 Hour Market", the chart, range chips at 13/700 with 2 px tracking.
  - **A single full-width green CTA docked at the bottom.**
- **Predictions (`03`):** a search icon plus chips (Combo, Live, Elections, Baseball). Market cards hold a question, outcome bars with %, and a white Trade pill. "Newly listed" follows.
- **Crypto detail (`04`):** "Crypto $1,500.00", a ▲ change, "Today", then LIVE 1D 1W…
- **Pro charts (`07`):** order lines drawn on the candles (Buy Stop, Sell Limit).
- **Note:** robinhood.com shows "NVIDIA Stock Tokens are available to self-custodial users on Robinhood Wallet" (`web-00`). Robinhood is in XORR's tokenized-stock lane.

### 10. fomo: the copy-trading social app

Captures: `fomo/appstore-01..09`, `web-00`. Font: Aeonik on the web.

- **Home (`03`):**
  - Logo, then the balance with **dimmed cents** and "+$91,240.00 24h", with Deposit as a big right-hand pill.
  - **Weekly Top Trades:** horizontal cards, each showing a trader and their gain.
  - **Tabs:** Watchlist | Tokens | Perps (underlined), then chips (Crypto · Trending · Most held · Graduated).
  - **Rows:**
    - left: logo 40 with a chain badge, the name, and MC;
    - right: the price, with ▲ and % under it.
- **Feed (`04`):**
  - Global | Friends tabs.
  - **Each trade is a single line:** avatar, name, an action tag (Buy, "10x Long", Thesis, Closed) and the age. Under it sits one token line: "CASHCAT $24K at $118M MC" or "SOL $52K at $77.66".
  - **Closed trades** show a P&L card.
- **Profile (`07`):**
  - Identity and bio.
  - "214 Following, 12.8K Followers", then avg hold, trades and joined.
  - The value with dimmed cents, then 24h | 7d | 30d | All, then a line chart.
  - Total cash with + and ⋯.
  - Positions (4): Open • | Closed, then All | Tokens | Perps chips.
- **Leaderboard and Clans (`02`, `08`):**
  - Your rank sits pinned on top.
  - **Clans:** ranked by combined P&L. Each row shows the clan, its members count and its P&L.
- **Ticket (`01`):** $100, then the token amount, then 25% 50% 75% 100% chips, then a keypad, then "Buy with Pay".
- **Token page (`09`):** price, then market cap on the right, then a step chart with entry markers, then Holders | Feed | About, then a Friends filter, then a green Buy.
- **Better than XORR:** the trade is the social object, one compact line with the figures in it. XORR's crew room spends 4–6 lines per call plus system lines.

---

## Screen by screen: what the leaders do

Each table is followed by **the pattern to copy**. "Above the fold" means at 390×844 with the nav on screen.

### Home or portfolio

| App | Information order | Above the fold | Primary action | Nav | Density |
| --- | --- | --- | --- | --- | --- |
| OKX Wallet | search → account → balance + 1D + sparkline → 4 actions → asset tabs → rows | 7 token rows | Raised DEX tab (centre) | 5 labelled, raised centre | high |
| Jupiter Mobile | balance → 8-icon grid → spend → watchlist | 3 watchlist rows | Send/Deposit/Swap grid | (app) bottom bar | medium |
| pump.fun | balance + pill + Deposit → Trending/Movers → rows | 8 rows | Deposit pill top right | 4 icons + search | high |
| fomo | balance (dim cents) + Deposit → top-trade cards → tabs → chips → rows | 4 rows + 3 cards | Deposit pill | bottom bar | high |
| Robinhood | value → chart → ranges → (lists below) | chart | none on Home; per asset | 5 | low, but every pixel is data |
| Phantom | balance → Cash → Tokens rows | 5 rows | top segmented | top pill, no bottom bar | medium |
| **XORR** | address/search icon/bell → balance → 4 actions → checklist → agent → swipe card → movers | **0 rows** | Trade action (accent circle) | 4 unlabelled icons | low |

**Pattern to copy: OKX Wallet's Home order with pump.fun's header.** The order is: a search field; the balance (left-aligned, decimals dimmed, day move); 4 actions; text tabs (Holdings · Watchlist · Movers); rows. A crew-calls strip and one XORR banner slot come after the first rows, never before.

### Markets list or discover

| App | Level-1 switch | Filters | Row (left → right) | Change shown as | Density |
| --- | --- | --- | --- | --- | --- |
| OKX (web-01/02) | Text tabs 18/700: Trending · Top · Stocks · Boost | time chip, filter count, network | img 44, name 16, badges, meta 12 / MC 14, change 12 | coloured text | 9 rows |
| GMGN (web-01) | New pair · Picks · Blue Chip · Trending (text) | 1m 5m 1h 6h 24h chips | star, img 40, name, age + mint / MC, change / ⚡ buy | coloured text | 7 rows |
| pump.fun (app-02) | Trending · Movers (text) | — | art 56, name + HOT, ticker + holders / MC bold, change pill | **filled pill** | 8 rows |
| Hyperliquid (web-03) | All · Perps · Spot · Crypto · Tradfi · HIP-3 | Strict / All | name-USDC + lev chip / Vol + OI / price + 24h | coloured text | 11 rows |
| Jupiter Pulse (web-03) | All · DeFi · Stocks · Bridged · Memes chips | 24h ▾ · Popular ▾ | star, avatar, name, age / price + change / MC | coloured text | 5 rows (after a hero card) |
| Polymarket (app-02) | category icons + chips | Live | team rows + % chip | % chip | 6 games |
| **XORR** (sheet-2) | 4-way **pill segment** | pill segment (same style) | mark 34, ticker 14.5, company 12.5 / price 14.5, change 12 | coloured text | 9 stocks; **3 predict** |

**Pattern to copy:**
- **Navigation:** OKX's text tabs for level 1, GMGN-style chips for windows, and Hyperliquid's column header row.
- **Rows:** pump.fun's row emphasis: the key figure is big and the change is a filled pill.
- **Memes:** lead with MC.
- **Perps:** carry a leverage chip and the 24h change.
- **Predict:** one event card with outcome rows (Polymarket).

### Token, stock or perp detail

| App | Header | Hero figure | Chart | Below chart | CTA |
| --- | --- | --- | --- | --- | --- |
| pump.fun (app-06) | back, ticker, age, holders, ★, share | small price + pill (top right); identity big | holder-avatar + buy markers | 1h 4h 1d 1w 1mo + Alert; your open position card; Stats/Audit (founder) | full-width white "Get" |
| Jupiter (web-02) | logo 40, name, verified, ★ share ⋯ | price 20/500 + change; MC right | interval chips above | Overview · Holders · Trades; stat tiles | bolt quick-buy + full-width Buy |
| OKX (web-03) | one line: logo, symbol, age, mint | price top right | interval chips | Positions · Trades · Orders; Instant trade | full-width Trade |
| Hyperliquid (web-01) | pair + lev chip | price 20 + abs/% | Chart · Book · Trades · Funding | Balances · Positions · Orders · TWAP · History | Trade tab |
| Robinhood (web-01) | name 32/500 | price 32/500 + change | full-bleed line | ranges (filled active) | full-width green |
| Phantom (web-01) | logo 56 | name 20 + price 30/400 + pill | full-bleed line | ranges; 2-up facts | sticky lavender Buy |
| GMGN (app-08) | logo, name, age, mint, ★ 🔔 share | price (subscript zeros) + MC + Vol | smart-money avatar markers | Holders · Activity · Trader · Order; Best Callout | Buy green + Sell pink |
| **XORR** (sheet-2 r2c1/r2c3) | back, ticker, ★ 🔔 | price 42/700 + change | candles + "Tap a candle to read it" | ranges; 4 fact rows | Buy lavender + **Sell white** |

**Pattern to copy: Jupiter and OKX's compact top (identity line, then price with the key stat on the right), Robinhood's full-bleed chart and docked CTA, and pump.fun's position card and chart markers.** XORR can do the markers better: it already marks the person's own fills (`src/markets/chartFills.ts`), and it can add the entries of their crews' calls. Those are real, attributed markers. pump.fun's markers are anonymous holders.

### The trade or order ticket

| App | Container | Amount | Presets | Details | CTA |
| --- | --- | --- | --- | --- | --- |
| pump.fun (app-03) | sheet | $1,000 centred, huge | 4 equal chips | "Order details ▾" collapsed | full-width white |
| GMGN (app-01) | sheet | $100 centred | 4 chips ($50 $100 $500 $750) | fee line | full-width Pay |
| fomo (app-01) | sheet | $100 + token amount | 25/50/75/100% | — | full-width |
| Hyperliquid (web-02) | inline panel | size field + unit | % slider | liq. price, value, margin, slippage | full-width |
| Jupiter (web-01) | inline card | Sell/Buy boxes | — | route (Ultra) | full-width lime |
| Polymarket (app-06) | live card | — | **one-tap $1 $5 $10** | — | the buttons are the CTA |
| **XORR** (sheet-2 r2c2/r2c4) | sheet | $25 at 52/700 | 3 chips | slippage row (spot); dial, liq., venue, fee, slippage (perps) | full-width at bottom |

**Pattern to copy: pump.fun's sheet** (identity row, amount, 4 equal presets, keypad, collapsed "Order details", docked CTA). For perps, add Hyperliquid's side segment and a leverage row. XORR is already close here; the fixes are 4 presets, collapsing the detail rows, and a lighter amount weight.

### Prediction market detail

| App | Title | Hero | Chart | Outcomes | Social | CTA |
| --- | --- | --- | --- | --- | --- | --- |
| Polymarket (app-07/05) | live meta + title | each outcome % at line end | multi-line probability | team-coloured buttons with % | "37,854 chatting"; position badges on messages | outcome buttons |
| Robinhood (app-03) | question | outcome bars with % | — | bars | — | white Trade pill |
| **XORR** (sheet-2 r1c3, list only) | title | "54% chance" | none on list | Yes/No full-width per market | none | per row |

**Pattern to copy: Polymarket's market page.** Show probability as the hero, a probability chart, outcome rows with Yes/No on each row, and chat under the market. XORR does the chat better by attaching it to the person's crews, with each member's real position.

### Social feed or calls

| App | Unit | Lines per trade | Figures inline | Actions |
| --- | --- | --- | --- | --- |
| fomo (app-04) | one event line | 2 | size, MC or entry, side + leverage tag | tap |
| GMGN (web-03) | post card + token pill | 3–4 | MC, hold $, P&L $ | like, dislike |
| pump.fun (app-04) | post + position card | 4–5 | position $, net P&L | like, repost, reply, views |
| Polymarket chat (app-05) | message + position badge | 1–2 | position $ | reactions |
| **XORR crew room** (sheet-3 r2c1) | message bubbles, call card, system lines | call card 6 lines; each join is its own line | entry, now, since call, size | Copy |

**Pattern to copy:** fomo's one-line trade events for the stream, with a pump.fun or GMGN-style position card only for calls. Joins and leaves collapse into one line. Every message from a member with a position carries Polymarket's position badge.

### Chat room

| App | Header | Message | Composer | Docked action |
| --- | --- | --- | --- | --- |
| Polymarket (app-05) | — | avatar, name, position badge, recency | "Say something" + emoji | outcome buttons |
| Robinhood support (app-09) | title + End chat | bubbles | text field | — |
| **XORR agent chat** (sheet-3 r1c3) | orb, name, status, ✕ | bubbles; quote chip | field + emoji + sparkle + send | — |
| **XORR crew room** (sheet-3 r2c1) | avatar, name, members/calls, ⋯ | name, CALLER tag, bubble | (members) / Join CTA | Join |

**Pattern to copy: Polymarket chat** (badges and docked actions). XORR's agent chat is already close: keep the quote and proposal cards, and add a row of suggestion chips above the composer.

### Profile

| App | Head | Hero | Social line | Tabs |
| --- | --- | --- | --- | --- |
| pump.fun (app-05) | cover, avatar, Follow | P&L $ + % + 7D | following / followers / coins + "followed by" | Open · Closed · Replies · Activity |
| fomo (app-07) | avatar, bio | value (dim cents) + 24h/7d/30d/All + chart | following / followers; avg hold, trades, joined | Positions: Open/Closed; All · Tokens · Perps |
| GMGN (app-05) | avatar, Rewards | value + chart | following / followers / X; avg hold, trades, joined | Positions · Callouts |
| **XORR trader profile** (sheet-4 r2c2) | avatar letter, address | none | none | Activity · Permissions · Settings · Return funds |

**Pattern to copy: fomo's profile.** Use it for a crew caller's public page. XORR's version leads with call record, not P&L: calls, copies, and the average move since call. XORR has these from `traderRecord.ts`. The person's own Wallet tab stays a settings list.

### Agent or strategy pages

Nobody in this set has a strategy market. The nearest patterns are:
- **Leaderboards:** GMGN `app-02`, fomo `app-02/08`, pump.fun `app-01`;
- **A record page:** the profile layouts above (hero figure, range, chart, stats, tabs);
- **Copy trading:** OKX Trade → "Copy trading" tab (`app-05`).

| App | List row | Detail hero | Proof |
| --- | --- | --- | --- |
| GMGN leaderboard | rank, avatar, name / P&L + recent coins | — | — |
| fomo clans | rank, clan, members / combined P&L | — | — |
| **XORR Strategy Market** (xorr-market sheet-1) | logo, title (2 lines), luck badge, meta / +0.0%, "Under a day live", DSR, subscribers, price | +0.00% at 52 | **anchored on Solana, luck score, deflated Sharpe** |

**Pattern to copy:**
- The list is a leaderboard row, with the forward return as a filled pill, and the luck badge and price on line 2.
- The detail page is a fomo-style profile: hero figure, then range, then chart, then a stats grid.
- XORR's proof (luck score, deflated Sharpe, hash chain anchored on Solana) is what no one else has. It should be the second block on the detail page, not buried.

---

## Font review

| App | Family | Hero figure | Row name | Row figure | Secondary | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| OKX Wallet | OKXSans | ~30/600 (app) | 16/400 | 14/400 | 12/400 `#969696` | only sizes 10–12–14–16–18; text tabs 18/700 |
| Jupiter | **Inter** | 20/500 −0.5 px tnum (token); 32/600 (swap) | 16/600 | 14/500 −0.35 px tnum | 12/400 | tnum only on figures |
| Hyperliquid | **Inter** (as "OurFont"; regular face only) | 20/400 | 16/400 | 16/400 | 12/400 | one weight for everything |
| GMGN | Geist | 20/500 | 13/500 | 14/500 | 11–12/400 | −0.2 px tracking and tnum on body |
| Robinhood | Capsule Sans Display / Text | 32/500 −0.33 px | — | — | 13/700 labels | ranges 13/700 +2 px |
| Phantom (web) | Phantom (custom) | 30/400 −0.75 px | 20/400 | 16/350 | 13/400 | light weights |
| DEX Screener | Poppins + Space Grotesk | 15/600 stats | 13/700 | 14/400 | 12–13/400 | |
| fomo | Aeonik (web) | not measured in app | | | | |
| pump.fun, Polymarket, Axiom, Photon, BullX | not measured | | | | | human check, sign-in, or unreachable |
| **XORR** | **Inter** 400–800 | **46–52/700, −1.4 to −2 pt** | 14.5/600 | 14.5/700 | 11.5–12.5/400 `ink55` | **38 roles, 24 sizes, 7 of them half-points, floor 9.5** |

**Verdict: keep Inter.** Two of the leaders, Jupiter and Hyperliquid, use Inter, and OKX's and Geist's metrics are close to it. No app on this list wins because of its typeface. The family is fine, and the scale is not:

1. **Too many roles.** XORR has 38 roles across 24 sizes, with half-point steps (15.5, 14.5, 13.5, 12.5, 11.5, 10.5, 9.5). That is visual noise. OKX gets by with 5 sizes.
2. **Figures too heavy and too tight.** Every figure is 700 with −1 to −2 pt tracking, and the heroes reach 52 pt. The leaders draw hero figures at 400–600, and none goes above ~32 pt except the ticket amount.
3. **Rows too small and secondary text too small.** Row names are 14.5 against 16 at OKX and Jupiter. Secondary text goes down to 9.5–11.5 against 12 everywhere else.
4. **Uppercase tracked eyebrows.** Labels such as "MONEY", "WALLET", "WHERE IT SITS" and "CREWS" (11/600 with +1.32 tracking) are set where every leader uses sentence-case section titles at 16–18/600.
5. **Tabular figures on every role**, prose included (`src/ui/type.ts` `base`). Use tabular figures on numeric roles only. Inter's tabular "1" is wide and loosens words like "1 call".

**Optional, same family:** Inter 4's display cut (Inter Display) for roles of 24 pt and above. It has tighter built-in spacing, so the negative tracking can be dropped. This only applies if the app moves to Inter 4 font files. It is not required.

### Recommended type scale (Inter, integer sizes, 14 roles)

| Role | Size / line | Weight | Tracking | Figures | Ink | Replaces |
| --- | --- | --- | --- | --- | --- | --- |
| `displayL` (Home balance, Portfolio, Strategy forward return) | 40 / 48 | 600 | −0.8 (−2%) | tabular; decimals in `ink55` | white | `heroBalance` 46, `pnlHero` 46, `heroAmount` 52 (non-ticket) |
| `displayM` (asset price, meme MC, prediction %) | 34 / 40 | 600 | −0.7 | tabular | white | `priceLg` 42, `priceMd` 38, `priceSm` 36 |
| `amount` (ticket keypad entry only) | 48 / 56 | 600 | −1.0 | tabular | white | `heroAmount` 52, `amountLg` 32, `amountMd` 30 |
| `title` (screen titles) | 22 / 28 | 700 | −0.3 | — | white | `screenTitle` 22, `titleLg` 26, `onboardingTitle` 26 |
| `tab` (level-1 text tabs) | 18 / 24 | 700 active / 600 idle | −0.2 | — | white / `ink55` | the 4-way pill segment |
| `section` (section titles, sheet titles) | 18 / 24 | 600 | −0.2 | — | white | `sheetTitle` 19, `cardTitleLg` 17, `eyebrow` caps |
| `rowTitle` | 16 / 20 | 600 | 0 | — | white | `rowPrimary` 14.5, `rowPrimaryLg` 15.5, `cardTitle` 16 |
| `rowValue` | 16 / 20 | 600 | 0 | tabular | white | `value` 14.5 |
| `body` | 15 / 22 | 400 | 0 | proportional | white | `bodyLg` 14.5, `body` 14 |
| `meta` (row line 2, captions) | 13 / 18 | 400 | 0 | tabular when numeric | `ink55` | `secondary` 12.5, `secondarySm` 11.5, `bodySm` 13.5, `footnote` 11 |
| `pill` (change pills, chips, time chips) | 13 / 16 | 600 | 0 | tabular | `up`/`down` on `upBg`/`downBg`; white on `chip` | `delta` 12, `chipDelta` 11.5, `control` 13 |
| `button` | 16 / 20 | 600 | 0 | — | `accentInk` on accent; white on `control` | `button` 15.5 |
| `label` (column headers, stat labels, tab-bar labels if added) | 12 / 16 | 500 | 0 | — | `ink55` | `tabLabel` 9.5, `eyebrowSm` 10, `footnoteSm` 10.5 |
| `micro` (badges: CALLER, LIKELY LUCK, HOT) | 11 / 14 | 600 | +0.4, caps | — | per badge | `tag` 10, `tagSm` 9.5, `chip*` 10–11.5 |

**Number formatting** (applies with any scale):
- **Balances:** whole part white, decimals in `ink55` (fomo, GMGN).
- **Prices under $0.001:** subscript zeros, for example `$0.0₄166` (GMGN, Jupiter).
- **Market cap and volume:** K/M/B with 3 significant figures (`compactMoney`).
- **Change:** in a filled pill on lists, with a sign and no arrow glyph. On detail headers, plain coloured text with the absolute and % move.
- **Leverage and multiples:** "25×", never "25x".
