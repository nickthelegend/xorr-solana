<p align="center">
  <img src="assets/brand/xorr-banner.png" width="820" alt="XORR. — A bot that trades your capital while you get on with your life." />
</p>

# XORR · Solana perps and prediction markets

Manage the risk on a leveraged position and trade YES or NO from one wallet. The v2 Expo and Next apps use the Hono executor for venue reads, order preparation and settlement. This local build is XORR’s entry for the Solana Perps and Prediction Markets hackathon. Submissions close **December 8, 2026 at 21:00 UTC**. [Event](docs/HACKATHON-SOLANA.md) · [Submission draft](docs/SUBMISSION.md) · [Film brief](docs/FILM-BRIEF.md)

## Radar: Solana's long tail, read through CoinGecko (new feature, built from Dec 5, 2026)

> Entry for **Long Tail: a CoinGecko API Hackathon on Solana**, track **Trading & Financial Markets**. Radar is a new,
> separate feature built from December 5; everything else in this README predates it. Data provided by
> [CoinGecko](https://www.coingecko.com/en/api).

**Try it live, no account needed: [xorr-radar.vercel.app](https://xorr-radar.vercel.app)** (API:
[xorr-radar-api.201-18-198-162.sslip.io](https://xorr-radar-api.201-18-198-162.sslip.io/health)) · Film (2:12): [youtu.be/h7ADZ0G7yPI](https://youtu.be/h7ADZ0G7yPI) · [Submission](docs/LONGTAIL-SUBMISSION.md)

Radar finds the Solana long-tail tokens that are moving right now and tells you whether a trade is worth taking.
XORR's agent reads CoinGecko's trending searches, the Solana Meme and Solana Ecosystem categories and the tokens'
Solana pools, then scores each token from 0 to 100 and gives a verdict: **take**, **watch**, **pass** or **avoid**. Each
verdict comes with its reasons and risk flags in plain words, for example "No. 2 on CoinGecko trending", "1.6 buyers
per seller this hour" or "Thin: $62k of pool liquidity". When a token clears the bar, the agent pitches a sized trade,
backed by a live Jupiter quote on Solana mainnet. **Dry-run on mainnet** builds that exact Jupiter swap transaction
and has Solana mainnet simulate it, so you see whether the trade would execute at this slot before you sign anything.
**Take it** opens XORR's own ticket for that mint, and you sign with
your own wallet. **Ask Radar** is the same agent in a chat box: Claude Haiku calls the Radar tools, and each call is
shown above the answer.

Three more tabs and tools, added Dec 7:
- **Track record.** Is Radar any good? Every scan is written down when it is made: the rank, score, verdict and top
  pool of each row. Later it is graded on **CoinGecko's onchain hourly OHLCV** for that pool. The entry is the close of
  the last candle finished before the scan, and the exit is the close of the last candle finished 1h, 4h or 24h
  later. No price from after the scan feeds the score, so the record is out of sample. The tab shows the median move
  and the share that rose for four groups: Radar's #1, its Take and Watch rows, Pass, and Avoid. It compares them with
  every row scanned, and gives the data window and the rows still waiting. The first three scans are the ones
  committed as `docs/proof/radar-scan.json`. The hosted server adds one every two hours. Rows whose pool has no candle
  within 6 hours are left ungraded, never filled in. Scans made before a scoring change keep the score they had.
- **Watchlist and alerts.** Star a token and Radar checks it against CoinGecko every five minutes while the page is
  open. Three rules can fire:
  - **volume spike:** the top pool's last hour is at least 3× its 24h hourly pace, and at least $5k;
  - **liquidity drop:** liquidity is down 20% or more since the token was saved;
  - **new high:** the price is within 1% of CoinGecko's all-time high, or the high was set in the last day.

  A fired rule raises a browser notification and joins the alert feed. Telegram alerts run the same check on the
  server for a linked chat. They need a bot of Radar's own (`TELEGRAM_BOT_TOKEN`); the hosted demo has none, so it
  shows the server's "Setup required".
- **Shareable card.** The share button on a token copies `/radar/card/<mint>`. That page's `og:image` is a 1200×630
  card drawn on the server: score, verdict, the agent's pitch, CoinGecko's 7-day price, liquidity, flow, and "Data
  provided by CoinGecko" with the time of the read. `/radar?t=<mint>` opens Radar on that token.

| Desktop | Ask Radar | Phone (375 px), after a dry-run |
| --- | --- | --- |
| ![Radar on desktop](docs/screens/radar/radar-desktop.png) | ![Ask Radar](docs/screens/radar/radar-ask.png) | ![Radar on a phone](docs/screens/radar/radar-phone.png) |

These screenshots come from the local run below, signed out: Radar is the one XORR page open without an account.

### How the CoinGecko API is used

CoinGecko data is the core of Radar. Every figure on the page is CoinGecko's, except the Jupiter quote and a mint's
decimals. Each data block on the page carries a "Data provided by CoinGecko" credit.

| CoinGecko endpoint | What Radar does with it |
| --- | --- |
| `/coins/list?include_platform=true` | Maps every CoinGecko coin to its Solana mint. CoinGecko lists a coin's home platform first, so `bonk` is native to Solana and `render-token` is a bridged copy; only native tokens are kept. |
| `/search/trending` | Attention: a token's rank in CoinGecko's trending searches is worth up to 20 points. |
| `/coins/markets?category=solana-meme-coins` and `…=solana-ecosystem` | The candidate pool, busiest first. The 1h, 24h and 7d change, volume, market cap and FDV feed momentum, turnover, trend and the unlock-overhang flag. |
| `/coins/markets?order=market_cap_desc` | Keeps "long tail" literal: CoinGecko's top 50, and Solana copies of top-100 coins (ETH, ZEC, HYPE…), are left out. It also gives SOL's price, which sizes the trade in SOL for XORR's ticket. |
| `/coins/{id}?tickers=true&market_data=true` | One read for the token page: categories, description, and the exchanges it trades on with CoinGecko trust scores. |
| `/coins/{id}/market_chart?days=7` | The 7-day hourly price chart. |
| `/onchain/networks/solana/tokens/multi/{mints}?include=top_pools` | Real depth and flow: pool liquidity, distinct buyers and sellers in the last hour, and pool age. These drive the depth score and the thin, sellers-lead and brand-new-pool flags. The watchlist reads the top pool's 1h and 24h volume (volume spike) and the liquidity (liquidity drop) from the same document. |
| `/onchain/networks/solana/pools/{pool}/ohlcv/hour?token={mint}` | The track record: up to 1,000 hourly candles per pool, priced in the token, to grade each past scan 1h, 4h and 24h later. |
| `/coins/markets?ids=…` | The watchlist's prices and changes, and CoinGecko's all-time high and its date (new-high alert). |

**Keys.** With `COINGECKO_API_KEY`, every read, `/onchain` included, goes to CoinGecko's official API:
- a Demo key on `api.coingecko.com` with `x-cg-demo-api-key`, as the hosted demo and the proofs use;
- or `COINGECKO_PLAN=pro` for an Analyst key on `pro-api.coingecko.com`.

Put the key in `.env` (gitignored; `.env.example` names it). Without a key, Radar still runs on CoinGecko's keyless
tier. `/onchain` refuses keyless callers (HTTP 401), so in that mode the onchain read goes to GeckoTerminal's public API,
CoinGecko's own DEX product, which serves the same documents. Each answer names the source that served it
(`source.plan`).

**Rate limits.** The Demo and keyless tiers allow 30 calls a minute, so calls to `api.coingecko.com` are spaced 2.1 s
apart (`HTTP_HOST_SPACING_MS`). Reads are cached, and retried on HTTP 429 with
`Retry-After`. Opening a token makes one attempt at the coin read and the chart, then falls back to the last good answer
or the scan's row. Anything still missing is named on screen ("CoinGecko's keyless tier is rate limiting…"), and the
page asks again. Nothing is filled in.

### How Solana is used

- **Tokens are Solana mints.** Every row is a Solana-native SPL token, with its mint from CoinGecko's platform data.
  The detail lists the token's Solana pools (Raydium, Meteora, Orca and others) with liquidity and 24h buys and sells.
- **A live Jupiter quote on Solana mainnet.** It shows what the pitched USDC buys right now, with price impact, route
  and the slot it was priced at (`lite-api.jup.ag/swap/v1/quote`). It is a read; nothing is signed.
- **A mainnet simulation of the pitched trade.** *Dry-run on mainnet* asks Jupiter (`/swap/v1/swap`) for the real swap
  transaction and runs `simulateTransaction` on Solana mainnet with the signature check off and the current blockhash.
  Nothing is signed or sent. The answer gives success or the program error, the slot, the compute units, the programs
  invoked (Jupiter v6 and the AMMs on the route) and the SHA-256 of the transaction bytes. A simulation needs a wallet
  that holds the USDC, so it runs as a public one read from the chain: the signer of a recent Jupiter swap that still
  holds USDC and SOL, rechecked with `getTokenAccountsByOwner`. The UI names that wallet. `RADAR_SIM_WALLET` pins one.
  The standalone server finds those wallets at start and again every 20 minutes, so a visitor's first dry-run does not
  wait on the search (`RADAR_WARM_PAYERS=0` turns that off).
- **Solana RPC.** `getTokenSupply` reads each mint's decimals, so the quote shows whole tokens; the dry-run also uses
  `getSignaturesForAddress`, `getTransaction`, `getMultipleAccounts` and `getTokenAccountsByOwner` (keyless public RPC;
  `MAINNET_RPC` points it at another).
- **The trade.** *Take it* opens XORR's existing meme ticket for that mint with the pitch filled in as SOL. That is the
  same Jupiter and pump.fun buy path as Trenches: built by the executor, signed by the user's own Solana wallet (a Privy
  embedded wallet) and sent to Solana. Radar never places an order by itself.

### Run it yourself (about two minutes, no keys needed)

```bash
# from the root of this repository
cd server && npm install && npx tsx src/radar/serve.ts         # Radar on http://localhost:8798
curl -s 'http://localhost:8798/market/radar?size=25&limit=5'    # the ranked scan, as JSON
```

In a second terminal:

```bash
cd web && npm install
NEXT_PUBLIC_API_URL=http://localhost:8798 npm run dev   # open http://localhost:8736/radar
```

Radar opens signed out; no XORR account is needed. For Ask Radar, start the server with `ANTHROPIC_API_KEY`; without it,
Ask Radar answers "Setup required". With the full XORR executor (`server/`, `npm run dev`), the same routes are mounted
at `/market/radar*`, and *Take it* opens a ticket that can trade.

**Routes** (public, no user data):
- `GET /market/radar?size=25&limit=20`
- `GET /market/radar/:mintOrCoinId?size=25`
- `POST /market/radar/:mintOrCoinId/simulate {size}` (20 per 10 minutes per visitor)
- `POST /market/radar/ask {question}` (8 per 10 minutes per visitor)
- `GET /market/radar/track-record`
- `POST /market/radar/watch {items: [{mint, liquidityAtSave?}]}` (up to 20 tokens)
- `GET /market/radar/alerts/telegram` and `POST /market/radar/alerts/telegram {code, items}` (Setup required without a bot)

**MCP tools** at `POST /mcp`: `radar`, `radar_token`, `radar_dry_run` and `radar_track_record`, for other agents. Ask
Radar has the same tools plus `jupiter_quote`. It calls `jupiter_dry_run` when asked whether a trade would go through,
and `radar_track_record` when asked how Radar has done.

### Hosted demo

- **Web:** [xorr-radar.vercel.app](https://xorr-radar.vercel.app) is this `web/` app built with
  `NEXT_PUBLIC_API_URL` pointing at the API below. It is a Vercel project of its own, separate from xorr.finance. `/`
  opens Radar; the rest of XORR asks for an account.
- **API:** `https://xorr-radar-api.201-18-198-162.sslip.io` is `server/src/radar/serve.ts` in the image from
  `deploy/radar/Dockerfile`, run by `deploy/radar/docker-compose.yml` behind Traefik on a small VPS. Try
  [`/market/radar?size=25&limit=5`](https://xorr-radar-api.201-18-198-162.sslip.io/market/radar?size=25&limit=5).
- **Limits:** 8 Ask Radar questions and 20 dry-runs per 10 minutes per visitor, plus 300 questions and 1,000 dry-runs
  per UTC day for the whole demo. It reads CoinGecko with a Demo key that lives in the server's `.env`, never in the
  web app (`/health` shows `"plan":"demo"`).

### Proof and tests

- `docs/proof/radar-*.json` were written by the live test on Dec 7, 2026. It ran against CoinGecko's official REST and
  onchain API (Demo key), Jupiter, Solana mainnet and Claude. The proofs hold:
  - a 20-row scan (`radar-scan.json`);
  - one token with a 169-point chart, 8 venues and a Jupiter quote (`radar-token.json`);
  - a $25 USDC → MET buy that simulated successfully on mainnet at slot 478,609,887 (36,900 compute units, route
    Meteora DAMM v2) (`radar-simulation.json`);
  - a watchlist check of three tokens, with the liquidity rule firing against a doubled baseline (`radar-watch.json`);
  - the track record of the first three scans: 40 rows graded 1h later on CoinGecko onchain OHLCV, from Dec 7 10:23
    to 11:53 UTC (`radar-track-record.json`). The hosted page grows as the server adds a scan every two hours;
  - an Ask Radar answer with its tool call (`radar-ask.json`).
- Tests: `cd server && LIVE=1 npx vitest run src/radar`.
  - 13 unit tests on fixed inputs: 6 for scoring (`score.test.ts`); 7 for the alert rules and the no-look-ahead candle
    pick (`signals.test.ts`).
  - 8 live tests (`radar.live.test.ts`, no mocks): scan, token detail and quote, the mainnet dry-run, the watchlist
    check, the track record, Telegram's "Setup required" without a bot, unknown-token refusal, Ask Radar. All 21 pass
    (Dec 7, 2026).
  - The MCP route tests (`src/mcp/routes.test.ts`) pass with the four Radar tools listed.

### What is new for this hackathon

- **Server:** `server/src/radar/*` (CoinGecko client, scoring, scan and detail, Ask Radar, routes, Radar-only server),
  plus the Radar mounts in `server/src/app.ts`, `server/src/auth/middleware.ts` and `server/src/mcp/routes.ts`.
- **Web:** `web/src/app/(app)/radar/*` (the page, the Watchlist and Track record tabs, the share card),
  `web/src/lib/radar.ts`, `web/src/lib/radarWatch.ts`, and in `web/src/components/Shell.tsx` one nav link plus the
  signed-out frame for `/radar`.
- **Deploy:** `deploy/radar/` (Dockerfile and compose for the hosted API, with a data volume for the track record).
- **Commits:** from `93038bd` (Dec 5) on.

**Limits.**
- No buy was placed while building Radar: the proof is quotes, reads and mainnet simulations, with no funds spent.
- Ask Radar needs `ANTHROPIC_API_KEY`.
- The Demo key allows 30 calls a minute. Reads are cached and spaced to stay under it, and the Analyst key (500 a
  minute) raises it.

## Trading proof

Both perps venues passed five independent unsigned mainnet simulations against public accounts. Phoenix open, close and TP/SL invoked Flight with an explicitly zero builder fee. The unsigned replay used a public registered builder. XORR attribution needs its own registered public authority in `XORR_PHOENIX_BUILDER`. The IDs below are SHA-256 hashes of unsigned transaction bytes. The replay records the RPC slot, compute units and invoked programs. The keeper used a local validator with the devnet pm-AMM program and test mUSDC. The screenshots use local developer sessions. No mainnet order was sent. [Perps results](docs/proof/perps-solana.json) · [Prediction results and balances](docs/proof/predict-solana.json)

| Flow | Venue | Where proven | Signature or sim ID |
| --- | --- | --- | --- |
| Position book | Phoenix | Live mainnet read · 06:44:19 UTC | Read only |
| Position book | Phoenix | Live mainnet read · 06:44:20 UTC | Read only |
| Open | Phoenix | Mainnet simulation · slot 476874844 | `3dc0e157818c99684a15ecbb9811c7141dc6917865418f2c38dba4c3ac61ebd0` |
| Close | Phoenix | Mainnet simulation · slot 476874853 | `4badc6f54f53136caab7eff64947f90144a83fd08122ec2af47f59b51b02c4f5` |
| Take-profit and stop-loss | Phoenix | Mainnet simulation · slot 476874864 | `34b98a27aff7053248818d1cd207965ff8a8ea7082f4c64853f30e0a91fbeb92` |
| Add collateral | Phoenix | Mainnet simulation · slot 476874873 | `400c2c020a80b06621a89569683e17e0281b45f78c11797aecaf7012ab17d244` |
| Withdraw collateral | Phoenix | Mainnet simulation · slot 476874633 | `697a764701aa80e8a6fb4c9476177f333154dfe8f2fbeea43f17a419a8068270` |
| Position book | Jupiter Perps | Live mainnet read · 06:44:31 UTC | Read only |
| Open | Jupiter Perps | Mainnet simulation · slot 476866190 | `260bda239ed83063d0aadefa0cd1a0660a02df287d4625972eb0a6c187cc2e5c` |
| Close | Jupiter Perps | Mainnet simulation · slot 476874639 | `5a6f8a94d4eb541e85771fde04663f4b5345832fda2bd0e21c4afbf6549a0bd6` |
| Take-profit and stop-loss | Jupiter Perps | Mainnet simulation · slot 476874891 | `7c222de6bf9ce680e4d2ca7701c71f9aed3448e9f7b52af662b6c55f2a114516` |
| Add collateral | Jupiter Perps | Mainnet simulation · slot 476874896 | `978c51bf7c453270855796a5f0b9bfc9d8600e54afa03b14ed355a9e81d4ef88` |
| Withdraw collateral | Jupiter Perps | Mainnet simulation · slot 476874900 | `f0d96083a3e98f7a68f2d59cf6d52281884363080176df91a65e4aac356ac8d8` |
| Keeper creates trade-path market | XORR Markets | Dec 3 · local pm-AMM fork · keeper | `6AxzMAqhcsBfGaF1U8pk3u5NogVD945S1PrzrL9duEz54Bnufb6R6YC7DT4Gr7nhxNAVzQF3oEZp6drwGMuK7gH` |
| Buy YES | XORR Markets | Dec 3 · local pm-AMM fork · product builder | `45Yxx2AZG1SdQ6WKfZfATdzGsd95956r45ua95DpoAdsSkmEJNMNBqWe6mLupRKMzrrYgXEsPrhAtM2M1wwB1eXg` |
| Buy NO | XORR Markets | Dec 3 · local pm-AMM fork · product builder | `5C5W2PsZq36a6xa1rkVpH81atKRRgY2NyoHE9akGjM6PWZFAVMQ6FVLiHsqjK8C1fKNegtVsNrV1AzDi2MLQJdiq` |
| LP deposit | XORR Markets | Dec 3 · local pm-AMM fork · product builder | `48T9vDvL56phBQHfw1StJTzEQn1d5vcdHkgZYBsGGGMTGhePcFwEhGasXHjQCMCvwdGTdJUWa5ov2RBsAi4mXMd7` |
| LP withdrawal | XORR Markets | Dec 3 · local pm-AMM fork · product builder | `3HDMaSXrmTcwQuVX5GAnftSArMLcMGxGTnU4p3kHbvAVmHW835DZRMUhbMqXpeHxeB4nQqfq2c5BDAd5S1p5dL3a` |
| Redeem paired outcomes | XORR Markets | Dec 3 · local pm-AMM fork · product builder | `5FWCykCbNhbrgM5zyYX1fgdX2NUMP7oVvJdesGXeexUwk9HVexE8emuKVB2udXBgkYcLALByZCEvAUWyH6RBXX6e` |
| Track YES and NO | XORR Markets | Local venue book · 18.503828 YES · 4.376637 NO | Read only |
| Activity | XORR Markets | Local trade-path market · 1 test wallet · 2 swaps · 12 mUSDC volume · 0.12 mUSDC creator fees | Confirmed chain history |
| Resolve and claim | XORR Markets | BLOCKED · PYTH_API_KEY | — |
| Browse, buy YES/NO, track and claim | Jupiter Prediction | Local eligibility gate returned HTTP 451 | — |

The public keeper aggregate counts verified oracle templates. This fork created a trade-path market without an oracle, so the aggregate stayed at zero. The activity row above counts that market alone.

Oracle settlement and claims are **BLOCKED** on `PYTH_API_KEY`. Jupiter Prediction needs `PREDICT_REGION_SECRET`, a geolocating edge, an eligible caller, the venue credential `JUPITER_API_KEY` where required, and a funded `PREDICT_TEST_OWNER` with the inventory being tested. Launching all keeper templates requires `XORR_KEEPER_PUBLIC_KEY`, 0.5 devnet SOL and 600 devnet mUSDC. Live owner-signed receipts require an owner-controlled wallet with SOL and venue collateral. A judge-accessible v2 URL, a public v2 repository for Spark and the film and contact details are outstanding. [Nick’s checklist](docs/NICK.md) · [Verification](docs/v2/TESTING.md) · [Screen audit](docs/v2/SCREENS-JUDGE.md)

The hosted Stocklana app described below is v1. Its production trades belong to the earlier release.

## Hosted on Solana mainnet

Since 2026-09-25 the hosted app runs on **Solana mainnet** with real money — no fork, no test tokens.

| | |
|---|---|
| App | https://app.xorr.finance (web) · iOS/Android v1.0.0 builds |
| Website | https://xorr.finance |
| Executor | https://executor-production-a672.up.railway.app/health — `chain: solana-mainnet`, Helius RPC, Pyth and Tessera feeds |
| Chain access from the app | the executor's `/rpc` relay (allowlisted methods; the RPC key stays on the server), falling back to a public node |

The bot's own accounts — each is public, and each can be checked on Solscan:

| Role | Address | What it can do |
|---|---|---|
| Delegate (the permission's key) | [`ACikuhfPnynwUs9yYzGmNybAdRK2AtfMLLovWzdkcSEL`](https://solscan.io/account/ACikuhfPnynwUs9yYzGmNybAdRK2AtfMLLovWzdkcSEL) | move only what an owner approved to it, capped by the token program; revoked by the owner in one tap |
| Payer | [`6usPSsycKfrcmEc8zxmRmjVvUCGu2Ygf89RHk7peauhc`](https://solscan.io/account/6usPSsycKfrcmEc8zxmRmjVvUCGu2Ygf89RHk7peauhc) | pays network fees and the rent of a user's new token accounts |
| Venue vault | [`CZ1JQUm7CbTrvUimxzpZZAPRbe65d5SV2R91yjAa82i9`](https://solscan.io/account/CZ1JQUm7CbTrvUimxzpZZAPRbe65d5SV2R91yjAa82i9) | holds USDC only for the instant of a routed buy; pays its own swap fees |

Mainnet transactions from the demo are listed in [docs/MAINNET-LOG.md](docs/MAINNET-LOG.md), each with its Solscan link.

## What it does

1. **Sign in** with email or Google. Privy creates a Solana wallet that is yours; xorr never sees its key.
2. **Fund it** with USDC and a little SOL for fees — send them to the address the app shows, or scan its Solana Pay code.
3. **Grant a permission** — one transaction you sign: an SPL `ApproveChecked` on your USDC for your daily cap × the days
   it runs, plus a sell approval on each xStock, so a stop-loss can fire while you are away. xorr holds the daily cap and
   the end date and enforces them on every trade; the chain enforces the total.
4. **Hire an agent.** It watches [Backed's xStocks](https://xstocks.com) (NVDAx, TSLAx, AAPLx, MSFTx, SPYx and the rest of the catalogue),
   buys through **Jupiter** when a setup appears, says why in Activity, and arms a stop-loss and take-profit that sell
   unattended. It is paced: one entry per stock per day, a quarter of the grant per stock, and the risk profile's wait
   between entries (90 minutes on Balanced). **Ask it to look now** and it runs the same cycle on the spot, behind every
   gate — it either trades and shows the receipt, or says in words why it took nothing.
5. **Give each agent its own wallet, and its own rules.** An agent's wallet is a USDC token account *you* own, at an
   address derived from your key and the agent's id (`createWithSeed`). You fund it in one signature — create, transfer,
   approve the bot on it — and from then on that agent trades from it alone: the chain stops it at what the account
   holds, its sales and stop-losses pay back into it, and you can take the money back at any time. Its rules are
   yours to set and the executor enforces them on every entry: the most per trade and per day, the only stocks it may
   buy, whether it may enter while Nasdaq is shut, and the most its stop may sit under the fill.
6. **Trade yourself.** The Trade tab buys and sells any xStock with a live Jupiter quote breakdown (price impact,
   slippage, route, minimum received) and the token's backing, issuer controls and eligibility for your wallet — and
   **Tessera's pre-IPO tokens** (OpenAI, SpaceX, Kalshi), routed through Meteora, with the pool price, the issuer's mark
   and the gap between them shown before you buy.
7. **See it straight.** Holdings and P&L use each token's Token-2022 *Scaled UI* multiplier, so dividends and splits move
   the numbers the way the issuer meant. Every action, and every refusal, is on an audit trail with explorer links.
8. **Stop everything in one tap.** Safety signs an SPL `Revoke` on every account that names the bot — the agents' wallets
   included, so nothing can trade from that block on, stop-losses included — and it works with our server down. Resume
   re-signs the same grant and re-approves every agent wallet.
9. **Withdraw** to an address on your allowlist, which unlocks 24 hours after you add it.

## Why it is built this way

- **The permission is the product.** Handing a bot your money is a trust problem. Here the bot never has custody: it
  holds a delegate key that can move only what you approved, and one spend path (`server/src/executor/place.ts`) checks
  the chain, the grant record, the daily cap, the issuer's transfer gates and a live quote before anything moves — and
  refunds you if a swap does not fill.
- **Token-2022, used as intended.** Scaled UI multipliers in every balance and P&L; the issuer's pause, freeze, permanent
  delegate and transfer hook read from the chain and shown on each stock; buys refused for a wallet the issuer's gates
  would refuse.
- **Nothing is invented.** Every price is a live quote or says it has none; every fill — buy, agent exit, or a sale
  you sign yourself — is a Jupiter route executed on chain, and a route that cannot execute fills nothing and returns
  your money; a signature is only ever one the chain confirmed.
- **The guard is measured against someone else's number.** An xStock trades 24/7; the share behind it does not. While
  Nasdaq is shut, nothing arbitrages the pool back, so before any entry xorr compares the pool price to **Pyth's
  `Equity.US.<TICKER>/USD` feed, read straight off its Solana price account** — and holds if they have come apart by
  more than 1.2% in extended hours or 1.5% overnight. Checking a Jupiter pool price against a mark from the same
  response would be one source grading its own homework.

## How it works

| Part | What it is |
|---|---|
| App | Expo (web + iOS/Android), Privy Solana embedded wallet — signs grant, revoke, sells and withdrawals |
| Executor | Hono + Postgres (`server/`): the grant record, `guardAndSpend`, the scheduler (agents, exits, recurring buys), Jupiter |
| Chain | **Solana mainnet**: USDC, xStocks (Token-2022), Tessera T-Tokens, Jupiter v6. (The reproducible proofs below run on a local `solana-test-validator --clone` of mainnet, so anyone can check them without money.) |
| Oracle | **Pyth** `Equity.US.*` price accounts on Solana mainnet (`server/src/market/pyth.ts`) — the independent Nasdaq print the off-hours guard measures against |
| Hosting | Railway (executor + Postgres), Helius RPC, Vercel (web and xorr.finance) |

### The off-hours guard, and why Pyth

The hard part of trading a tokenized equity is the fourteen hours a day the equity is not trading. The token keeps
moving; the thing it represents does not. To know whether a pool price is still the share's price you need a second
opinion from somebody who is not the pool.

Pyth is that, and it is already on chain — so the reference for a trade that settles on Solana is itself a Solana
account, one `getMultipleAccounts` away, with no key and no vendor relationship. Three details worth reading the code
for:

- **Both shards, freshest wins.** The push oracle writes each feed to sharded accounts maintained by whoever pays for
  the updates. Shard 0's equity feeds are abandoned — NVDA there was last written 2026-08-26. Shard 1 is live. Hardcoding
  a shard number would be betting on one afternoon's evidence.
- **Staleness is keyed to the session, not to a clock.** A feed silent for sixteen hours is not broken, it is Tuesday
  night — and that is exactly when the guard matters. Off-hours the last close stands (up to four days, past which it is
  an abandoned shard rather than a weekend); during a regular session the print must be minutes old or the publishers
  are down.
- **The confidence interval is load-bearing.** A feed reporting "around $220, give or take 3%" cannot measure a 1.2%
  decoupling, so anything wider than 100 bps is refused outright rather than rounded into a verdict.

When Pyth has no usable mark — COIN, today — xorr falls back to the issuer's own mark and **says so in the verdict**,
because "drifted 1.4% from Pyth's NVDA feed" and "drifted 1.4% from the issuer's own mark" are different claims.

## Verify it yourself, on your own machine

The Stocklana claim is that an agent buys an xStock (a Token-2022 tokenized equity) **through a
real Jupiter route, on-chain**, inside a capped permission the owner can revoke. This section lets
you check that on your own machine in about ten minutes. You need no accounts and no API keys.
Each command below was run from a fresh `git clone` into an empty directory before it was written
here.

### 1. Prerequisites

| | version verified | why |
|---|---|---|
| Node.js | 26.5 (needs ≥ 20.11 for `import.meta.dirname`) | runs the tools through `tsx` |
| Solana CLI with `solana-test-validator` | 3.1.11 (Agave) | the fork, and `solana confirm` |
| PostgreSQL | 16 | only for step 4 (the executor's database) |
| Internet access | — | the fork clones accounts from mainnet, and prices come from Jupiter's live quote API |

Install the Solana CLI with `sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"`, then put
its `bin` directory on your `PATH`.

**Env var names.** The proofs below need **none** of these set; the defaults are shown in brackets.
You never have to paste in a secret.

- `FORK_RPC`: where the fork listens [`http://127.0.0.1:8899`]. Set it if 8899 is already taken; everything below follows it.
- `MAINNET_RPC`: upstream the fork clones from [`https://api.mainnet-beta.solana.com`]. Set it to your own RPC if the public one rate-limits you.
- `DATABASE_URL`: Postgres for step 4 [`postgres://$USER@localhost:5432/xorr_v2_local` on a local Solana fork or localnet].
- `PROVE_USD`: dollar size of the proof buy [`100`].
- `XORR_KEY_DIR`, `XORR_KEY_PAYER`, `XORR_KEY_DELEGATE`, `XORR_KEY_DEV_OWNER`, `XORR_KEY_VENUE_VAULT`: optional. If none is set, the fork uses deterministic development keypairs, so your addresses will match the ones below.

### 2. Clone and install

```bash
git clone https://github.com/nickthelegend/xorr-solana.git && cd xorr-solana
npm install && (cd server && npm install)
export FORK_RPC=http://127.0.0.1:8899   # or any free port, e.g. :18899
```

### 3. Start the mainnet fork

```bash
npx tsx infra/solana-fork/fork-bootstrap.ts
```

This starts `solana-test-validator` on the port in `FORK_RPC`. The faucet and gossip ports shift
with it, so a second fork on the same machine does not collide. The validator clones these from
mainnet:

- the real **USDC** mint (`EPjFWdd…`) and **NVDAx** mint (`Xsc9qvG…`, Token-2022)
- the **Jupiter v6** program (`JUP6Lkb…`) and **Orca Whirlpool** program (`whirLb…`)
- today's Jupiter routes, both directions, for NVDAx, TSLAx, AAPLx, MSFTx and SPYx — resolved live from Jupiter's
  `swap-instructions` at boot (`server/src/solana/routeAccounts.ts`): every pool, vault, tick array, oracle, lookup
  table and AMM program the routes touch

The bootstrap then airdrops SOL and funds the dev owner with 25,000 USDC and 10 NVDAx. It writes
`.env.fork` and exits, and the validator keeps running in the background. A passing run ends with:

```
Wrote <repo>/.env.fork successfully.
Fork bootstrap complete! Run tests with:
  FORK_RPC=http://127.0.0.1:8899 CHAIN=1 npx vitest run src/solana/fork.chain.test.ts
```

To stop the fork later, run `pkill -f "solana-test-validator.*--rpc-port ${FORK_RPC##*:}"`.

### 4. The database (optional for the proofs)

The two proof tools do not touch Postgres. The executor and the agent do, so you can bring the real
schema up with:

```bash
export XORR_CHAIN=solana-fork
createdb xorr_v2_local  # once
(cd server && npm run migrate)
```

On a fresh database it prints `applied <file>` for each migration in `server/src/db/migrations/`.
The executor and migrator use the same database. An explicit `DATABASE_URL_UNPOOLED` or
`DATABASE_URL` takes precedence. To verify database selection, concurrent startup on an empty database and a repeat migration, run
`cd server && npm run test:migrations` with a Postgres role that can create databases.

### 5. Proof: a Jupiter-routed xStock buy

```bash
npx tsx tools/prove-solana-xstock-buy.ts
```

The tool makes a capped SPL approval, with the owner signing. It then sends a $100 USDC → NVDAx buy
through the executor's single spend path, `guardAndSpend`, with the delegate signing. Finally it
reads the transaction's own logs back from the ledger. A passing run prints the following. The
signatures, slots and prices are from our run and will differ in yours.

```
=== 1. Real mainnet state cloned onto the fork ===
  NVDAx mint                 Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh owner=TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb
  Jupiter v6 (cloned)        JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 owner=BPFLoaderUpgradeab1e11111111111111111111111 (executable)
  NVDAx multiplier           1.001701196801074
=== 2. Capped SPL approval (owner signs) ===
  delegated cap              500 USDC
=== 4. guardAndSpend: BUY $100 NVDAx (delegate signs) ===
  BUY SIGNATURE              3aheLFM37WDnqkFtJo1HCvBuGmEN21PBGEXV2QgQdWbywb8B6nmpxwCwgs82gRczXKStF8XoGdtUW1fxvS3q64Se
  BUY SLOT                   34
  PRICE SOURCE               live Jupiter v6 quote API (off-chain HTTP; no program invoked)
  FILL PATH                  jupiter-route — Jupiter v6 invoked on-chain, CPI into the AMM
  jupiter invoked            true
  route + AMM swap           true / true
=== 6. After ===
  USDC                       24900 (-100.000000)
  delegated cap left         400 USDC
=== 7. Reported fill vs on-chain delta ===
  drift                      1.6653345369377348e-16

All proofs held. Verify independently with:
  solana confirm -v <signature> --url http://127.0.0.1:8899
```

Check two things. **`PRICE SOURCE`** is only ever a number fetched over HTTP. **`FILL PATH`** is
what happened on-chain, and it has two possible values:

- `jupiter-route`: the Jupiter program ran and swapped against the pool's reserves.
- `venue-vault`: a label kept for fills recorded before 2026-09-24, when a failed route was settled by a maker account.
  The executor no longer does that: a route that cannot execute fills nothing and the USDC goes back.

The tool **exits non-zero** on anything other than `jupiter-route`. It also fails if the reported fill and the on-chain
balance change disagree after applying the Token-2022 Scaled-UI multiplier (step 7).

### 6. Check the signature yourself, without our code

```bash
solana confirm -v <BUY SIGNATURE> --url $FORK_RPC
```

```
  Status: Ok
  Log Messages:
    Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 invoke [1]
    Program log: Instruction: Route
    Program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc invoke [2]
    Program log: Instruction: SwapV2
    Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [3]     ← USDC in  (SPL Token)
    Program log: Instruction: TransferChecked
    Program TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb invoke [3]     ← NVDAx out (Token-2022)
    Program log: Instruction: TransferChecked
    Program whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc success
    ...
    Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 success
```

**`JUP6Lkb… invoke [1]` followed by `Instruction: Route`** means the transaction's top-level
instruction is Jupiter v6's `Route`. It is the real mainnet program bytecode, cloned onto the fork.
**`whirLb… invoke [2]` followed by `Instruction: SwapV2`** means Jupiter then made a cross-program
call into Orca Whirlpool, and Whirlpool swapped against the cloned USDC/NVDAx pool. The `[3]` lines
are the pool moving USDC in and NVDAx out. If a fill had gone through the venue vault instead, you
would see no `JUP6Lkb…` line at all, only a token `TransferChecked`.

### 7. More on-chain proofs: the cap, the kill switch, and a sell

```bash
(cd server && CHAIN=1 npx vitest run src/solana/fork.chain.test.ts)   # 4 passed
```

- Proof 2: the SPL cap rejects an over-cap transfer **on chain**.
- Proof 3: revoking the permission (the kill switch) stops new orders while resting exits stay live.
- Proof 4: a buy, then a sell back.

### 8. Proof: deposit handoff, and a withdrawal that settles

```bash
npx tsx tools/prove-solana-deposit-withdraw.ts
```

The tool runs four parts:

- **Part 1: the MoonPay sandbox handoff.** This is a signed checkout URL, not arrival of funds; see the limitations.
- **Part 2: the ATA addresses.** It derives the associated token accounts for the user and the destination.
- **Part 3: the address rules.** It applies the withdrawal allowlist's address rules.
- **Part 4: a real withdrawal on the fork.** A fresh user wallet is funded with SOL for its own fee
  and with 200 USDC. The destination's token account is created. Then the **user** signs a 50 USDC
  SPL transfer against a real blockhash, and the tool broadcasts and confirms it. It reads both
  balances back from the chain. Your addresses and signature will differ from these, which are from
  our run; the balances will match:

```
--- 4. USER-SIGNED SPL TOKEN TRANSFER & AUDIT RECORDING ---
  ✔ User funded with SOL on the fork to pay its own fee
  ✔ Funded account is the ATA the app derives, not a second account
  ✔ Destination ATA exists and matches the derived address
  Before — user: 200 USDC, dest: 0 USDC
  ✔ Created SPL Token transfer instruction
  ✔ Signer matches user wallet (non-custodial: user signs, not executor)
  ✔ Transaction is in the ledger, read back by signature
  ✔ Ledger records no error for the withdrawal
  ✔ Destination balance rose by exactly 50 USDC
  ✔ Source balance fell by exactly 50 USDC
  ✔ What left the source is what arrived at the destination
  WITHDRAW SIGNATURE: 5zTaos5EAAkQPfzbvzZ3uAHL4c8AmcDfofzRSoD7nhPbj1qC5cvaR2YL14469GcTWRGNbifVFAtiLvUziPM6Ce2N
  SLOT:               31
  Amount:             50 USDC (50000000 raw units)
  From:               CvQHdBAL4rb7xXA8PE4K7xhk4bzbAydGsF7TF7FhNGZT
  To:                 FF9XTb4fRDzWqL8aUL1KdSA4FLPTVo5oHd63Qsfdty35
  After — user: 150 USDC, dest: 50 USDC
  Verify:             solana confirm -v <signature> --url http://127.0.0.1:8899

================================================================
  ALL DEMO PROOFS PASSED (MoonPay Dev Sandbox + Solana Fork)
================================================================
```

Any failed check prints `✖ FAIL` and the tool exits 1. Confirm the withdrawal the same way as in
step 6:

```
$ solana confirm -v <WITHDRAW SIGNATURE> --url $FORK_RPC
  Account 0: srw- CvQHdBAL4rb7xXA8PE4K7xhk4bzbAydGsF7TF7FhNGZT (fee payer)
  Status: Ok
    Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA invoke [1]
    Program log: Instruction: Transfer
```

Account 0 is both the fee payer and the only signer, and it is the **user's** address from `From:`
above, not the executor's. That is the non-custodial property, read straight off the transaction.


### Known limitations — read these before you believe us

- **It is real money.** The hosted app runs on Solana mainnet (from 2026-09-25; before that, a hosted mainnet fork).
  The permission caps what the bot can spend, and a route that cannot execute fills nothing and returns the USDC — but
  trading can lose money within those limits, and this is hackathon software that has not been audited.
- **xStocks are not for US persons.** Backed does not offer them to US persons; the app reads the issuer's gates and
  refuses a buy for a wallet they would refuse, but it does not geo-block.
- **A sale you sign in the app** is Jupiter's own swap transaction, built for your wallet: you are its only signer
  and fee payer, and the executor books it only after reading back that Jupiter ran and your USDC rose.
- **Card deposits need MoonPay keys**, which this repository does not have; the Deposit screen says so. Deposit by
  sending USDC to your address or scanning its Solana Pay code.
- **Agent reasoning is deterministic without an `OPENROUTER_API_KEY`.** Each trade still names the setup and the
  numbers behind it; with a key the sentence is written by a model.
- **An agent's rules are enforced by the executor**, like the daily cap; what an agent can spend at all is enforced by
  the chain, because it is what its own wallet holds.
- **Agents trade xStocks, not pre-IPO tokens.** A private company has no share price to check the pool against, and the
  agent does not enter what it cannot check. Pre-IPO tokens are bought and sold by the owner.
- **The daily cap is enforced by the executor**, as SPL has no notion of a day; the chain enforces the total you
  approved. Stopping is always the chain's own `Revoke`.

## Tests

- App: `npm test` (2,600+ tests), `npm run typecheck`, `npm run lint`.
- Server: `cd server && npm test` (1,350+ tests), `npm run typecheck`.
- On-chain proofs against a fresh fork: `npx vitest run server/src/solana/fork.chain.test.ts` — capped delegation,
  over-cap refusal, kill switch, and a Jupiter-routed buy and a sell of the owner's own shares.
- End-to-end run of every flow in the app, with signatures: [`docs/TESTPLAN-SOLANA.md`](docs/TESTPLAN-SOLANA.md).
- What is left and why: [`PLAN.md`](PLAN.md).

## History

xorr started on Base (ETHOnline 2026, Base Build Camp). That build's README — its contracts, sponsors and screens — is
in [`docs/base/README-base.md`](docs/base/README-base.md). The Solana build hides every Base-only screen.
