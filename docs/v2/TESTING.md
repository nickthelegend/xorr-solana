# XORR v2 verification

## December 3 Solana verification

| Check | Observation |
| --- | --- |
| PostgreSQL migrations | `cd server && npm run test:migrations` passed the configuration test and the real PostgreSQL migration test. Applying and repeating migrations made `strategies.chain` and `price_observations` queryable. The suite also covers concurrent migrators. |
| Local sign-in | A new public developer wallet connected to an isolated PostgreSQL database. The localnet RPC address had no listener. The Hono wallet route returned the connected localnet wallet. |
| Mainnet read-only API | A real mainnet-configured process started with `XORR_ROLE=api XORR_JUDGE_MODE=1` and no delegate. `/livez` returned 200. `POST /trade/prepare` returned 503 and `Setup required: XORR_KEY_DELEGATE`. Guard tests covered mutations and batched RPC broadcasts. |
| Server | 65 selected tests passed across trade primitives, Hono routes, judge restrictions, Jupiter quote units and co-signed order handling. The same seven suites passed 61 tests from a clean archive of the committed code. The working tree contains four additional pre-existing tests. Another 19 prediction and keeper guard tests passed. |
| Client | 156 Next workspace tests, 27 Expo trade/reconnect tests and 62 Expo design-system checks passed. |
| Mainnet perps | Each venue passed open, close, TP/SL, USDC deposit and USDC withdrawal with RPC `simulateTransaction` on owner-specific unsigned bytes. Phoenix open, close and TP/SL invoked Flight with a public registered simulation builder and a zero fee override. XORR attribution requires its own registered public authority in `XORR_PHOENIX_BUILDER`. Phoenix supplied a positive liquidation price on one book and a negative sentinel on another. The latter renders as unavailable. The displayed PnL and mark are observations at the time of the read. |
| Jupiter Prediction | The authenticated local market and positions routes returned HTTP 451 without `PREDICT_REGION_SECRET` and a geolocating edge. Signing needs an eligible funded `PREDICT_TEST_OWNER` and `JUPITER_API_KEY` where required. A winner claim needs an owned winning position. |
| Keeper market and LP | The local-validator keeper created a market. Both sides filled, the app returned both holdings, and LP deposit, full withdrawal and pair redemption confirmed via the product builders. The market-specific scan found one test trader, two swaps, 12 mUSDC volume and 0.12 mUSDC creator fees. |
| Keeper settlement | The signed Hermes SOL price endpoint returned HTTP 401 without `PYTH_API_KEY`. Resolution and claim are BLOCKED. Publishing the 12-template keeper also requires `XORR_KEEPER_PUBLIC_KEY`, 0.5 devnet SOL and 600 devnet mUSDC. |
| Release | The v2 demo URL, public repository for Spark, pitch URL, contact and registered team wallet remain with Nick. |

The [perps ledger](../proof/perps-solana.json) records slots and compute units. Re-run with `cd server && npx tsx scripts/prove-perps-solana.ts /tmp/xorr-perps-replay.json` against a mainnet RPC. Defaults are public addresses from the recorded run. Public balances, book depth and open positions change. No signature is required for this replay.

The [prediction ledger](../proof/predict-solana.json) records the fork genesis, receipts, balances and precise settlement blockers. The [screen audit](SCREENS-JUDGE.md) covers the two clients and viewport sizes. [Nick’s release requirements](../NICK.md)


## Dec 1 Solana Perps & PM verification

Ran on `mono-proto` against disposable PostgreSQL databases, a local Solana validator and public venue services. The dashboard used its local developer sign-in. The counts below overlap because the root suite also collects server tests.

| Check | Result |
| --- | --- |
| Default root / server / web suites | Root 3,389 passed and four fork tests skipped. Server 1,773 passed and the same four skipped. Web 156 passed. |
| Solana fork and Foundry | All four Solana proofs passed, including a capped approval, a revoke and a USDC → NVDAx buy and sale. All 74 Foundry tests passed across five suites. |
| Pad, keeper and MongoDB mirror | Pad 42/42 with an authenticated local Desk service. Keeper unit checks 12/12. The Postgres-to-MongoDB mirror passed all three tests using a local MongoDB server. |
| Database bootstrap and query coverage | All 57 migrations applied to a PostgreSQL database created from `template0`. Two concurrent starts succeeded and a third run preserved all migration timestamps. The audit prepared 547 application SQL statements, including resolved dynamic queries and the landing app’s separate waitlist schema. Root and server typechecks passed. |
| Signed-in web | The production Next.js build passed. At 1440 × 900 the login page, signed-in pages and market detail screens fit the viewport. At 1440 × 360 the shortcuts dialog clipped both ends before the fix. Its top and bottom now sit at 16 and 344 px, and its last shortcut scrolls into view. Also checked the 375 × 812 phone gate. [Before and after captures](../shots/codex-dec1/) |
| Focused live checks | Strategy Market and prepared orders 43/43 with the local validator. The full trade config passed 43 with two Jupiter funding/key skips. The memes config passed 25 with 11 skips. Chain scope passed on EVM and Solana, including Solana selected through the Expo environment variable. The EVM withdrawal allowlist checks and all five Claude personality tests also passed. |
| Entire live matrix | The combined root run recorded 293 passed, 55 failed and 108 skipped across 61 files. This includes legacy Base tests pointed at a Solana executor and checks rerun above with their prerequisites. The v2 live config recorded 37 passed, seven failed and 48 skipped. |
| Dedicated mainnet configurations | Perps recorded 58 passed, six failed and 24 skipped. Predict recorded 72 passed, 16 failed and 16 skipped. Public RPCs throttled history, rejected indexed queries or capped multi-account reads. Two dependent World checks had no market to inspect after discovery failed. Phoenix and Jupiter unsigned simulations succeeded in the combined run. Bullet open, close and TP/SL messages decoded and round-tripped through its official WASM SDK. |
| HTTP smoke with Claude | 49 steps yielded 41 passed, five failed, two blocked and one skipped. A SOL daily-candle backtest timed out and four dependent listing checks failed. An earlier run completed that backtest with real CoinGecko data. The verified-region and keeper checks stayed blocked. The mainnet-only copy step skipped on the local chain. The smoke now requires actual model text and rejected a reproduced HTTP 200 with a null reply. |

Run the DB regression from `server/` with `npm run test:migrations`. It needs a local Postgres role with `CREATEDB`. Set `TEST_POSTGRES_URL` to select a different admin database. For local Solana, `010-price-observations.sql` creates the price table and `015-chain-scope.sql` adds the ledger chain columns. The reported errors reproduced against the older `xorr` database. Explicit connection URLs take precedence over the new local Solana default.

**BLOCKED live evidence.** The remaining venue proofs need `JUPITER_API_KEY`, funded public test addresses/positions and sufficient RPC capacity. Jupiter Prediction requires a trusted geolocating edge with `PREDICT_REGION_SECRET`. The full devnet keeper run requires `PYTH_API_KEY`, an isolated creator configured via `XORR_KEEPER_PUBLIC_KEY`, 0.5 devnet SOL and 600 devnet mUSDC. The older Base HTTP flows need an EVM deployment, its registered and delegated test wallets and a working `ONEINCH_API_KEY`. Privy also throttled repeated test-token requests. [Exact inputs and release steps](../NICK.md)

## Earlier verification

Step 1, 2026-11-12, local branch `xorr-v2`. No push or deployment.

