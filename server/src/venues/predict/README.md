# Prediction adapters (step 3)

Solana mainnet only. pm-AMM is the core venue; Jupiter aggregates Polymarket,
Kalshi and Forecast (`bisonfi`). No wallet provider, signing key, send endpoint,
execution of orders, fabricated fills, or alternate-chain execution is introduced.
Existing app authentication guards the router registered in `server/src/app.ts`.

## HTTP contract

| Method/path | Input / result |
| --- | --- |
| `GET /predict/venues` | Both venues, pm-AMM core, source-linked compliance/risk notices |
| `GET /predict/categories` | Jupiter's documented categories; pm-AMM has no category field |
| `GET /predict/:venue/compliance` | Notice and current access decision; always readable behind existing app auth |
| `GET /predict/:venue/categories` | Venue-specific categories |
| `GET /predict/:venue/events` | Jupiter: `provider`, `category`, `query`, `filter`, `start`, `end`; omitting provider queries **all three**. Per-provider pagination retained. pm-AMM: `creator`, `includeClosed=true` |
| `GET /predict/:venue/events/:event` | Event detail. pm-AMM groups use the group PDA; standalone events use market PDA |
| `GET /predict/:venue/markets` | Same discovery filters, or `event` to list an event's markets |
| `GET /predict/:venue/markets/:market` | Market details and resolution state; Jupiter's rules and metadata retained |
| `GET /predict/:venue/prices?market=...` | YES/NO cents. Jupiter preserves separate buy/sell quotes; missing prices are null. pm-AMM returns accrued curve spot, before fees/size impact |
| `GET /predict/:venue/quote` | `market`, `side=yes|no`, `action=buy|sell`, decimal-string `amount`; Jupiter also needs public `owner`, and `position` for sells. Optional `slippageBps` |
| `POST /predict/:venue/buy` | JSON `owner`, `market`, `side`, decimal-string `amount`, optional `slippageBps`; returns final simulated unsigned bytes |
| `POST /predict/:venue/sell` | Same; Jupiter also requires the owned `position` public key and supports fractional sales |
| `GET /predict/:venue/positions?owner=...` | Jupiter accepts `start`/`end` (up to 100/page) and retains provider pagination. pm-AMM reads SPL token balances and owner-filtered LP positions |
| `POST /predict/:venue/claim` | JSON `owner` plus Jupiter `position` or pm-AMM `market`; simulated unsigned claim, or explicit Forecast automatic settlement |

Jupiter's `pricing` fields (`buyYesPriceUsd` and the rest) come back from `events` and `markets` exactly as Jupiter
sends them, in **micro-USD**: `650000` is $0.65, a 65% Yes ("850000 is $0.85", developers.jup.ag/docs/prediction).
`prices` converts them to cents (÷ 10,000). The app converts in `src/trade/jupiterPrices.ts`.

Amounts are **USDC for buys**, **contracts/shares for sells**, as decimal strings
with at most six decimals. Raw quantities remain strings; Jupiter micro-contracts
use BigInt, not the truncated legacy whole-contract fields. Jupiter buys are
restricted to the product's 5–250 USDC envelope. Default slippage tolerance is
100 bps, permitted range 0–1000. pm-AMM enforces exact integer minimum output.
Jupiter exposes its protection in the build rather than documenting a request
slippage field: a build with absent/wider protection is refused. It is never
silently assigned a fabricated minimum output.

Jupiter `/quote` obtains an actual provider order build, including its fee and
protected price; it needs a sufficiently funded owner. It returns no signable
bytes. `buy`/`sell` expose bytes only after shared preparation. Builds reject
closed/paused/untradable markets and verify sell position ownership, market,
side and exact quantity. Forecast's market ID selects UP/DOWN: `side=yes`
is required for each distinct outcome market. Forecast is automatically settled.
No YES/NO quote is synthesized when Forecast omits pricing.

The pm-AMM port uses `@pm-amm/sdk` CJS read-only/`ix.*` APIs, mainnet Circle USDC
`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` and program
`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`. Single-market reads check
program ownership; discovery does not retain the desk's fixed 443-byte filter,
so current extended/grouped accounts remain visible. The public helper math
accrues reserves by time-decaying effective liquidity before either-side buys
and sells; minimum-output rounding uses integer arithmetic. Outcome balances,
LP shares and claimable USDC are chain reads, not an invented cost basis/P&L.
Claims require resolved winning holdings; the user's existing wallet signs.

## Region and compliance boundary

Jupiter's Prediction API specifically blocks **US and KR IPs**. Its API license
also incorporates its Terms, which enumerate additional prohibited localities,
restrict residents and sanctioned parties, require lawful use, prohibit VPN
circumvention and allow KYC/AML requests. `compliance.ts` carries the source links
and locality list, including TW for the terms' exact wording “Republic of China”.
Ukraine needs a verified subdivision so Crimea (`UA-43`) and Sevastopol
(`UA-40`) can be refused without inventing a nationwide ban.

Every Jupiter data, quote and build route requires:

1. A geolocating edge that **strips incoming `x-xorr-region-*` headers**, derives
   the caller's actual ISO region, and signs it with `PREDICT_REGION_SECRET`.
