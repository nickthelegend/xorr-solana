# Solana prediction venues: survey and evidence (2026-11-13/14 UTC)

XORR is Solana only. A venue counts as live when its program is executing successful
mainnet transactions now and a third party can read it; it is integrated for trading only
when an owner-signed transaction can be built without a venue key. Everything below was
checked with public mainnet RPC reads (`getAccountInfo`, `getSignaturesForAddress`,
`getProgramAccounts`, `getTransaction`), the venues' own files, and the cited pages. No
key, signature, send or submit endpoint was used.

| Venue | Status today | XORR route | What it does |
| --- | --- | --- | --- |
| pm-AMM | Live | `/predict/pmamm/*` (core) | Unchanged |
| Jupiter Prediction (Polymarket, Kalshi, Forecast) | Live | `/predict/jupiter/*` | Unchanged; Kalshi stays here |
| **World (world.xyz)** | **Live on Solana** | `/predict/world/*` | **Read-only**: markets, detail, events, positions. Prices, trades and claims answer 409 BLOCKED |
| **Triad Markets** | **Live, thin** | `/predict/triad/*` | Full: markets, events, detail, book prices, positions, quote, buy, sell, claim |
| DFlow prediction markets | Withdrawn from public docs | — | Excluded |
| Drift BET / Velocity | Closed / removed | — | Excluded |
| Hedgehog | Dormant | — | Excluded |
| Limitless | Base, not Solana | — | Excluded |
| Hxro Parimutuel, Monaco/BetDEX, PNP, XMarket, PumpMarket | Dormant | — | Excluded |
| Predict.fun, Myriad | Other chains | — | Excluded |

## World (world.xyz)