| Check | Result |
| --- | --- |
| Root `npm test` | **2,871 passed, 4 skipped**; 285 files passed, 1 skipped. Includes client and server. |
| `cd server && npm test -- --maxWorkers=4` | **1,496 passed, 4 skipped**; 163 files passed, 1 skipped. These are a subset of the root count. |
| New trade-core tests | **25 passed**: fee configuration/acknowledgement, CU/priority budgets, actual local Ed25519 signatures, message integrity and wallet-bound handles. No API mocks. |
| New fee presentation tests | **2 passed**, included in the root count. |
| Mainnet trade live suite | **2 passed, 2 skipped**. Actual RPC reads, unsigned simulation and confirmation of an existing mainnet signature. No sends. |
| Server typecheck | **Passed**. |
| App typecheck | **BLOCKED** by 20 errors in untouched desktop hover callbacks (`src/desktop/`), incompatible with `PressableStateCallbackType`. No errors in changed files. |
| Expo web export | **Passed**, `/tmp/xorr-v2-web`. |
| Expo iOS bundle export | **Passed**, `/tmp/xorr-v2-ios`. |
| Authenticated runtime / simulator trade screens | **BLOCKED**: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID` and a signed-in wallet/session. No secret files opened or setup values invented. No simulator was booted. |

Existing fork-chain tests account for the four skipped default-suite tests. Existing tests and features were retained; their earlier mocks were not removed or expanded. New external verification uses actual mainnet services.

## Live execution-core checks

```sh
cd server
LIVE=1 npx vitest run --config vitest.trade.config.ts src/trade/pipeline.live.test.ts
```

This standalone configuration does not load secret files or wait for an executor server. It uses exported environment variables only. `SOLANA_RPC_URL` optionally selects a mainnet RPC; otherwise it uses the public mainnet endpoint. A genesis-hash check prevents accidentally treating a fork/devnet as mainnet.

The successful checks build a zero-SOL self-transfer using a public, funded Helius tip account as the **unsigned** fee payer, simulate both the maximum-CU candidate and the final budgeted message with `sigVerify:false`, and confirm a real existing signature. No private key is needed. No test calls `sendTrade`, `sendRawTransaction` or any provider's send endpoint.

The two skipped Jupiter V2 cases remain honestly **BLOCKED**:

- Real USDC → NVDAx quote: `Setup required: JUPITER_API_KEY`.
- Real unsigned NVDAx → USDC sale simulation: `Setup required: JUPITER_API_KEY, XORR_TEST_WALLET`. The latter is a **public address only**, with at least 1,000,000 raw NVDAx units and enough SOL for fees/account rent. No wallet key is read. The final transaction must fit the existing legacy signer; a route that does not fit fails visibly.

Set `XORR_REFERRAL_ACCOUNT` and, optionally, `XORR_FEE_BPS` to verify actual collection-account readiness and fee acknowledgement once Jupiter credentials are provided. Missing accounts do not become invented revenue. Sender/Jito broadcasts and actual time-to-landed performance are deliberately untested here: tests must never send transactions.

No new screens were introduced. Existing xStocks tickets and run receipts gained fee/timing text using the existing design tokens. Authenticated 375 px captures remain blocked with runtime verification; no screenshots were fabricated from mock quotes or fills.

## Step 2 — Phoenix and Jupiter Perps (2026-11-12)

| Check | Actual result |
| --- | --- |
| Root `npm test -- --maxWorkers=4` | **2,879 passed, 4 skipped**; 288 files passed, 1 skipped. |
| Server `npm test -- --maxWorkers=4` | **1,504 passed, 4 skipped**; 166 files passed, 1 skipped. Subset of root. |
| Server `npm run typecheck` | **Passed**. |
| Standalone perps configuration, `LIVE=1` | **16 passed, 6 skipped/BLOCKED** across 4 files: **8 real live checks** and **8 local validation/signing/unit checks**. |

The default-suite counts include eight new local tests. All existing tests and
features were retained. No new external API mocks were added. Tests never sign,
broadcast, create a registration, deposit collateral, or create actual orders.
No new client screen was introduced by this server task; simulator screenshots
and client UI rollout are outside this diff.

Run without opening any secret files:

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
cd server
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
npm run typecheck
LIVE=1 ./node_modules/.bin/vitest run --config vitest.perps.config.ts
```

The new `XORR_TEST_NO_ENV_FILE=1` switch prevents the existing root/server Vitest
configuration from calling `process.loadEnvFile`; `DOTENV_CONFIG_PATH=/dev/null`
prevents transitive legacy `dotenv/config` imports from loading local files.
The standalone perps config imports neither app/auth nor secret-file loaders;
it uses exported environment only and needs no server process or port.

Successful live verification:

- Phoenix API discovery matches the SDK's complete list: **109 observed markets**.
- Real SOL long/short book walks, fees and SDK risk/tier liquidation estimates.
- Actual trader capabilities/onboarding (`gated:true`, `needs_registration` for
  the public probe) and subaccount position reads.
- A real Phoenix market-order instruction compiles to unsigned mainnet bytes
  with the explicit authority as the only signer/payer and Phoenix program ID.
- Jupiter discovers **SOL/ETH/BTC** with valid program-owned/discriminator-checked
  Pool and Custody accounts, borrow costs and reserves.
- Real Jupiter long/short fee and liquidation estimates, and public positions.
- In-process HTTP routes serialize real markets, marks, funding/borrow, quotes,
  positions and onboarding; the comparator retains both venue alternatives.

The **six BLOCKED** account-dependent checks are visible skips, not passes:

1. Phoenix open: a real unsigned candidate was simulated on mainnet using
   `sigVerify:false`; the unregistered public probe returned
   `{"InstructionError":[1,"InvalidAccountData"]}`. **Setup required:
   PHOENIX_AUTHORITY**, registered/activated and funded, with SOL for fees.
2. Phoenix reduce-only close: **Setup required: PHOENIX_AUTHORITY** with an open
   position in the selected subaccount.
3. Phoenix TP/SL: same registered trader/open position plus SOL for conditional
   account rent.
4. Jupiter open: the real unsigned-build endpoint returned `insufficient_funds`.
   **Setup required: JUPPERPS_AUTHORITY**, public wallet funded with SOL and USDC.
5. Jupiter close: **Setup required: JUPPERPS_AUTHORITY** with an open position.
6. Jupiter TP/SL: same funded owner/open position; API keeper co-sign requirements
   must also permit direct unsigned simulation.

These variables contain **public keys only**, never private keys. Optional
`PHOENIX_TRADER_PDA_INDEX` and `PHOENIX_SUBACCOUNT_INDEX` select the actual account;
gated Phoenix activation only permits PDA index zero. Per-venue RPC overrides
are `PHOENIX_RPC` / `JUPPERPS_RPC`, then `SOLANA_RPC_URL`, then public mainnet RPC.
All RPC paths check the mainnet genesis hash. When setup is supplied, the same
tests must build and successfully simulate the final budgeted bytes; they never
send them. Successful funded open/close/TP/SL simulation is **not claimed** here.

Research for the additional venues in the amended spec is recorded in
[VENUES.md](./VENUES.md), including usable APIs still awaiting integration,
HTTP-403 verification blockers, Flash's official wind-down, and Percolator's
unconfirmed production mainnet. This two-adapter task does not complete the
amended all-venue rollout. Phoenix Flight fee collection also remains an
explicit follow-up in [FEES.md](./FEES.md); no revenue is invented.

## Step 3 — prediction adapters (2026-11-12)

| Check | Actual result |
| --- | --- |
| Root `XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4` | **2,890 passed, 4 skipped**; 289 files passed, 1 skipped. |
| Same server `npm test` command | **1,515 passed, 4 skipped**; 167 files passed, 1 skipped (subset of root). |
| Server `npm run typecheck` | **Passed**. |
| Standalone prediction config with `LIVE=1` | **16 passed, 9 skipped/BLOCKED** in 2 files: **5 real live checks**, **11 local request/region/amount boundary checks**. |

The standalone command from `server/` is:

```sh
LIVE=1 DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/vitest run --config vitest.predict.config.ts
```

No secret files were opened or loaded. No new external mocks, fake data/fills,
signatures, sends, markets, funded wallets or provider accounts were created.
The existing tests/features were retained. No background server, listener or
process requiring cleanup was started; test/CLI processes exited normally.

Real observations and passes:

- Actual test egress region is **IN**, verified through Cloudflare trace; live
  HTTP tests sign that real region using an ephemeral local test assertion key.
  They do not forge a permitted region for a restricted connection.
- Jupiter keyless discovery returns events/markets from **Polymarket, Kalshi and
  Forecast (`bisonfi`)**. Omitting provider explicitly queries all three feeds.
- Jupiter returns real separate YES/NO buy/sell cents, event rules/detail and
  public-wallet positions. Missing Forecast prices remain null.
- Mainnet chain discovery returns **10 pm-AMM USDC markets, 0 tradable**.
  Resolved-market YES + NO spot cents sum to 100. Actual SPL token and LP
  positions are read for the public probe.
- In-process HTTP routes serialize actual Kalshi events, Jupiter positions,
  pm-AMM markets and positions, without a server or authentication fixture.
  Existing production app auth still guards the mounted router.

The nine explicit skips are blockers, not successful quotes or simulations:

1. Polymarket quote/buy: real provider build returns `INSUFFICIENT_FUNDS` for
   the public probe. **Setup required: PREDICT_TEST_OWNER**, a public wallet
   funded with SOL and USDC. No transaction was returned to simulate.
2. Kalshi quote/buy: real provider returns **`kalshi_buys_disabled`**, even
   though global trading status is active. The adapter surfaces this per-provider
   block rather than treating Kalshi discovery as evidence of executable buys.
3. Forecast quote/buy: no tradable round in the sampled real first page.
4. Jupiter sell: **Setup required: PREDICT_TEST_OWNER** with open contracts.
5. Jupiter claim: same public owner with a claimable winning position.
6. pm-AMM both-side buy/sell quotes: no unexpired liquid mainnet USDC market.
7. pm-AMM unsigned buy simulation: same missing market blocker.
8. pm-AMM unsigned sell simulation: same missing market blocker.
9. pm-AMM claim simulation: **Setup required: PMAMM_TEST_OWNER** with winning
   tokens and enough SOL. That variable is a public address, never a key.

With a live market/funded public owner, the existing live tests require final
unsigned bytes to simulate on mainnet with `sigVerify:false`; they never send.
No successful funded prediction quote or transaction simulation is claimed for
this run. A provider-supplied co-signature or missing/wider slippage protection
also blocks a build rather than weakening the signing or price guarantees.

