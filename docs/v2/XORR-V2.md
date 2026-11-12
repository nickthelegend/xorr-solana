# XORR v2: one Solana app for stocks, perps, prediction markets and memecoins

Direction from Nick (Nov 12 2026), after XORR won and raised funds:
- Build **perps, stocks, prediction markets and memecoins (fast)**, all in XORR.
- **Make the UI simple.** It's "too complicated".
- Monetize properly.
- The VPS and architecture move comes after the product is complete.

Branch: `xorr-v2`, in the worktree `/Volumes/Extreme SSD/Projects/xorr-v2`, cut from `xorr-finance-waitlist`.

## Hard rules (every task)
- **Git:** commit locally, one commit per logical diff, and **never push**. XORR is live and auto-deploys; Nick reviews before anything ships.
- **Solana only.** No other chain anywhere.
- **No mocks of external APIs, no fake data, no fake fills.** Live tests hit real APIs or mainnet reads. Unsigned transactions are built and **simulated**, never sent by tests. Missing keys show `Setup required: <VAR>`.
- **Secrets:** never open, print or commit secrets or `.env` files. `.env.example` only gains new names.
- **Signing:** the user always signs with their own wallet (the existing Privy embedded wallet or an external wallet). The agent path keeps its existing capped-delegation model. Never move user funds without the user's signature or the agent's existing on-chain caps.
- **Removing things:** don't delete features or tests. Simplifying the UI means re-homing screens, not deleting them (see the UI section).
- **Processes:** kill every process you start, by PID. Use ports 8730–8749.

## Venues (decided by Claude, with sources)

| Kind | Primary | Second | Notes |
|---|---|---|---|
| Stocks | xStocks via Jupiter (existing code) | none | Keep everything that already exists. |
| Perps | **Phoenix** (`@ellipsis-labs/rise`, about 109 markets including stocks and gold) | **Jupiter Perps** (SOL, ETH, BTC) | The xorrpad desk already researched both. Read `/Volumes/Extreme SSD/Projects/xorrpad/desk/main/chains/phoenix.mjs`, `jupperps.mjs` and `docs/VENUES.md` and port the logic to TS. Phoenix needs a registered trader account (`gated: true`), so build the onboarding states. |
| Predictions | **Jupiter Prediction API** (aggregates Polymarket, Kalshi and Jupiter Forecast; returns unsigned Solana transactions; 5–250 USDC per order), docs at https://developers.jup.ag/docs/prediction | **pm-AMM by PREDICT** (program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, mainnet USDC; port from `/Volumes/Extreme SSD/Projects/xorrpad/desk/main/chains/pmamm.mjs`) | DFlow (Kalshi tokenized) is optional, behind a flag. Show each venue's own region and compliance notices, and gate by the region rules the provider documents. |
| Memecoins | **Jupiter Swap V2** for anything routable, plus **`@pump-fun/pump-sdk`** for bonding-curve tokens before migration (PumpSwap after) | none | Feeds: GeckoTerminal trending and new pools (free). Birdeye and PumpPortal are optional, behind keys. Safety: on-chain mint and freeze authority, top-10 holder share, LP status, plus the RugCheck API. |

**Fast execution.** Use one shared sender:
- the priority fee from a recent-fees estimate;
- compute-unit limits from simulation;
- send through Helius Sender or a Jito tip when `HELIUS_API_KEY` is set, with plain RPC otherwise;
- confirm by websocket, and measure time-to-landed for every trade.

## Monetization
- **Platform fee** on Jupiter swaps through the integrator / referral fee: `XORR_FEE_BPS` (default 50 = 0.5%) paid to `XORR_REFERRAL_ACCOUNT`. Jupiter keeps 20% of it. **If the referral account isn't set, no fee is charged and the UI says "0% fee"**; never fake it.
- Also use the fee or referral mechanisms the perps and prediction venues document. Skip any that don't exist, and record that in `docs/v2/FEES.md`.
- **Every order sheet and receipt shows the fee line.**
- Put a "XORR Pro" subscription hook in settings, as copy only, with no billing yet.

## The simple UI (category leaders: Phantom for one-app Solana trading, Robinhood for simplicity)