2. `x-xorr-region-country` (e.g. `IN`, or an ISO subdivision such as `UA-32`),
   `x-xorr-region-timestamp` (Unix seconds) and `x-xorr-region-signature` (lowercase
   hex HMAC-SHA256 of the exact UTF-8 `COUNTRY.TIMESTAMP`). Signatures expire
   after 60 seconds. The secret belongs only to the edge/executor, never clients.
3. `x-xorr-prediction-eligibility: accepted`, representing the user's lawful use,
   lack of sanctions designation and lack of prohibited residency under the
   linked terms. This is a terms representation, **not** a claim of completed
   identity verification, legal eligibility adjudication or sanctions screening.
   Provider KYC/AML or additional access refusals are retained as blockers.

Missing/invalid/expired/blocked region evidence returns **451** before upstream
access; missing eligibility representation returns **403**. No query/body country,
unsigned `cf-ipcountry`, VPN, alternate endpoint or server-IP substitution is
accepted. Deployment must supply this trusted edge; there is no keyless production
bypass. Notices remain available to explain the decision.

pm-AMM's published SDK/deployment docs do **not** publish a jurisdiction block
list. Its notice says so rather than borrowing restrictions from unrelated
similarly named projects. It also exposes the provider's centralized resolution,
single-key upgrade, unaudited mainnet proof-of-concept and multi-outcome drift
risks. No independent determination of local eligibility is claimed.

## Execution and setup

Only final unsigned transactions with the owner as sole signer/payer enter
`prepareTrade`: mainnet genesis check, lookup-table resolution, recent writable
account priority estimate, CU sizing from `sigVerify:false` simulation, and a
second simulation of the final bytes including any Sender tip. Nothing is
broadcast here. Shared send/confirm code can submit the user's signed bytes.
Managed/partially signed Jupiter builds are not rewritten by stripping signatures.
Preparation changes the message, so original Jupiter managed execution contexts
are deliberately not returned as reusable `/execute` contexts; use direct RPC.

Jupiter keyless calls share a serial 0.5 request/sec lane. `JUPITER_API_KEY`
enables the configured production tier; 401 reports `Setup required:
JUPITER_API_KEY`. RPC overrides are `PREDICT_RPC` and `PMAMM_RPC`, falling back to
`SOLANA_RPC_URL`, then public mainnet. Only exported environment is consumed;
these modules/tests never open `.env` or signing files. Credentials and arbitrary
upstream error bodies/URLs are never echoed in HTTP errors.

Run `LIVE=1 DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/vitest run --config
vitest.predict.config.ts` from `server/`. This starts no server/process listener.
Live tests verify their actual egress country, sign it with an ephemeral local
test key, and make real provider/mainnet requests. Funded simulation checks use
`PREDICT_TEST_OWNER` / `PMAMM_TEST_OWNER`, **public addresses only**. No test signs,
sends, creates a market, changes an account, or obtains mock funds.

Observed on 2026-11-12: all three Jupiter discovery feeds respond; Polymarket
build rejects the unfunded public probe; Kalshi build returns
`kalshi_buys_disabled`; the sampled Forecast page is untradable. pm-AMM has ten
mainnet USDC markets, zero currently tradable. Nine live quote/build/claim checks
are explicitly BLOCKED. See [testing evidence](../../../../docs/v2/TESTING.md).

Step 8 adds the [devnet keeper](../../../keeper/README.md), verified XORR market
registry, public resolution evidence and chain-only `/predict/stats`, plus the
XORR-leading Predict UI and open-perp hedge entry in the shared wallet review.
See [implementation, verification and operational blockers](../../../../docs/v2/XORR-MARKETS.md).
Actual devnet operation needs creator setup and `PYTH_API_KEY`; mainnet creation
remains BLOCKED pending Nick's funded creator wallet and explicit approval.
The xorrpad repo is read-only throughout this port. Generic venue endpoints retain
their existing authentication/compliance rules; the new XORR market/evidence/stats
reads are public and contain only public chain/evidence data.

## Primary sources

- [Jupiter Prediction](https://developers.jup.ag/docs/prediction)
- [Event API and provider enum](https://developers.jup.ag/docs/api-reference/prediction/get-events)
- [Order API, fractional sells, protections and fees](https://developers.jup.ag/docs/api-reference/prediction/create-order)
- [Forecast outcome IDs and settlement](https://developers.jup.ag/docs/prediction/forecast)
- [Claims](https://developers.jup.ag/docs/prediction/claim-payouts)
- [API license](https://developers.jup.ag/docs/legal/sdk-api-license-agreement)
- [Incorporated terms and eligibility](https://developers.jup.ag/docs/legal/terms-of-use)
- [pm-AMM deployments, fees and limitations](https://predict-pm-amm.dev/)
- [pm-AMM complete SDK reference](https://predict-pm-amm.dev/llms.txt)
- [Accrued quote helper](https://predict-pm-amm.dev/helpers/pm-amm-helpers.ts)
- Port source: `/Volumes/Extreme SSD/Projects/xorrpad/desk/main/chains/pmamm.mjs`
  and its `pm-amm-helpers.mjs`; source repository was not modified.