Production Jupiter access additionally needs **PREDICT_REGION_SECRET and a
geolocating edge** to issue expiring HMAC region assertions. Unknown, spoofed,
expired, restricted or subdivision-incomplete regions fail closed with 451.
The incorporated Terms' additional prohibited localities are enforced alongside
the API's US/KR restriction; the user must represent eligibility under those
Terms. See the [adapter contract](../../server/src/venues/predict/README.md) for
header format, sources and the distinction between representation and KYC.
pm-AMM exposes its own published risk notice and does not invent a country list.

No client screens were introduced by this server adapter task, so no new 375px
screen captures or simulator claims are made. The amended specification's
keeper/Pyth evidence, hedge UI and chain-only `/predict/stats` are separate work;
mainnet market creation remains unauthorized/unfunded and was not attempted.

## Step 4 — memecoins (2026-11-12)

| Check | Actual result |
| --- | --- |
| Root `XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4` | **2,900 passed, 4 skipped**; 291 files passed, 1 skipped. |
| Same server `npm test` command | **1,525 passed, 4 skipped**; 169 files passed, 1 skipped (subset of root). |
| Server `npm run typecheck` | **Passed**. |
| Standalone memes config, final live run | **16 passed, 8 skipped/BLOCKED**: 6 actual live checks and 10 local validation/amount/risk checks. |
| Expo web export, Solana-mainnet configuration | **Passed**, `/tmp/xorr-v2-step4-web`. |
| Expo iOS bundle export, Solana-mainnet configuration | **Passed**, `/tmp/xorr-v2-step4-ios`. |
| App typecheck | **BLOCKED** by the existing 20 desktop `hovered` callback type errors. No errors remain in the new memes files or changed wallet signers. Repeating this check does not resolve those unrelated callbacks. |
| Authenticated web/iOS runtime and new 375px screen captures | **BLOCKED**: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID` and a signed-in Solana wallet/session. No simulator was booted or screen captures fabricated. Bundle export is not a simulator runtime test. |

Run the standalone mainnet suite without secret-file loaders from `server/`:

```sh
MEMES_RPC=https://solana-rpc.publicnode.com LIVE=1 DOTENV_CONFIG_PATH=/dev/null ./node_modules/.bin/vitest run --config vitest.memes.config.ts
```

That run verifies actual mainnet genesis before RPC use. No new external mocks,
synthetic balances, signatures, fake fills or invented holders/prices were used.
All existing features/tests remain. CLI/test/export processes exited; no
background server, listener or simulator was left running and no task port was
used. No secret files were opened, printed or committed. Nothing was pushed.

The six final live passes cover GeckoTerminal trending/new Solana pools and their
in-process HTTP routes; WIF price, market cap, liquidity and token primary pool;
RugCheck holders/distribution/risks/LP evidence; real mint/freeze authorities,
partial safety and token-page HTTP serialization; and actual Pump global/fee
configuration plus a program-owned mainnet curve. Unverified market caps stay
null. Missing concentration is explicitly Unknown, never a favorable badge.

The eight final BLOCKED checks are visible skips:

1. OHLCV: GeckoTerminal returned HTTP 429. An earlier real OHLCV check passed;
   the final run remains blocked rather than borrowing that pass.
2. Largest-account concentration: **Setup required: MEMES_RPC**, with
   `getTokenLargestAccounts` support. Both sampled public endpoints refused it.
3. Active SOL Pump-curve quote: GeckoTerminal candidate discovery returned 429.
   **Setup required: MEMES_TEST_CURVE** can supply a real active SOL-paired public
   mint directly; mainnet completion and quote currency are still checked.
4. Jupiter Swap V2 quote: **Setup required: JUPITER_API_KEY**.
5. Jupiter unsigned buy simulation: **Setup required: MEMES_TEST_OWNER**, a
   public wallet funded with SOL, plus Jupiter credentials.
6. Jupiter unsigned sell simulation: same owner holding WIF in its spendable ATA.
7. Pump unsigned buy simulation: same funded public owner and an active
   SOL-paired `MEMES_TEST_CURVE`.
8. Pump unsigned sell simulation: same owner holding that active-curve token.

The funded cases must build and successfully simulate both the shared pipeline's
candidate/final budgets and the final returned bytes with `sigVerify:false`.
They never send. No successful funded meme-trade simulation or landing latency
is claimed for this run. Known provider availability failures become BLOCKED;
assertions and decoder failures remain test failures. The missing/invalid
request, owner-injection, u64 precision, percentage sell, safety evidence and
empty-latency checks execute locally without mocking external APIs.

The new `/memes` list/token/review flow is linked from Explore → Markets and uses
the existing UI components/tokens. Every order review and actual receipt shows
fees. The signature-only wallet path leaves submission to step 1's shared
sender. Pending public signatures persist per wallet before send and are
reconciled read-only across navigation/reloads; they are not replaced with new
orders. Presets are editable locally on the open page. Non-SOL Pump quotes,
cashback-specific trades and unsupported token extensions remain explicit
builder blocks, not silently relaxed trades. Broader four-tab navigation and
Watchlist rollout are outside this step's focused token flow.

See [the adapter contract](../../server/src/venues/memes/README.md),
[fees](./FEES.md) and the [latency report](./MEMES-LATENCY.md).

## Step 5 — simple app shell (2026-11-12)

| Check | Actual result |
| --- | --- |
| Root `XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4` | **2,905 passed, 4 skipped**; 292 files passed, 1 skipped. |
| New shell tests | **5 passed**: four destinations/legacy tab selection, complete route inventory, safe dynamic route opening, and real-observation daily balance changes. No new external API mocks. |
| Final `EXPO_NO_DOTENV=1 npm run typecheck` | **Passed** after Expo initialized. An earlier pre-Expo invocation reported the existing 20 desktop hover callback errors; no desktop callback source was changed. |
| Solana-mainnet Expo web export | **Passed**, `/tmp/xorr-v2-step5-web`. |
| Solana-mainnet Expo iOS bundle export | **Passed**, `/tmp/xorr-v2-step5-ios`. This is not simulator runtime verification. |
| Impeccable mechanical detector | **No findings** on the changed shell surfaces. |
| Expo web runtime, localhost:8730, 375 × 812 | **BLOCKED** before route mounting: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID`. The real setup error is captured in [screens/step5-setup-required-375.png](./screens/step5-setup-required-375.png); the [capture manifest](./screens/step5-captures.json) marks the intended screens BLOCKED. No authenticated or fabricated app captures are claimed. |
| iOS simulator runtime | **BLOCKED** by the same missing Privy configuration and a signed-in wallet/session. No simulator was booted. |

The tab bar retains the existing capsule, glyphs, design tokens, haptics and reduced-motion-aware selection animation. Its four icon-only tabs are Home, Trade, Agent and You; all four have accessible names and selected state. Pad keeps `/pad` and its pairing/relay/signature/Accept/Refuse functionality, and is reached from You → Device. Messages remains `/bot` and opens the existing drawer from Agent → Advanced or All tools.

All tools indexes **130 route patterns**, including dynamic routes, onboarding, developer screens and legacy URLs. Its test compares the inventory to every routable screen file, excluding layouts and the internal not-found handler. Parameterized screens ask for real identifiers rather than using dummy IDs. Existing Solana guards and redirects remain: unavailable legacy screens are indexed with an explicit unavailable label and still cannot read another chain. No feature or test was deleted. The previous Home, including its agent roster, gainers, research and market views, remains at `/tools-home`; old `/?tab=…` deep links are forwarded there.

Home has one existing wallet balance, a balance change computed from at least two real observations today (including deposits/withdrawals, not claimed as trading P&L), a horizontal positions strip, the agent status chip and kill-switch entry, and at most three condition-based suggestions. Missing history never becomes a measured zero. The Agent screen reads its current work, strategies and limits, uses the existing executor stop for pause, and opens the existing wallet-signed Safety flow for revocation. Advanced controls sit in a sheet. You links the wallet, deposit, withdrawal, activity, notifications, settings, device, legal and tools. Settings includes a copy-only XORR Pro hook without billing.

**Scope and remaining full-product UI work:** this is a shell change, not completion of every execution interaction in the UI section. Stocks and Memes open their existing asset/order flows. Perps and pm-AMM Predict discovery/detail read the real authenticated adapters but remain explicitly read-only: shared order entry, leverage/TP-SL, claims, Jupiter category/eligibility UI, amount-dependent best-venue ranking, and the Meme Watchlist are not implemented here. The Home figure remains the existing wallet-balance API, which does not aggregate perp collateral, prediction equity or arbitrary meme balances. The strip includes the existing wallet holdings and both supported perps venues plus pm-AMM positions; it is not claimed as a complete all-venue/all-token portfolio. No invented totals, charts, quotes or fills compensate for these gaps.

Reproduce the real captures after configuring the runtime, without reading secret files:

```sh
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
node scripts/capture-v2-shell.mjs http://localhost:8730
```

