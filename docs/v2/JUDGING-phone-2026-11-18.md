# XORR phone app: screen-by-screen judging, 2026-11-18

iPhone 17 simulator (402×874 pt), dev build `xorr.app`, Metro on 8730, local executor on 8732 (solana-localnet,
Postgres `xorr_v2_local`), developer sign-in with a fresh wallet (no funds, no trades). Every figure on screen is live:
Jupiter xStock prices, the eight perps venues, GeckoTerminal memes, Triad and World from Solana mainnet, the local crew
rows, Haiku for the agent's words.

Captures: `grokbot/runs/xorr-phone-premium/before/` and `after/`, with `before/sheet.jpg` and `after/sheet-<n>.jpg`.

Finish bar (dribbble-frontend pick, seed 554118, logged as `xorr-phone-premium`): Leap (rh.design) perps + AI
assistant, Nixtio crypto portfolio tracker, Tino crypto trading app, Awsmd crypto swap. Layout bar: Robinhood (one hero
figure, one list, one action), Phantom (identity mark at the head of the wallet, considered empty states), Hyperliquid
mobile (dense market rows with the move beside the price, the ticket as a sheet). Nothing copied from any of them; the
palette, fonts, tab bar and X mark are XORR's own and unchanged.

## Before

| Screen | Score | Defects |
| --- | --- | --- |
| Welcome | 8 | Strong hero art. Sign in is a low-contrast outline under a cobalt CTA; the developer button weighs the same as Sign in; "Browse markets first" crowds the footer. |
| Tour 1 (every market) | 7 | Predictions is drawn with the Bitcoin logo, which reads as a coin; four tilted tiles float in a large empty field. |
| Tour 2 (swipe to discover) | 5 | Three blank grey cards with stamps: no market on them, reads as a wireframe. |
| Tour 3 (nothing trades without you) | 7.5 | Clear; the ring and green pill are the strongest frame of the tour. |
| Notify | 7 | Copy is good; four tiny grey line icons in one generic card. |
| Beta code | 6 | Shield in a grey circle over centred text; "Sign out" floats as a bare link. |
| Home | 7 | Clear balance and actions; checklist card good. The "Swipe the market" card's mark is a white blob; three venue position errors stack as three warning rows under Positions. |
| Trade · Stocks | 7.5 | Real logos, tidy rows. +0.0% printed green; no header. |
| Trade · Perps | 6.5 | No 24h move on any row; three yellow "could not be read" rows push the list down. |
| Trade · Predict | 4 | Opens on XORR Markets, which is not running here, so the first view is a setup card; Triad and World (both live) are not offered on the phone at all; the chip row is clipped under an (i). |
| Trade · Memes | 8 | Real token art, change, MC and volume, quick-buy. Dense and good. |
| Stock page (NVDAx) | 6.5 | Centred price and a different anatomy from the perp page; a red dot for "the mint did not answer" alarms; tiles are generic grey boxes. |
| Perp page (SOL) | 7.5 | Good chart and facts list. Long/Short are flat. |
| Order sheet + dial | 7.5 | Dial reads well; "Unavailable" liquidation in large type; venue row fine. Dev session cannot reach the hold. |
| Perps setup | 7.5 | Real ordered steps from the venue. Dense; step bodies low contrast. |
| Discover deck | 7.5 | Card art from the logo colour, live sparkline. Buttons are three plain circles. |
| Find | 7.5 | Grouped results with logos; screen rows use plain grey discs. |
| Predict stats (public page) | 3 | Crashed the whole app when opened from inside it; squared segmented control, underlined links, and a named person in the setup sentence. |
| Crews list | 6.5 | "SM" initials on a flat tile; the card is fine. |
| New crew | 6.5 | "NC" initials for a crew with no name yet. |
| Join by code | 7.5 | Large code field; fine. |
| Crew room | 7 | Call card strong; sender names without faces. |
| Crew info | 6 | Members drawn as "5", "3", "A" in identical purple squares. |
| Top callers | 6 | Same initial tile; one lonely row. |
| Trader profile | 6.5 | "5" in a purple square for the face. |
| Chats | 6 | Crew pitch shows three crews that do not exist ("Alpha", "Degen", "Macro") as A/D/M. |
| Agent chat | 7 | Orb with a hard white rim; quote card has no move and no tap affordance. |
| Discover | 7.5 | Good horizontal cards with logos; "Top gainers" can list a 0.0% mover. |
| Inbox | 5 | Grey circle bell over centred filler sentence. |
| You | 6 | No face for the wallet; Withdraw and Invite share the send arrow; Terms uses the wallet icon; a "Coming soon" XORR Pro card is filler. |
| Settings | 7 | Clean list; "Subscription coming soon" filler at the bottom. |
| Invite | 5 | One card on an empty screen. |
| Feedback | 7 | Plain but correct. |
| System status | 7 | Every service its own heavy card. |
| Portfolio | 6.5 | $0.00 with an allocation bar of nothing and six $0.00 rows. |
| Watchlist | 5 | Grey star over centred filler. |
| Trade history | 5 | Grey activity glyph over centred filler. |
| xorrpad | 6.5 | The device art overlaps "Trade with real keys". |