**Chain: Solana, today.** World announced a move to Robinhood Chain on 2026-07-08, a week
after launching inside Phantom on Solana on 2026-07-01 ([Solana Compass](https://solanacompass.com/news/world-prediction-market-migrates-from-solana-to-robinhood-chain-as-raydium-phantom-and-jito-reaffirm),
[CoinMarketCap](https://coinmarketcap.com/academy/article/world-xyz-migrates-robinhood-chain-from-solana)).
Later coverage has it opening world.xyz to its 1M-person waitlist on Solana on 2026-09-09,
with Chainlink Data Streams and CRE resolving markets ([The Defiant](https://thedefiant.io/news/markets/world-xyz-opens-solana-prediction-market-to-1m-person-waitlist-with-chainlink-powering-resolution),
[Genfinity](https://genfinity.io/2026/09/10/world-xyz-solana-prediction-market-1-million-waitlist-chainlink/)).
The chain settles it:

- Program `prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM` is executable (upgradeable loader),
  and its newest successful transactions were seconds old at 2026-11-13 20:08 UTC, several per
  second (`world.live.test.ts` asserts a successful transaction within the last day).
- world.xyz's own bundle (2026-11-13) hard-codes Solana mainnet, CASH
  (`CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH`), USDC and SOL, Solscan and Orb links.

**Accounts** (no IDL; [substreams `world-predict` v0.1.0](https://substreams.dev/packages/world-predict/latest)
documents the instructions, and the fields below were checked against live accounts):

| Account | Count (2026-11-13) | Verified layout |
| --- | --- | --- |
| `Market`, 320 bytes, discriminator `dbbed53700e3c69a` = sha256("account:Market") | 5,804 | 8 authority (operator `DDucv2…JYVg`), 40 collateral = CASH, 72 YES mint, 104 NO mint, 136 CASH vault. Both mints' mint authority is the market; their Token-2022 metadata names are YES/NO labels ("Greece (Yes)"/"(No)", "McLaren wins CC26"/"doesn't win") with URI `https://m.world.xyz/<mint>` holding the question. Bytes ≥ 168 vary by market kind and are **not decoded** |
| Event account, discriminator `d1f9d03fb659bafe` | 377 | Owns the CASH vault shared by an event's outcome markets (e.g. Greece / Netherlands / Draw share vault `J5Tm7P…n6HT`, owner `C8zMWV…ab9b`). Standalone markets own their own vault |
| 113-byte record, discriminator `93e578389e564dd1` | 60,333 | Written once per fill (user + 32-byte fill id); not used |

Instructions: `split`, `merge`, `initialize_market`, `determine_outcome` (u16 0–10000),
`redeem_outcome_for_user`, `close_market` (substreams). Outcome tokens are Token-2022 with a
**permanent delegate** and close authority held by the market (the program logs "tokens in this
account may be seized at any time").

**Trading path: not integrable.** Every World fill observed (12 consecutive, 2026-11-13) is a
transaction (mostly Solana v1 format) whose first instruction is DFlow's aggregator
`DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH` (`SwapWithDestination`/`Swap`), followed by two
World instructions, and it carries a second signature from `LanderCPY8SMqLtqft8QHJSWe1efUTo8BSsqyGM6jXA`
(sometimes a third, the user's session key). A user cannot produce that co-signature. World's
quotes come from `markets-api-proxy.world-xyz.workers.dev` and
`aggregator-api-proxy.world-xyz.workers.dev`, which answer **403** to anyone but world.xyz,
and `docs.world.xyz` redirects to a login. DFlow's public `/venues` list has no World venue.
Phantom's disclosure names World as its prediction-market provider for positions opened from
2026-06-01 ([Solana Compass](https://solanacompass.com/news/phantoms-disclosure-page-reveals-world-prediction-markets-as-its-solana-infrastructure-provider)).
Winning tokens are redeemed by World's operator (`redeem_outcome_for_user`), so there is no user
claim.

**XORR adapter** (`server/src/venues/predict/world.ts`): chain-only reads. Markets are ranked by
CASH in their vault; positions are the owner's Token-2022 balances of World outcome mints; every
row carries `yesCents: null`, `tradable: false` and the blocker text. Prices, quotes, buys,
sells and claims answer **409** with `BLOCKED: …`. Nothing about prices or outcomes is inferred.

What would unblock trading: a public World order API (or published IDL plus a user-only fill
instruction). None exists today.

## Triad Markets

- Program `TRDwq3BN4mP3m9KsuNUWSN6QDff93VKGSwE95Jbr9Ss` (upgradeable Anchor, IDL
  `triad_protocol` 0.1.4 bundled in the SDK). triadfi.co now redirects to
  [triadmarkets.app](https://www.triadmarkets.app); the app is Brazil-focused.
- Official SDK [`@triadxyz/triad-protocol`](https://www.npmjs.com/package/@triadxyz/triad-protocol)
  **4.4.4** (2026-06-17), pinned exactly in `server/package.json`.
- Activity: 931 of its last 1,000 transactions succeeded (2026-08-06 → 11-10); real user
  trades on 2026-10-13 and 10-19 (`MarketAskOrder`, `CreatePredictor` + `Deposit` +
  `MarketBidOrder`). 122 open USDC markets in 22 pools; 1,866 order accounts, 1,098 with shares.
- Liquidity is thin: a few dollars to ~$30 per resting order; about $95.6k lifetime volume.
- Model: per-market order book with Hype (= YES) and Flop (= NO) sides. Trades move a USDC
  **predictor balance** held per frontend "customer"; XORR uses Triad Markets' own customer 7
  (on chain: authority `DqL77d…6iX`, `marketFeeBps` 500). Market orders pay Triad's fee
  (SDK base 500 bps + customer 500 bps, dynamic above $0.90). Prices are micro-USD on chain.
- The SDK's own methods sign and send through the provider wallet when the payer is the
  signer, so the adapter uses the SDK's IDL-backed `program.methods` builders, PDA helpers,
  fee maths and readers, and compiles an owner-only v0 transaction itself. No signer exists.
- Triad's public API (`beta.triadmarkets.app/api/market?customerId=7`, from its app bundle)
  returns the same prices; the adapter reads the chain instead.
- No published geo-restriction list was found; the notice says so.
- Claims: `payoutOrder` needs a resolved market with `isAllowedToPayout` and an open winning
  order. 186 resolved markets allow payout today; no open winning customer-7 order remains,
  so the claim simulation is BLOCKED (see TESTING.md).

## Excluded, with evidence

- **DFlow prediction markets.** DFlow's docs index ([pond.dflow.net/llms.txt](https://pond.dflow.net/llms.txt),
  2026-11-13) covers spot crypto, tokenized equities and Proof only; the old recipe
  `prediction-markets/recipes/buy-outcome-tokens` now returns 404; `dev-prediction-markets-api.dflow.net`
  no longer answers; `prediction-markets-api.dflow.net` returns 403 without a key. Kalshi on
  Solana remains reachable through Jupiter's `kalshi` provider (already integrated; Jupiter
  answered `kalshi_buys_disabled` on 2026-11-12).
- **Drift BET / Velocity.** After the 2026-04-01 Drift exploit, protocol-v2's last commit is
  "comment out all ixs"; `dlob.drift.trade` does not resolve; Drift program
  `dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH` errors mostly with Anchor 101. Drift relaunched
  as Velocity (2026-07-01, [The Defiant](https://thedefiant.io/news/defi/drift-protocol-rebrands-to-velocity-dex-ahead-of-relaunch));
  Velocity's migration doc removes `initialize_prediction_market` and renames the contract
  type `DeprecatedPrediction` (velocity-exchange/velocity-docs `migrate-from-drift`). Velocity is
  perps only (already a perps venue).
- **Hedgehog.** hedgehog.markets lists no markets; programs `P2Poto…wf3` (last success
  2026-09-27) and `D8vMVK…F98G` (2026-09-09) are idle; no SDK or API.
- **Limitless.** "The leading prediction market on Base" ([docs](https://docs.limitless.exchange/)); no Solana deployment.
- **Dormant Solana programs.** Hxro Parimutuel `GUhB2o…WRe` (last success 2026-05-01), Monaco/BetDEX
  `monacoU…Cih` (2026-01-15), PNP `8PyE2d…HuTb` (2026-09-17), XMarket `xpn3ht…NVT` (2026-08-10),
  PumpMarket `3mNbBV…VFG6` (only failing transactions).
- **Other chains.** Predict.fun (BNB Chain); Myriad (BNB Chain, previously Base).
- **Wound down.** Trepa (2026-08-12) and Fireplace (2026-09-30), per press reports.