The capture script starts a fresh browser without an invented session. A Home authentication redirect is recorded as BLOCKED; authenticated visual verification still requires a real session. The parameterless venue-detail target captures the genuine “choose a market” error state; a funded account/selected-market interaction is not claimed. The script closes its browser in `finally`. The task's Expo listener and its descendants were stopped by PID after verification. Exports and test processes exited. No secret files were opened, printed or committed; no transactions were signed/sent, and no push or deployment occurred.

## Step 6 — Trade hub, shared asset page and order sheet (2026-11-12)

| Check | Actual result |
| --- | --- |
| Root `XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4` | **2,919 passed, 4 skipped**; 295 files passed, 1 skipped. |
| Added tests | **14 passed**: 9 shared-route validation cases, 4 review identity/expiry/account/amount cases, and 1 submission eligibility case. No new external API mocks or invented fills. |
| `EXPO_NO_DOTENV=1 npm run typecheck` | **Passed**. |
| Server `EXPO_NO_DOTENV=1 DOTENV_CONFIG_PATH=/dev/null npm run typecheck --prefix server` | **Passed**. |
| ESLint on the changed frontend surfaces, shared Trade modules and API client | **Passed**, no warnings. |
| Solana-mainnet Expo web export | **Passed**, `/tmp/xorr-v2-step6-web`. |
| Solana-mainnet Expo iOS bundle export | **Passed**, `/tmp/xorr-v2-step6-ios`; this is not simulator runtime verification. |
| Impeccable mechanical detector | **No findings** on the Trade hub, shared asset page, order sheet, positions and leverage slider. |
| Expo web runtime, localhost:8730, 375 × 812 | **BLOCKED before route mounting**: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID`. One real [setup screenshot](./screens/step6-setup-required-375.png); all **22 intended screen/interaction captures are BLOCKED** in [the manifest](./screens/step6-captures.json). |
| Signed order review, live transaction simulations through the new authenticated route, wallet signing, claims, fills and landed timing | **BLOCKED** by missing runtime identity configuration and a real signed-in/funded Solana-mainnet wallet. No new live/funded success is claimed; earlier steps' live results are not counted as this run. |
| iOS simulator runtime | **BLOCKED** by the same configuration/session requirements; no simulator was booted. |

Trade uses the existing design system and Stocks / Perps / Predict / Memes segments plus search. Every discovery row opens `/venue-market`, the same asset page for all four kinds. It draws actual recorded stock history or GeckoTerminal's ascending five-minute candle closes. Perps and predictions have no history endpoint in steps 2–3: they show an explicit unavailable chart state, never a line synthesized from a spot price.

The Perps list merges the supported Phoenix/Jupiter market catalogs. Each displayed market compares a clearly labeled **25-USDC, 2× long** sizing budget through the existing `/perps/quote` endpoint, which ranks entry prices including opening fees and rejects quotes that fail its depth/reserve checks. This is not a best-price claim at every size or a comparison of all future funding, rent, network costs or interchangeable liquidity measures. The order sheet compares again at the entered size/leverage and exposes both venue choices. Failed catalogs/quotes remain visible. Phoenix registration, activation, funding, frozen and reduce-only states come from its real onboarding endpoint. Position close and TP/SL preserve the trader/subaccount indices and Jupiter position public key. TP/SL is a separate review of an existing position, not a promise of atomic protection on a new order; Jupiter keeper co-signature restrictions remain explicit blockers.

Memes has Trending / New / Watchlist, a real safety badge (including Unknown) per row, editable persistent 0.1 / 0.5 / 1 SOL presets, and 25 / 50 / 100% sell entry. The server still reads the spendable associated token balance and computes the percentage in integers. Saved token details are fetched from the real adapter; failed reads are not silently removed or presented as an empty Watchlist. Watchlist/preset updates propagate between the hub, asset and sheet and refresh on navigation.

Predict defaults to mainnet pm-AMM discovery. Crypto / Sports / Politics / Culture chips select Jupiter events; pm-AMM has no category field and is never assigned an invented one. Event cards display reported YES/NO cents or Unavailable. Both providers' positions and actual claim eligibility connect to the same sheet. Provider terms and notices are visible; Jupiter acceptance is session-only and shared across discovery/detail. The server verifies caller region and acceptance at preparation **and submission**. A registered Jupiter order retains this requirement even if another shared-sender endpoint is attempted. No caller-selected country is trusted. Jupiter's 5–250 USDC buy limit is validated before venue access. The keeper, XORR-created mainnet markets, linked hedge-market metadata and chain traction endpoints were not provided by step 3; this change does not label all pm-AMM markets as XORR-created or invent a hedge link.

All Trade actions use **one `OrderSheet` implementation**: keypad, presets, explicit amount unit, fee line, venue, Details/slippage, leverage/liquidation for perps, and the existing accessible hold-to-confirm control/haptics. `/trade/prepare` reuses steps 1–4's existing venue builders, common compute/priority-fee pipeline and final unsigned simulation. Stock buys use the owner's own Jupiter transaction rather than the legacy delegated `/xstocks/buy` action; sells respect the mint's actual scaled-UI conversion. Every successful review reports the builder's applied fee, including `0% fee` when applicable. Receipts show the sender's actual fee and landed time; recovered confirmations explicitly say when that receipt could not be recovered.

Prepared bytes bind the market, side, amount, venue, slippage, leverage, account, triggers and wallet. Edits invalidate the review, and reviews expire after 30 seconds. Signing rechecks expiry, uses the existing wallet signer, and persists the public signature before submission. Pending signatures block another review across navigation/reload and reconcile through a read-only status call. A timeout is not represented as a failed fill. `/trade/send` only accepts the wallet-bound registered message and delegates to step 1's sender; it cannot accept arbitrary replacement bytes. All legacy screens/features/tests retain their existing URLs and remain indexed by All tools.

Reproduce without reading secret files:

```sh
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
node scripts/capture-v2-trade.mjs http://localhost:8730
```

The capture script neither intercepts APIs nor creates a session. It detects the real Expo LogBox setup error as well as browser errors, closes Chromium in `finally`, and obtains selected assets only from actual discovery rows. Successful Trade/asset/order screenshots and native runtime QA remain pending real configuration/session setup. No secret files were opened, printed or committed; no transaction was signed or sent, and nothing was pushed or deployed. The task's listener and descendants were stopped by PID; test/export/capture commands exited.

## Step 7 — Agent, You and narrow-screen polish (2026-11-12)

Latest verification for local branch `xorr-v2`. Counts below are **this run**, not
sums of earlier steps. Portable results are in [step7-test-results.json](./step7-test-results.json).

| Check | Actual result |
| --- | --- |
| Root `npm test -- --maxWorkers=4` (env-file loading disabled) | **2,927 passed, 4 skipped, 0 failed**; **296 files passed, 1 skipped**. Includes client and server. |
| Added Agent overview cases | **8 passed**, included in the root count: empty/paused/mixed strategy states, bounded summary, remaining-cap bounds, and expired/revoked/never-granted permissions. No external API mocks. |
| Read-only Solana v2 `npm run test:live -- --config vitest.v2-live.config.mts` | **23 passed, 26 skipped/BLOCKED, 0 failed**; 4 files with passing checks and 1 entirely blocked file. **49 checks across 5 files**. |
| Combined unit + live | **2,950 passed, 30 skipped, 0 failed**; **2,980 checks**. These are separate test selections, with no overlap. |
| App `EXPO_NO_DOTENV=1 npm run typecheck` | **Passed**. |
| ESLint on every changed TS/TSX surface and the new summary module/tests | **Passed**, no warnings. |
| Impeccable mechanical detector on the v2 shell/Trade/Agent/You surfaces | **No findings**. This is source analysis, not visual or runtime accessibility certification. |
| Final Solana-mainnet Expo web export | **Passed**, `/tmp/xorr-v2-step7-web`. |
| Final Solana-mainnet Expo iOS export | **Passed**, `/tmp/xorr-v2-step7-ios`. Bundle export is not simulator runtime verification. |
| Real Expo browser at 375 × 812, normal and reduced motion | **BLOCKED before app mount**: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID`. **38 targets × 2 preferences = 76 blocked checks; 0 app-screen captures; 2 actual setup-error screenshots**. See [capture manifest](./screens/step7-captures.json) and [screen notes](./screens/README.md). |
| iOS simulator runtime | **BLOCKED** by missing runtime Privy configuration and a real signed-in wallet/session. No simulator was booted; no native runtime pass is claimed. |

### Live breakdown and limits

| Live file | Passed | Skipped / BLOCKED |
| --- | ---: | ---: |
| `server/src/trade/pipeline.live.test.ts` | 2 | 2 |
| `server/src/venues/perps/perps.live.test.ts` | 8 | 6 |
| `server/src/venues/predict/predict.live.test.ts` | 5 | 9 |
| `server/src/venues/memes/memes.live.test.ts` | 8 | 6 |
| `src/pad/desk.live.test.ts` | 0 | 3 |
| **Total** | **23** | **26** |

These tests hit actual mainnet RPC, venue services and the configured device desk.
The execution-core unsigned simulation passed with `sigVerify:false`, and the
other core check confirmed an existing mainnet signature. Venue transaction
simulation checks remain blocked; an unsigned candidate build is not counted as
a successful venue simulation. Public reads and quotes are not fills.