**Four tabs, icons only (Nick's rule):**
1. **Home.** The balance (one number), today's change, a positions strip across all four kinds, the agent status chip (running / paused, with the kill switch), and up to 3 smart suggestions. Nothing else.
2. **Trade.** A hub with a segmented control at the top: **Stocks · Perps · Predict · Memes**, plus search. Each segment is one clean list, and a row opens the **asset page**:
   - a price chart;
   - one key stat line;
   - a big **Buy/Long/Yes** button and a big **Sell/Short/No** button.

   Those open **one shared order sheet**: amount keypad, preset chips, the fee line, venue, slippage under "details", and a hold-to-confirm. Specifics per segment:
   - **Memes:** Trending / New / Watchlist, quick-buy chips (0.1 / 0.5 / 1 SOL, editable), a safety badge on every row, and one-tap sell 25 / 50 / 100%.
   - **Perps:** a leverage slider, a liquidation price line, TP/SL under "details", and open positions above the list.
   - **Predict:** event cards (category chips: Crypto · Sports · Politics · Culture) with a YES or NO price in cents, and positions plus claim.
3. **Agent.** The existing xorr AI agent on one screen: what it's doing now, strategy, limits, and a pause or kill control. Everything advanced sits in an "Advanced" sheet.
4. **You.** Wallet, deposit and withdraw, activity, notifications, settings, legal, the xorrpad device (the Pad screen moves here), and **"All tools"**, an index of every existing advanced screen so nothing is lost.

**Visual language:** keep the app's existing design system (`src/ui`, `src/design`): fonts, colours, components and haptics. **Don't restyle it.** Reduce density instead:
- one primary action per screen;
- at most 3 cards above the fold;
- plain-language labels.

## Done means
- Every venue has live tests: real reads and quotes, and unsigned transactions that simulate successfully on mainnet with `sigVerify:false`, or are honestly BLOCKED.
- The app runs on Expo web and the iOS simulator. Screenshots of every new screen at 375 px go to `docs/v2/screens/`.
- `docs/v2/TESTING.md` holds the real counts. `npm test` stays green.

## Update (Nov 12, Claude): every perps venue, pm-AMM at the core, and the hackathon entry

**Perps: integrate every live Solana venue, not only Phoenix.** In step 2, research each of these and record the result:
- Jupiter Perps
- Phoenix (Rise)
- Pacifica
- Adrena
- Drift's relaunch as Velocity
- Bullet (the network extension Jupiter Perps is migrating to)
- Bulk
- Flash Trade (reported wound down in Aug 2026)
- Percolator

For each one, find its live mainnet status, its public API or SDK, its market list and its fees, all with sources.

- **Integrate every venue that is live on Solana mainnet with a usable API or SDK.**
- Record the others in `docs/v2/VENUES.md` with the reason and a source: not live yet, or no public API.
- The Trade → Perps list shows the best venue per market (by price, fee and depth), with the alternatives one tap away, the same way the xorrpad aggregator works.

**Predictions: the pm-AMM is the core of XORR Predict.** This targets the hackathon's "Best use of the pm-AMM" bounty, where traction is weighted most.
- **"XORR Markets" run on the pm-AMM.** Recurring hourly and daily markets ("SOL above $X at 17:00 UTC?", and the same for BTC, ETH and the top xStocks) are created by an XORR keeper. Each one resolves automatically from the Pyth price at its end time, and the evidence is published.
- **Port the keeper** from `/Volumes/Extreme SSD/Projects/xorrpad/keeper/`. Mainnet needs Nick's yes and a funded creator wallet; until then it runs on devnet and is marked BLOCKED for mainnet.
- **Hedge with one tap.** An open perp shows the pm-AMM market that pays out if the position loses, with a one-tap buy.
- **Jupiter Prediction** stays for sports, politics and culture events.
- **Traction from chain only.** `/predict/stats` reads unique wallets, trades, volume and creator fees on XORR's pm-AMM markets straight from the chain.

## Decision (Nick, Nov 12): XORR is the hackathon entry, and xorrpad is its hardware

- XORR alone is submitted to the Solana Perps & Prediction Markets hackathon: the main track plus the pm-AMM bounty.
- **xorrpad** (the physical trading pad, built in its own repo) is presented as **XORR's hardware**:
  - the existing Pad tab, moved under You → Device;
  - BLE pairing and trade signals, Accept/Refuse;
  - the pad's on-device transaction review and hold-to-confirm.

  In the pitch and demo it is XORR's "desk mode": the same trades, executed with physical keys.
- Don't change xorrpad's own repo from here. Only XORR's side of the integration lives in this branch.