The skipped cases cover Jupiter xStock quote/sale setup, Phoenix/Jupiter Perps
open/close/TP-SL account requirements, prediction provider buys and owned-position
sell/claim, pm-AMM live-liquid-market/owner requirements, the largest-account RPC
read, Jupiter meme quote and owner-funded meme simulations, and the device desk.
The JSON records each individual check's actual status. The JSON reporter does
not retain console skip reasons, so no newly observed account balance, provider
error or registration state is asserted here. Setup contracts remain documented
in the live tests: `JUPITER_API_KEY`, `XORR_TEST_WALLET`, `PHOENIX_AUTHORITY`,
`JUPPERPS_AUTHORITY`, `PREDICT_TEST_OWNER`, `PMAMM_TEST_OWNER`, `MEMES_RPC`,
`MEMES_TEST_OWNER`, `MEMES_TEST_CURVE`, `XORRPAD_DESK_URL`, `XORRPAD_PAD_TOKEN`.
Wallet/authority variables in these tests are **public addresses**, not keys.

The four default-suite skips are the existing Solana fork-chain tests. No test
or feature was deleted. The v2 live config explicitly selects the five read-only
Solana files. The unrestricted legacy live selection includes older chain and
settlement tests that can send transactions, so it was not run under the v2
no-send/Solana-only hard rules. The normal unit suite still includes all its
existing tests; no existing mocks were expanded and no new API mocks were added.

### Product and 375 px source pass

Agent now has exactly three main cards: **Now** (recorded work, current permission
status, existing hold-to-pause and wallet-signed kill-switch entry), **Strategy**
(a bounded overview, including active/paused/total counts), and **Limits**. Full
strategy management, messages, agent creation/research, limits, risk, permissions
and All tools remain in **Advanced** or their existing routes. Limits no longer
show an expired, revoked or never-granted allowance as spendable. Reads expose
loading/error/retry states; a failed read never becomes idle or zero.

You retains all **11 destinations**, grouped under Wallet, Updates, App and Legal:
wallet/profile, deposit, withdraw, activity, notifications, settings, Device,
All tools, terms, privacy and risk disclosure. Wallet identity comes from the
existing repository; Device retains `/pad` and its BLE/relay/trade-review flows.
XORR Pro remains copy only, with no billing.

The source pass covered Home, every Trade segment, asset page, shared order/Details
sheet, Agent/Advanced, You, All tools and dynamic tool opening. New Trade chips
and segment controls now render at least 44 px high; chips also have a 44 px
minimum width. Home actions/position tiles and tool/search inputs have explicit
44 px minimums. Existing rows are 56 px, close controls 44 px, buttons 46–56 px,
keypad keys 56 px and tab targets 50 px. Long status rows wrap, balances can fit
their line, and price charts measure their available width. Horizontal chip and
position scrollers remain intentional. Root navigation, Agent Advanced and the
shared order modal respect reduced motion; existing loading/selection/hold
controls retain their reduced-motion behavior.

**Runtime overflow, target measurement, scrolling/focus, and reduced-motion
behavior are unverified on all 38 targets because the root provider cannot
mount.** The source fixes and successful exports do not substitute for that
pass. The browser runner records visible-control dimensions, horizontal overflow
and browser animations only when a real screen mounts. Conditional position,
claim and saved-token screens need real session state and manual verification;
the runner reports those as blocked instead of inventing it. No authenticated,
funded, order-review, signing or device-pairing success is claimed.

Reproduce without opening any secret files:

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npm run test:live -- --config vitest.v2-live.config.mts
EXPO_NO_DOTENV=1 npm run typecheck
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npx expo export --platform web --output-dir /tmp/xorr-v2-step7-web
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npx expo export --platform ios --output-dir /tmp/xorr-v2-step7-ios
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
# In another terminal, against that running server:
node scripts/capture-v2-polish.mjs http://localhost:8730
```

Runtime capture uses a fresh browser and requires actual publicly configured
Privy identity and a real authenticated session for protected flows. It never
creates a fake session, intercepts APIs, presses Review/Hold-to-confirm, or
signs/sends a transaction. The runner closes Chromium in `finally`. No secrets or
`.env` files were opened, printed or committed. All started processes were
stopped by PID or exited; no push, deployment or xorrpad repository change.


## Step 8 — XORR Markets / pm-AMM core (2026-11-12)

Detailed implementation, source references and operational limits are in
[XORR-MARKETS.md](./XORR-MARKETS.md), with portable
[results](./step8-test-results.json), [readiness](./step8-readiness.json),
[capture manifest](./screens/step8-captures.json) and
[actual 375 px setup error](./screens/step8-setup-required-375.png).

| Check | This run |
| --- | --- |
| Root unit suite, env-file loading disabled | **2,940 passed, 4 skipped, 0 failed**; 298 selected files. Includes 13 new cases; no new external API mocks. |
| Step 3 prediction live suite | **5 passed, 9 BLOCKED**, 14 checks. Three Jupiter provider feeds read; ten mainnet USDC pm-AMM markets, none tradable. |
| New keeper live suite | **4 passed, 4 BLOCKED**, 8 checks. Real devnet program/mint/genesis, all six Pyth identities, real history scan and mainnet boundary verified. |
| Combined unit + selected prediction live | **2,949 passed, 17 skipped/BLOCKED, 0 failed**, 2,966 disjoint checks. |
| App/server typechecks, changed client lint, Impeccable source detector | **Passed / no findings**. |
| Solana-mainnet web and iOS exports | **Passed**, `/tmp/xorr-v2-step8-web`, `/tmp/xorr-v2-step8-ios`; exports are not simulator runtime. |
| Real browser 375 × 812 | **8 targets BLOCKED before mount**, missing `EXPO_PUBLIC_PRIVY_APP_ID`; zero app-screen captures, one genuine setup screenshot. |
| Keeper operation and unsigned create/resolve simulations | **BLOCKED**, missing creator setup (`XORR_KEEPER_PUBLIC_KEY`) and `PYTH_API_KEY`. No key generated/opened, funding requested, transaction signed/sent or resolution proof invented. |
| Mainnet creator activation / actual economic hedge | **BLOCKED** until Nick funds a creator wallet and explicitly approves. No bypass switch. |
| iOS simulator and signed-in/funded UI | **BLOCKED** by runtime identity/session setup and real matching markets; no simulator boot/signing pass claimed. |

The scanner read five successful signatures with complete history on an actual
non-XORR devnet market. This validates parsing only and is not XORR traction.
XORR-specific totals require the configured dedicated creator and verified XORR
v2 template PDAs. Missing history produces null totals; no DB or journal count
fills the gap. Public evidence includes signed oracle bytes and only publishes
after a matching confirmed creator resolution instruction/current chain winner.
Actual Pyth settlement/publication remains BLOCKED by setup.

SOL/BTC/ETH and initial NVDAx/TSLAx/AAPLx reference coverage each have hourly/daily
templates. Pyth equity-session guards prevent closed-session creation/expiry;
exact expiry observations and non-overlapping confidence bounds are mandatory.
Pyth reference prices are not xStock token prices. Predict leads with labeled
XORR devnet previews; generic pm-AMM and Jupiter events remain. Mainnet open perps
can select a matched payout into the existing wallet-signed order sheet; devnet
is never represented as economic protection. No guaranteed loss coverage.

The read-only XORR market/evidence/stats endpoints are public. Authentication,
current-wallet binding and provider gates remain on hedge selection, wallet
positions and transaction execution. The legacy unit-suite skips remain intact;
no feature or test was deleted. Task-started processes exited or were stopped by
PID; browser closed in `finally`. No secrets or `.env` files were opened/printed,
no push/deployment occurred, and xorrpad was not modified.


## Step 9: all perps venues

Research and source links: [VENUES.md](./VENUES.md). All nine spec venues audited;
seven public mainnet interfaces registered. Flash is wound down and Percolator
has not opened the named deployment for public mainnet trading.

| Check | Measured result |
| --- | --- |
| Root `XORR_TEST_NO_ENV_FILE=1 npm test` | **2,945 passed, 4 skipped**, 298 passed files + 1 skipped file. No external API mocks added. |
| Final app and server typechecks, environment-file loading disabled | **Passed** both. |
| Solana-mainnet web and iOS exports | **Passed**, `/tmp/xorr-v2-step9-export`. Bundle exports are not simulator runtime. |
| Perps verification config (56 checks, including offline boundaries) | Last complete run: **39 passed, 16 BLOCKED/skipped, 1 failed**. The failure was public RPC **HTTP 429 fetching Phoenix's recent blockhash**, not a passing simulation. Real live subset: 26 passed, 16 blocked, 1 failed; offline subset: 13 passed. |
| Isolated failed Phoenix candidate check | **1 passed**, 13 other tests filtered out. Same real mainnet unsigned build, no retries or upstream substitution. This does not relabel the earlier full run green. |
| New all-venue live file | Last complete run **19 passed, 10 BLOCKED** of 29. Discovery counts: Phoenix 109, Jupiter 3, Pacifica 78 perpetuals, Adrena 8, Velocity 5, Bullet 16 trading perpetuals, Bulk 22. |
| Quotes / routing | Both sides at $30 sizing × 2 quoted live on Phoenix, Jupiter, Pacifica, Velocity, Bullet and Bulk. All seven alternatives serialized and best effective entry checked. Adrena quote blocked by stale cached oracle; unpriced crypto-long collateral conversion excluded from ranking. |
| Unsigned payloads and funded simulations | Pacifica/Bullet/Bulk unsigned message construction verified; Solana transaction simulation unsupported, funded signature/submission **BLOCKED/untested**. Phoenix/Jupiter/Velocity need initialized/funded owner/positions; Adrena also needs fresh oracle data. No keys generated, signatures requested, transactions submitted or fake fills claimed. |
| 375px exported web capture | App fails before mount: **Setup required: EXPO_PUBLIC_PRIVY_APP_ID**, observed via browser page error. Four intended screen/interaction targets **BLOCKED**; 0 app-screen captures. [Manifest](./screens/step9-captures.json), [actual blank runtime capture](./screens/step9-runtime-blocked-375.png). |
| iOS simulator | **BLOCKED** by missing runtime identity configuration and a real signed-in/funded wallet/session. No simulator runtime pass claimed. |
| UI mechanical detector | No findings on changed UI targets; visual review remains blocked before mount. |

The repeated full live-suite attempts stopped once their different failures were
identified (old two-venue assertion, an intermediate syntax error, a wrong-cwd
invocation, then RPC throttling). Verification switched to the single failing
Phoenix candidate test, which passed. Test expectations were expanded to seven
venues without removing existing tests. Blocked venue-message simulation is not
counted as a successful mainnet transaction simulation.

`bulk-keychain` 0.1.32 uses a native runtime dependency and has a malformed
published TypeScript declaration (`delete` parameter). XORR loads only its
external-wallet preparation function through a narrowly typed require; the live
unsigned payload build passed on this host. A deployment-platform native-binary
check remains part of future deployment review. No deployment/push occurred.

No secret/env files were loaded by these commands. Capture tooling serves only
the real exported artifact on port 8730, adds no fabricated session/API responses,
and closes browser/listener in finally. No task server or simulator remains.

## Step 9b: funded mainnet simulation, every venue (2026-11-13)

**No funds moved.** Nothing was signed, sent or submitted. Each account below is a real,
already-funded public mainnet account, discovered at run time:

| Venue | Where the account came from |
| --- | --- |
| Phoenix | Phoenix's public fills API, then fee payers |
| Jupiter | Recent program signers |
| GMTrade, Adrena | Scans of `Position` accounts |
| Velocity | DLOB top makers |
| Pacifica | Leaderboard |
| Bullet | Vault directory |

Builds go through the adapters, which simulate twice through the shared pipeline. The
returned bytes were then replayed independently with
`simulateTransaction(sigVerify:false, replaceRecentBlockhash:true)`:

- through the app's mainnet relay (`EXPO_PUBLIC_SOLANA_RPC`, loaded by variable name);
- with program scans on public mainnet RPC (the relay carries no `getProgramAccounts`);
- with `VELOCITY_RPC` on public mainnet RPC.

File: `server/src/venues/perps/funded-simulation.live.test.ts`.

Final complete run of the file (2026-11-13): **5 passed, 3 BLOCKED**. The blocked three are Adrena's oracle, Bulk's missing public account, and no Phoenix trader holding wallet USDC at that moment for the deposit build. An earlier full run in the same session passed that deposit. Throttled public-RPC reads and `BlockhashNotFound` from load-balanced public nodes are retried by the test only.

| Venue | Account (public), final run | Open | Close | TP/SL | Programs / log summary |
| --- | --- | --- | --- | --- | --- |
| Phoenix | `BdHBxJ…N38BBA` (SOL long, sub 0) | **PASS** 500,401 CU | **PASS** 481,520 CU (reduce-only) | **PASS** 29,151 CU | Phoenix `EtrnLz…` (its logs carry no instruction names) |
| Jupiter Perps | open `BvVeWc…Jj3HjU`; position `H4U7iU…nommfqU` SOL long | **PASS** 238,294 CU, co-signed | **PASS** 286,907 CU | **PASS** 242,000 CU | `InstantIncreasePositionPreSwap`, `InstantIncreasePosition` / `UpdateManyWithPythLazer`, `VerifyMessage`, `InstantDecreasePosition2`, `SwapWithTokenLedger` / `InstantCreateTpsl` ×2; Doves oracle `DoVEsk…` |
| GMTrade (new) | `BvVeWc…Jj3HjU`; position SOL/USD[USDC-USDC] short `8rPKnp…ibnxNj` | **PASS** 132,394 CU | **PASS** 106,413 CU | **PASS** 156,315 CU | `PrepareUser`, `PreparePosition`, `CreateOrderV2` (TP/SL: two `CreateOrderV2`) |
| Velocity | `9dj2F5…sCVcTwh` (SOL long) | **PASS** 92,776 CU | **PASS** 90,642 CU | **PASS** 65,537 CU | `PlaceAndTakePerpOrder` / `PlacePerpOrder` ×2 |
| Adrena | `DjdY83…ZKA4Ga` (SOL short) | **BLOCKED** | **BLOCKED** | **BLOCKED** | Oracle cache last updated 2026-10-23T10:26:43Z; venue winding down (VENUES.md) |

| Onboarding build | Account | Result |
| --- | --- | --- |
| Phoenix registration (venue co-signed, one Phoenix co-signer) | `BvVeWc…Jj3HjU` (unregistered) | **PASS** 24,695 CU |
| Phoenix USDC deposit (Ember conversion + `depositFunds`) | `DuyJff…oH8vU74` (earlier full run) | **PASS** 26,192 CU; BLOCKED in the final run (no registered trader held 5 USDC then) |
| Velocity deposit (existing user) | `2o9a3H…eAAar` | **PASS** 36,295 CU (`Deposit`) |
| Velocity initialize + deposit (new wallet) | `4X1i2F…L1gJ` | **PASS** 59,748 CU (`InitializeSignedMsgUserOrders`, `InitializeUserStats`, `InitializeUser`, `Deposit`) |

### Message venues

No transaction simulation exists for these venues, and their submit endpoints were never called.

- **Pacifica.** GET reads of leaderboard account `9GN1Gz…AxUh` (balance and two positions) passed.
  - The open and reduce-only close payloads match the documented `create_market_order` schema: `slippage_percent` as a string, a UUID `client_order_id`, and a sorted message of `data, expiry_window, timestamp, type`.
  - The documented signing example's sorted-JSON rule is a unit vector (`message-vectors.test.ts`).
  - **Fixed:** a real cross position reports a negative liquidation price, which used to throw the whole positions read. It is now `null`.
- **Bullet.** The account read (`/fapi/v3/account`) and positions for vault leader `6hFLQE…UxTT` passed, and the open payload built.
  - **Fixed:** an address with no Bullet account (HTTP 404) now reads as no positions instead of an error.
- **Bulk.** `bulk-keychain` bytes are checked against the docs' wincode reference. All documented fields match in order. The extra fields are exactly the documented 4 Oct 2026 upgrade's two (a leading u32 tag 12 and a `None` slippage byte), pinned in a unit test.
  - An address without an account reads as not found, never as a fake account.
  - **Fixed:** that HTTP 404 used to throw the positions read.
  - **BLOCKED:** no public Bulk account address is published, so close/TP-SL on a real account and a real balance read are untested.

### Fixed by this pass

- **Jupiter `/v2`.** Its transactions require a Jupiter keeper co-signer and arrive partly signed. The old single-signer check rejected every Jupiter build ("only the owner as signer").
  - They now go through a venue co-signed transport. The exact bytes are simulated, and the programs are fail-closed (PERPH, Doves oracle, Ed25519, Token, ATA, System, ComputeBudget).
  - The wallet signs unchanged and `/trade/cosigned/send` relays to Jupiter's documented `transaction/execute`. That relay is never called in tests.
- **Velocity.** A built open failed its own replay: it ran out of compute because matching consumed more than the first simulation. Place-and-take now uses a 2.5× compute margin (unit-tested).
- **Velocity onboarding.** Depositing for an existing user needed the user loaded first.

### Counts

| Run | Result |
| --- | --- |
| `funded-simulation.live.test.ts`, final run | **5 passed, 3 BLOCKED**, 0 failed. |
| Whole perps config with `LIVE=1` (10 files, before the final funded run) | **58 passed, 19 BLOCKED/skipped, 0 failed**. The pre-existing `*_AUTHORITY` probes in `perps.live`/`all-venues.live` stay BLOCKED by design: their probe wallet is unfunded, and funded coverage now lives in the funded file. |
| Offline perps tests | **22 passed**, including the new `gmtrade.test.ts`, `cosigned-orders.test.ts` and `message-vectors.test.ts`. |
| Server default suite (`--exclude **/*.live.test.ts`, `XORR_CHAIN=solana-localnet`) | 1,485 passed, 106 failed, 4 skipped. The **same 106 failures in the same 19 files on clean HEAD** (1,475 passed): Base/faucet/executor tests that need another chain configuration. None in perps or trade. |
| `npm run typecheck` | Passed. |

### What still blocks a real funded trade

| Venue | Blocker |
| --- | --- |
| Phoenix | A wallet registered through the co-signed flow, **activated** (Phoenix is gated: invite or referral in its app) and funded. |
| Jupiter, GMTrade | Only wallet USDC and SOL. GMTrade fills need keeper execution; Jupiter needs its execute endpoint. |
| Velocity | USDT deposited (buildable). |
| Pacifica, Bulk, Bullet | A deposit through the venue's app; Bullet also needs an invite. |
| Adrena | Its oracle. It is winding down. |

## Step 10 — hackathon pack and public pm-AMM traction (2026-11-12)

Implementation: `4cf58ab..79a07d5`. Submission documents: `79a07d5..23858f5`.
All are local November 12 changes; **the official event build-window start and
existing-project eligibility are unverified**. No event-window eligibility is
claimed. See [submission and full provenance](../hackathon/SUBMISSION.md),
[mechanism rationale](../hackathon/WHY-PM-AMM.md), and
[timed demos](../hackathon/DEMO-SCRIPT.md).

| Check | Measured outcome |
| --- | --- |
| Root unit suite with env-file loading disabled | **2,948 passed, 4 skipped, 0 failed**; 299 passed files + 1 skipped file. Includes 3 new public-proof boundary/decimal-format cases. |
| Focused post-accessibility-fix checks | **36 passed**, 4 files; subset of the root suite, not additional coverage to add to its total. |
| Actual-chain keeper live suite | **4 passed, 6 BLOCKED/skipped, 0 failed**, 10 checks. Real devnet genesis/program/collateral, six Pyth identities, non-XORR history parsing/sample-signature shape and mainnet boundary passed. XORR-specific stats on both clusters, dedicated-creator discovery, signed exact-time price access and unsigned create/resolve simulations remain setup-blocked. |
| App/server typechecks | **Passed** with env-file loading disabled. |
| Changed client ESLint / formatting / diff whitespace | **Passed**. Existing tests and features retained. |
| Mechanical UI detector | **No findings** on new routes and stats entry point. Final separate review caught and resolved a missing web `aria-selected` mapping. |
| Solana web and iOS bundle exports | **Passed**, `/tmp/xorr-v2-step10-web` and `/tmp/xorr-v2-step10-ios`. Final web artifact verified to target the local real read-only handler on port 8731; bundle exports are not native simulator runtime. |
| Public runtime / route alias | **6 real captures**: mainnet, devnet and `/predict/stats` alias at **375 × 812** and **1280 × 812**. Both routes mount without Privy identity/session. Real GETs reach the production stats handler and return actual creator-setup errors. No API interceptions, response fixtures, fabricated sessions or totals. |
| Refresh / network selection / accessibility | Every captured route issues a real refresh request; no authorization header is sent. Both widths verify selected mainnet `aria-selected=true`, devnet `false` after a real tab switch. Visible controls are at least 44 px; no horizontal overflow or browser page errors. |
| Finish review | **ship, scoped only to these six web setup-required states**. No populated, empty or incomplete-history screen was fabricated for visual QA. Their rendering, actual XORR economic traction, return-to-trading navigation and iOS native runtime remain unverified. |
| Simulator / funded lifecycle / hardware | **Not verified**. This checkout has no prepared native iOS project/build and no simulator booted; no native runtime pass is inferred from export. Trading still needs real runtime identity and funded state. Creator/oracle setup blocks an XORR lifecycle; mainnet market creation still requires Nick’s approval and funding. Physical pairing/signing was not exercised. |

Portable results: [summary](./step10-results.json),
[actual-chain test report](./step10-live-results.json),
[capture manifest](./screens/step10-captures.json),
[public-page behavior and review scope](./PUBLIC-STATS.md).

The stats scanner retains creator/PDA/collateral attribution, transaction
deduplication, actual SPL creator-fee transfers and unavailable totals when
creation proof/history is missing. Added public proof metadata includes creator,
program, mint, confirmed commitment, explicit discovery scope and up to 20 real
successful-signature Explorer links. Deallocated market accounts are not indexed;
these are not guaranteed lifetime or event-window totals. Self-trades are included;
unique signer wallets are not proof of unique people or organic acquisition.

The first unit run caught repository-rule violations in the new transport
location, route catalog and alias shell. Those were fixed to comply with the
existing architecture; no tests were removed or weakened. A first cached web
export did not inline the explicitly exported API URL. A clean export fixed it,
and the artifact was checked before successful runtime captures. Early browser
attempts are not counted as passing checks. Apparent missing regions in repeated
image previews were independently checked against the actual PNG pixels and
identical alias files; the final files are complete.

Reproduce without reading secrets or loading env files:

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
EXPO_NO_DOTENV=1 npm run typecheck
EXPO_NO_DOTENV=1 npm run typecheck --prefix server
cd server
LIVE=1 npx vitest run --config vitest.predict.config.ts src/venues/predict/xorr.live.test.ts
cd ..
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet EXPO_PUBLIC_API_URL=http://127.0.0.1:8731 npx expo export --clear --platform web --output-dir /tmp/xorr-v2-step10-web
node scripts/capture-v2-stats.mjs /tmp/xorr-v2-step10-web
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npx expo export --platform ios --output-dir /tmp/xorr-v2-step10-ios
```

The capture runner temporarily serves the real exported app on 8730 and only the
production public stats handler on 8731. The full authenticated executor is not
replaced or reconfigured. The harness closes its browser/listener and terminates
its exact API child PID in `finally`; no task listeners or simulator were left
running. No keys generated, wallet funds moved, transactions signed/sent,
secrets/env files opened/printed/committed, features/tests deleted, xorrpad files
changed, pushes or deployments occurred.


## Step 11 — final polish (2026-11-12)

Work stayed on local `xorr-v2`; no push or deployment. Read the November 12
update before making changes. **This is not a completed authenticated visual
sign-off:** no public Privy app ID or real signed-in session was supplied.
Home, Trade, Agent, You, and the Stocks/Perps/Predict/Memes asset/order/Details
paths remain **BLOCKED**. No authentication bypass, fixture session, fake market,
position, price, fill or external API mock was introduced.

| Check | Actual final result |
| --- | --- |
| Root `npm test -- --maxWorkers=1` with env-file loading disabled | **2,948 passed, 4 skipped, 0 failed**; **299 passed files + 1 wholly skipped file**. Existing tests retained. |
| V2 real live checks, two complementary RPC runs | **45 passed, 43 BLOCKED/skipped, 0 failed; 88 distinct checks in 7 files**. Counts exclude repeated attempts and all unit tests. |
| App and server typechecks | **Passed**. |
| Changed client ESLint, capture-script formatting, diff whitespace | **Passed**. Mechanical UI detector: **no findings**; this does not prove authenticated UI quality. |
| Expo web on port 8730 | **Ran**. New explicit setup screen replaces the root crash/blank screen without mounting authenticated children. |
| iOS simulator build | **Passed** using Xcode 26.5 / iOS 26.5 and the current generated native project. A real app was installed and launched; this is additional to previous bundle exports. |
| Web setup states at 375 × 812 | **2 new captures**, normal/reduced motion; **0 measured horizontal overflow**, 0 running browser animations. There are no app action targets on this configuration screen. **76 authenticated/conditional checks remain BLOCKED** (38 targets × 2 motion preferences). |
| Existing screenshot refresh | **All 12 existing PNGs retaken**: six setup-blocker images and six public stats views at 375/1280 × 812. Identical public error-state PNG bytes can remain unchanged in Git; their refreshed request/audit manifest records this run. |
| Public stats interaction | **6 captures, 0 failures**, real production read-only handler on 8731. Refresh, cluster switching, accessible selection, 44 px minimum visible controls, no auth headers and no horizontal overflow passed. Current creator setup errors remain visible; populated/empty economic activity is unverified. |
| Native visual scope | Real missing-sign-in-setup state on iPhone SE (3rd generation), **375 × 667 points**. Authenticated tabs, sheets, keyboard behavior, fills and native position/claim states remain unverified. |

Source fixes preserve the existing tokens, fonts and features: wrap long fee and
raw-unit summaries; keep the order-sheet Close control outside its scroll area;
respect the bottom safe area and iOS keyboard; explain invalid amounts, slippage
and trigger prices beside the disabled review action; keep full prediction
questions in the scrollable content; shorten the eligibility action without
changing its acceptance logic; and prevent failed position reads from also
claiming that there are no positions. These order/position changes have source,
type and lint verification only, because their real authenticated path is blocked.

### Live counts and provider limitations

| File / surface | Passed | BLOCKED/skipped |
| --- | ---: | ---: |
| Execution core / xStocks quote and simulation gates | 2 | 2 |
| All seven integrated perps venues | 18 | 11 |
| Phoenix / Jupiter Perps detailed checks | 8 | 6 |
| Jupiter predictions / pm-AMM | 5 | 9 |
| XORR keeper / actual chain evidence | 4 | 6 |
| Memecoin feeds / safety / Pump | 8 | 6 |
| Real xorrpad desk | 0 | 3 |
| **Distinct total** | **45** | **43** |

No private keys are read; builds remain unsigned and simulations use
`sigVerify:false`. No test sends a transaction or signs a venue message.
Missing API credentials, funded public owners, registered venue accounts,
tradable liquid pm-AMM markets, creator/oracle setup and a running hardware desk
remain explicit blockers, not successful executions. The desk probe uses 8749
for this task; no xorrpad repository was changed or backend started.

Earlier attempts are retained in [step11-results.json](./step11-results.json).
The concurrent native-build unit run had **2,943 passed / 5 failed / 4 skipped**
(timeouts and subsequent assertions); the unchanged serial full rerun above
passed. A default-RPC 88-check live run had **45 passed / 1 failed / 42 skipped**
(`BlockhashNotFound`); an isolated repeat had **0 passed / 2 failed / 2 skipped**.
PublicNode passed the execution core but rejects indexed pm-AMM reads without a
personal token: applying it globally produced **39 passed / 6 failed / 43
skipped**. A later default venue-only run hit a real RPC 429 on the Pump quote
(**42 passed / 1 failed / 41 skipped**). Final verification uses PublicNode for
execution-core simulation and memecoins, and the original public RPC for indexed
pm-AMM reads. Assertions and test timeouts were not weakened. Final counts above
combine exactly one successful execution-core run and one successful 84-check
venue/hardware run; retries are not added to coverage.

Reproduce final tests without reading/loading secret files:

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=1
EXPO_NO_DOTENV=1 npm run typecheck
EXPO_NO_DOTENV=1 npm run typecheck --prefix server
LIVE=1 XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null SOLANA_RPC_URL=https://solana-rpc.publicnode.com npx vitest run --config vitest.v2-live.config.mts server/src/trade/pipeline.live.test.ts
LIVE=1 XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null MEMES_RPC=https://solana-rpc.publicnode.com XORRPAD_DESK_URL=http://127.0.0.1:8749 npx vitest run --config vitest.v2-live.config.mts --exclude server/src/trade/pipeline.live.test.ts
```

For web, run Expo with `EXPO_NO_DOTENV=1`,
`EXPO_PUBLIC_XORR_CHAIN=solana-mainnet`,
`EXPO_PUBLIC_API_URL=http://localhost:8731`,
`EXPO_PACKAGER_PROXY_URL=http://localhost:8730`, and
`CI=1 npx expo start --web --dev-client --localhost --port 8730`. Then:

```sh
node scripts/capture-v2-polish.mjs http://localhost:8730 step11
node scripts/refresh-v2-setup-screens.mjs http://localhost:8730
node scripts/capture-v2-stats.mjs http://localhost:8730
```

The stats runner starts only the production public read-only handler and stops
its exact child PID in `finally`. It accepts both local hostnames for this
preview only. The capture runner now waits for actual root mount/fonts, avoiding
false screenshots of an empty startup frame. See [screen evidence](./screens/README.md)
and the refreshed manifests. Simulator startup uses Expo's supported
`--initialUrl` launch argument; development-menu onboarding flags affect only the
SDK's developer overlay, never app authentication or market data.


Native reproduction: generate iOS with `EXPO_NO_DOTENV=1 npx expo prebuild
--platform ios`, then build the generated `ios/xorr.xcworkspace`, scheme `xorr`,
Debug / `iphonesimulator`, destination the 375-point SE simulator, using
`CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO`.
This uses simulator ad-hoc signing and no certificate/private key. The first
unsigned build ran but produced Expo's notification-keychain error toast;
ad-hoc signing removed the visible toast on the final launch. Push registration
is still unverified. Native raw evidence is **750 × 1334**, with a **375 × 667**
half-size export; see [native manifest](./screens/step11-native.json). The iPhone
13 mini probe was shut down after its profile showed 360 logical points; native
375-point evidence uses the SE instead. Expo Go SDK 58 was incompatible with this
SDK 57 project, so the actual current native project was built rather than
upgrading the product or claiming Go success.


Cleanup verified: the task's Expo/app PIDs were terminated, the three task-booted
simulators were shut down, and no listeners remain on 8730–8749. Build/test
processes and capture browsers exited. Generated native build output is ignored;
no source outside XORR was changed. No secrets or secret files were opened,
printed or committed; no wallet funds moved, transaction signed/sent, test or
feature deleted, push or deployment performed.

## Step 12 — prediction venues: World and Triad (2026-11-14)

Venue survey and evidence: [PREDICT-VENUES.md](./PREDICT-VENUES.md). New adapters:
`server/src/venues/predict/world.ts` (read-only) and `triad.ts` (pinned SDK
`@triadxyz/triad-protocol` 4.4.4). **No funds moved.** Nothing was signed, sent or submitted;
no venue submit endpoint exists in these adapters. Funded owners are real public mainnet
accounts found at run time (Triad order/predictor scans and wallet balances; World recent
fills). Every built transaction was replayed independently with
`simulateTransaction(sigVerify:false, replaceRecentBlockhash:true)` on public mainnet RPC,
after the adapter's own two simulations in the shared pipeline.

| Venue | Build | Account (public) | Result |
| --- | --- | --- | --- |
| Triad | Sell 0.016622 YES shares, market `531797401224152` | `32QZWX…Ufwh` | **PASS** 13,133 CU (`MarketAskOrder`) |
| Triad | Buy 1 USDC YES, market `2993`, Triad balance 0.991819 so the shortfall is deposited | `4XaqoY…LbsLf` | **PASS** 45,046 CU (`Deposit`, `MarketBidOrder`) |
| Triad | Buy 0.5 USDC YES, market `3133`, from the Triad balance (adapter run) | `HHga7e…dje4h` | **PASS** 29,290 CU |
| Triad | Sell 5 YES shares, market `2687` (adapter run) | `Gdmd1M…DrAq` | **PASS** 13,132 CU |
| Triad | Claim (`payoutOrder`) | — | **BLOCKED**: 186 resolved markets allow payout, but no open winning customer-7 order remains to claim |
| World | Buy / sell / claim | — | **BLOCKED** by design: fills need World's co-signer `LanderCPY8…`; no public order API; World redeems winners itself. Routes answer 409 with that text |
| World | Positions read | `u9qXgB…FPt` (170.66728 "Alexander Albon wins DC26") | **PASS** |

Adapter behaviours the live runs found and fixed before commit: holders without SOL failed
only inside simulation (`AccountNotFound`), so builds now refuse with
`Setup required: TRIAD_TEST_OWNER needs at least 0.002 SOL`; a buy whose wallet lacks USDC for
the deposit failed with Anchor 3012, so it now names the shortfall; a buy larger than the book
used to fill partly, so partial fills are refused with the fillable size; Triad's linked
(mirrored) bids are skipped, as the SDK does; World's event markets share one CASH vault, so
`event` is the vault owner and `lockedCash` is per event.

### Counts

| Run | Result |
| --- | --- |
| `vitest.predict.config.ts`, offline (`XORR_CHAIN=solana-localnet`, no env file) | **36 passed**, 35 live skipped, 0 failed (new: `triad.test.ts` 5, `world.test.ts` 6, 2 route tests) |
| `triad.live.test.ts` | **5 passed, 1 BLOCKED** (claim) |
| `world.live.test.ts` | **6 passed** (program liveness, ranked markets, detail + event, positions, 409 blockers, `/predict/markets`) |
| Whole predict config with `LIVE=1` (8 files, public mainnet RPC) | **56 passed, 16 skipped**, 0 failed. Skips are the BLOCKED cases: Triad claim, plus the pre-existing Jupiter/pm-AMM/keeper setup blockers. Live tests back off on public-RPC HTTP 429 |
| `npm run typecheck` | Passes for every predict file. One error remains in `src/routes/market-windows.ts` (TS7022), a file this step does not touch |

### What still blocks a real funded trade

| Venue | Blocker |
| --- | --- |
| Triad | Only a wallet with SOL and USDC (or a Triad balance) and the user's signature. Books are thin: orders above the resting size are refused. |
| World | A public World order API or user-only fill instruction. World's fills are co-signed by World; none exists for integrators today. |

## December 3 local stack

`cd server && npm run test:migrations` passed both PostgreSQL tests, including concurrent migrators against a fresh database, a repeat run and the checks for `strategies.chain` and `price_observations`. An API process booted with `XORR_CHAIN=solana-mainnet ALLOW_MAINNET=yes XORR_JUDGE_MODE=1 XORR_ROLE=api`, answered `/livez` and refused `POST /trade/prepare` with HTTP 503 and `Setup required: XORR_KEY_DELEGATE`. Use the usual Privy configuration and a migrated database. A second localnet API accepted a fresh developer bearer at `POST /wallet/connect` with its Solana RPC pointed at an unused loopback port.
