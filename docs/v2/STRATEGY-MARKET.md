# XORR Strategy Market (server, 2026-11-18)

People and their agents **make** trading strategies, **prove** them on a sealed forward record, and **sell** or **hire** them.
trader.dev ranks backtests, and a leaderboard of 1.4M backtests mostly rewards overfitting. Here a listing sells on two
things: an honest luck score and a forward record that cannot be edited after the fact.

Code: `server/src/strategy-market/`. Migration: `server/src/db/migrations/20261118T070836-strategy-market.sql`.
Seeds: `server/scripts/seed-strategies.ts`. Fixtures: `server/scripts/fetch-strategy-fixtures.ts`.

## 1. Make

### The rules format (`rules.ts`)

```jsonc
{
  "version": 1,
  "instrument": { "kind": "xstock", "symbol": "NVDAx" }        // or { "kind": "sol" }
                                                              // or { "kind": "perp", "market": "SOL", "venue": "phoenix" }
  "timeframe": "1h" | "4h" | "1d",
  "entry": { "all": [ /* 1 to 5 conditions, all must hold on the same CLOSED bar */ ] },
  "side": "long" | "short",            // short only on a perp
  "sizePct": 1..100,                   // margin per entry, % of the budget
  "leverage": 1..100,                  // 1 on spot; on a perp, capped by the venue's live maximum
  "exits": { "takeProfitPct"?, "stopPct"?, "trailingPct"?, "timeStopBars"? }   // at least one
}
```

There are six kinds of condition:

- `ma_cross`: the fast SMA or EMA crosses the slow one on this bar.
- `price_vs_ma`: the close is above or below an MA.
- `rsi`: Wilder's RSI is above or below a level.
- `pct_move`: price moved at least or at most X% over N bars.
- `breakout`: the close breaks the N-bar high or low, with this bar excluded.
- `funding` (perps only): the bar's average hourly funding is positive, negative, above or below a rate, in percent per hour.

The schema refuses the following: a short or leverage on spot, a funding condition on spot, a fast MA that is not faster
than the slow one, no exits, a stop past the liquidation line, and unknown fields.

Perps are **Phoenix only**. Phoenix is the one venue of the eight that publishes candle and funding-rate history. A
strategy whose backtest read one venue's prices while its forward record read another's would not be one strategy.

### Language to rules (`compose.ts`)

`POST /strategies/compose { prompt }` works like this:

1. The rules schema is sent to Anthropic as a tool's JSON schema. The key is `ANTHROPIC_API_KEY`, read by name. The model
   comes from `XORR_COMPOSE_MODEL`, then `XORR_ANTHROPIC_MODEL`, and defaults to `claude-haiku-5-5`.
2. The answer is parsed with the same zod schema every route uses, and gets one repair turn that names the problems.
3. The one-line summary is computed from the parsed rules. It is not the model's prose.
4. A `cannot_express` tool lets the model say an idea does not fit the format.

Without a key the route returns `503 Setup required`. Nothing it returns is executed. The result is a draft.

### The backtester (`candles.ts`, `engine.ts`, `backtest.ts`)

**Real candles only.** Only closed bars are used. Nothing is interpolated or borrowed from another instrument.

| Instrument | Source |
|---|---|
| xStock | The deepest `<symbol>/USDC` pool on GeckoTerminal (OHLCV, day / 4h / 1h). `market/history.ts` finds the pool. |
| SOL, daily | `history()` in `backtest/engine.ts`: CoinGecko daily closes. These are close-only, so stops are checked at closes, and the report says so. |
| SOL, intraday | The deepest SOL/USDC pool on GeckoTerminal. |
| Phoenix perp | Phoenix's exchange candles (`/v1/candles/:market`) and hourly funding (`/v1/funding/:market/rates`). Phoenix's flat filler before the first trade is dropped. |

A series that cannot be read, or that has fewer than 120 bars (plus the indicators' warm-up), is refused with the reason
(`422 series_unavailable`).

**How a bar is read:**

- An entry is decided on bar i's close and fills at that close plus slippage.
- Exits are checked inside each later bar in a fixed order:
  1. A gap through the stop fills at the open.
  2. Liquidation.
  3. The stop.
  4. The trailing stop, which trails the best price before this bar.
  5. The take-profit.
  6. The time stop, at the close.
- When one bar touches both the stop and the target, the stop counts first.
- There is no re-entry on the bar that exited.
- An open position at the end is marked at the last close and is not counted as a trade.

**Costs, on every fill. Each report lists them under `costs.assumptions`:**

| | Spot (xStock, SOL) | Phoenix perp |
|---|---|---|
| Fee | 0.10% of notional, each side (the order ticket's fee) | Phoenix's live taker fee (0.035% on 2026-11-18), each side |
| Slippage | 0.05%, each side, against the trader | 0.05%, each side |
| Funding | none | Every hour held, at the venue's published rate on the notional. Longs pay a positive rate. |
| Liquidation | none | The whole margin is lost when the adverse move reaches 90% of 100/leverage %, which assumes a 10% maintenance margin. |

**Metrics:** total return, CAGR, Sharpe and Sortino (annualised, risk-free rate 0, 24/7 bars per year), max drawdown,
win rate, closed trades, exposure, and an equity curve of about 120 points. Each backtest starts from a notional 10,000
USDC.

## 2. The honest luck score (`luck.ts`, `stats.ts`)

```ts
luck: { variantsTried, deflatedSharpe, luckBenchmarkSharpe, oosReturn, verdict, why }
```

- **Walk-forward.** A sweep of at most 3 knobs, each at 0.75×, 1× and 1.25× (up to 27 variants), is tuned on the
  **first 70% of bars only**, by per-period Sharpe. The chosen variant is then run on the **last 30%**, which no choice
  was made on. That out-of-sample return is `oosReturn`. The author's own rules on the last 30% are reported beside it.
- **`variantsTried`** counts the distinct rule sets tried. It includes the rule sets every author produced in this
  strategy's lineage, so a fork inherits its parent's search. It also includes every rule set this author produced on
  the same instrument and timeframe in any lineage, so a fresh lineage does not reset the count. Every compose,
  backtest and fork call is recorded in `strategy_variants`. Re-running identical rules is not a new trial. Listing
  recomputes the score with the count at that moment.
- **Deflated Sharpe Ratio** (Bailey & López de Prado, 2014). The DSR is `PSR(SR₀)`, where `SR₀` is the Sharpe the best
  of N worthless trials would show by luck:

  ```
  SR₀ = √V · ((1−γ) Φ⁻¹(1 − 1/N) + γ Φ⁻¹(1 − 1/(N·e)))
  PSR(SR₀) = Φ( (SR − SR₀) · √(T−1) / √(1 − γ₃·SR + (γ₄−1)/4 · SR²) )
  ```

  - `SR` is per period. `T` is the number of bar returns. `γ₃` is skewness and `γ₄` is non-excess kurtosis.
  - `γ` is the Euler–Mascheroni constant. With N = 1 there is no selection, so `SR₀ = 0`.
  - `V` is the sample variance of the recorded variants' Sharpe ratios. It is never less than the estimator's own
    variance (Bailey & López de Prado 2012, eq. 3).
  - `stats.test.ts` reproduces the paper's worked example: SR₀ = 0.1132 and DSR = 0.9004. The test uses an annual SR of
    2.5, T = 1250, skew −3, kurtosis 10, N = 100 and V = 0.5.
  - Φ uses Cody's erfc. Φ⁻¹ uses Acklam's algorithm plus a Halley step. Both are accurate to 1e-12 against tabulated
    values.

**Verdict thresholds** (`THRESHOLDS`, tested in `luck.test.ts`):

| Verdict | When |
|---|---|
| `robust` | DSR ≥ 0.95, an out-of-sample return above 0, and ≥ 10 closed trades |
| `likely luck` | DSR < 0.50, or fewer than 5 closed trades, or an out-of-sample return ≤ 0 with DSR < 0.80 |
| `fragile` | everything in between |

## 3. Prove: the sealed forward record

**Sealed rules.** A strategy is listed sealed by default:

- The rules, summary, prompt, backtest trades and tuned parameters reach a response only through `store.view()`.
- `view()` includes them only for the author, or for everyone once the author lists the strategy with `sealed: false`.
- The salt is never returned.
- Another person's draft reads as `404`. A sealed strategy cannot be forked or built on by anyone else (`403 sealed`).
- Once a strategy has been listed, its rules are fixed. A change is a fork (`409 listed_rules_are_fixed`).

**The commitment.** Listing publishes `rulesCommitment = sha256(salt + ":" + canonicalJSON(rules))` in the first signal.
The author can later reveal the rules and the salt, and anyone can check them against the chain.

**The live run** (`forward.ts`). This runs in the scheduler tick, so it is leader-only (`executor/leader.ts`). Each tick,
for each listed strategy:

1. Read the live price from the source that would fill it: Jupiter for an xStock, `priceOf('SOL')` for SOL, and
   Phoenix's mark for a perp.
2. With a position open, check the stop, target, trailing stop and liquidation line against that price. This is the
   same `exitCheck` the backtest uses.
3. When a new bar closes, evaluate the entry rules on the real candles with the same `entrySignal`, or count the bar
   toward the time stop.

The first pass after listing only records the latest bar, so the record starts with the first bar that closes after
listing. A source that does not answer is saved as `forward_state.lastError` and shown on the listing.

**The hash chain** (`chain.ts`, table `strategy_signals`):

```
genesis = sha256("xorr-strategy-market:genesis:" + id)
hash    = sha256(canonicalJSON([prevHash, body]))
```

- There are four kinds of signal: `listed`, `entry`, `exit` and `unlisted`.
- An entry or exit carries the live price and its source, the side, the size and leverage, and the bar.
- An exit also carries the trade's gross, fee, funding and net return on margin, computed with the backtest's costs.
- The table is append-only by trigger. Only a maintenance session that sets `xorr.allow_signal_delete = 'on'` (the live
  tests' cleanup) may delete.

**Anchoring** (`anchor.ts`):

- The existing audit anchor (`audit/anchor.ts`) writes to an EVM anchor contract on Base and is off on a Solana
  executor.
- The Strategy Market keeps its discipline: publish on a cadence (`STRATEGY_ANCHOR_EVERY_MS`, default 1 hour), from the
  leader's sweep only, skip an unchanged head, and compare against the local chain.
- It publishes on the executor's own Solana cluster as an **SPL Memo** `xorr-strategy-market:v1:<id>:<seq>:<head>`. The
  memo is signed by the delegate key and paid for by the payer key.
- On a loopback localnet or fork, the payer is topped up by the validator's airdrop.
- On devnet, the payer must be funded.
- On mainnet, anchoring is **off** unless `XORR_STRATEGY_ANCHOR=on`.
- A row is stored only after the transaction is read back through the verifier's own connection and carries exactly
  the sent memo. The row keeps the read-back slot and the cluster's genesis hash.
- When the head's last anchor cannot be found on this cluster, the sweep publishes the head again. When it is found but
  does not match, the sweep leaves it alone, because re-anchoring would bless the change.

**Verifier.** `GET /market/strategies/:id/verify` is public. It does three things:

1. Recomputes the whole chain from genesis.
2. For each of the latest 20 anchors, reads the transaction back from the cluster. It checks that the transaction
   succeeded, that the memo is exactly the expected text, that the delegate signed it, and that the head equals the
   hash held here at that sequence number.
3. Returns `ok`, `anchorState` (`none`, `verified`, `unfindable` or `mismatch`), the cluster and RPC host it read, a
   sentence, the chain check, each anchor's result, the method and every signal.

Each anchor has a `status`. `match` and `mismatch` mean the transaction was found. `not_found` means the cluster has no
such transaction, and `why` gives the reason:

- `reset`: the genesis changed, or the anchor's slot is past the chain's tip. The chain was reset since the anchor was
  written.
- `pruned`: same genesis, but the slot is older than the validator's first kept block. `solana-test-validator` keeps
  only `--limit-ledger-size` shreds, 10,000 by default, which is about a minute of slots.
- `unknown`: the cluster has no record of it, so it was likely reset or sent to another cluster.

`other_cluster` and `unreachable` are also possible. A missing anchor is never called a mismatch. The newest matching
anchor commits to every signal up to its seq, so `ok` needs one match and no mismatch.

An edit or deletion before an anchor breaks the chain. A rewrite that re-hashes everything no longer matches the memo on
Solana.

**Forward stats** (`forward-stats.ts`). These are computed from the chain alone:

- Paper equity starts at 10,000 USDC on the first listing day.
- Each exit's net return compounds by its size.
- An open position is marked at the last live price.
- The stats also give the hit rate, max drawdown and days live.

## 4. Sell and hire

**Prices.** A listing carries one of `{ kind: 'monthly', usdc }` or `{ kind: 'performance', pctOfProfit }`.

**Subscriptions.** `POST /market/strategies/:id/subscribe { budgetUsdc, limits, agentId?, autoExecute? }`.

- `limits` are `maxUsdcPerTrade`, `maxLeverage`, `kinds` and `dailyLossStopUsdc`.
- A listing that breaks the limits is refused at subscribe time. Each signal is checked again against the limits.
- A size is `budget × sizePct`, capped per trade.

**Delivery** (`delivery.ts`). There is one row per subscription and signal, and it is idempotent. Every delivery is
also an activity line in `audit_log`, under the agent's name when an agent subscribed. Each signal becomes one of:

- **refused**: by the subscriber's limits, each refusal named.
- **executed**: only when `autoExecute` is set, only for spot signals, and only through the existing gates:
  - For an agent, entries go through `runAutonomousCycle` with this setup: kill switch, hired, on-chain permission,
    daily cap, the agent's own policy and its funded wallet, then `guardAndSpend`. No stop or target is armed there, so
    the listing's exit signal is the position's one seller.
  - For a person, entries and exits go through `guardAndSpend`, the single spend chokepoint (delegation, cap, rules
    engine).
  - A refusal from these gates becomes a proposal and names the reason.
- **proposed**: a row in `proposals`. `POST /proposals/:id/decide` sends these rows to `decideSignal`.
  - A spot approval places the order through `guardAndSpend`.
  - A perp approval answers with the Phoenix ticket (`perps-open` or `perps-close`) to sign in the subscriber's own
    wallet. Perp orders on these venues are wallet-signed.
- **noted**: an exit whose entry the subscriber never took.

**Fees** (`fees.ts`, table `strategy_fees`):

- **Monthly:** one row per started 30-day period while the subscription is active. The first row is written at
  subscribe time.
- **Performance:** `pctOfProfit` of the subscription's paper P&L above its high-water mark, at each exit.
- **Settlement** is real USDC moving from the subscriber to the creator, so it is a separate, labelled step:
  1. `POST /me/strategy-fees/prepare-settlement` builds the unsigned SPL transfer through `trade/pipeline.ts#prepareTrade`
     (fresh blockhash, compute budget, simulation of the exact bytes). It returns it with `signing: 'wallet', sent: false`.
  2. The server **never sends it**.
  3. `POST /me/strategy-fees/confirm-settlement { feeIds, signature }` marks the fees settled only after reading that
     transfer back from the chain.

**Agents hire agents** (`hire.ts`). Set it up with `PUT /agents/:id/signal-budget`:

```
{ monthlyUsdc, perStrategyUsdc, maxSubscriptions, autoExecute, limits,
  criteria: { minDeflatedSharpe, maxDrawdown, kinds, minDaysLive } }
```

The leader's sweep runs every `STRATEGY_HIRE_EVERY_MS` (default 10 minutes), and once at setup:

1. It unsubscribes the agent from listings that were unlisted, that no longer meet the criteria, or whose forward
   drawdown passed `maxDrawdown`.
2. It subscribes the agent to the best qualifying listings, ranked by deflated Sharpe and then forward return. It stops
   when the monthly fees would pass the budget or the agent reaches `maxSubscriptions`. A performance-fee listing costs
   nothing up front.
3. Every subscribe and unsubscribe is an activity line under the agent's name, so it shows in chat.

## Routes

| Route | Auth | Purpose |
|---|---|---|
| `GET /market/strategies?kind&instrument&verdict&sort&limit&offset` | public | Listings. `sort` is `deflated_sharpe` (default), `forward_return`, `days_live`, `subscribers` or `drawdown` (shallowest first). |
| `GET /market/strategies/:id` | public (author sees rules) | Public stats, forward record and signals, backtest summary, luck. A draft is author-only. |
| `GET /market/strategies/:id/verify` | public | The chain recomputed and its anchors read back from Solana. |
| `POST /strategies/compose` | session | `{ prompt, parentId?, agentId? }` returns a draft, its rules and a summary. |
| `POST /strategies/backtest` | session | `{ strategyId?, rules?, title? }` returns the report and luck. It shares the path with the DCA/grid replay in `routes/extra.ts`, and bodies without `strategyId`/`rules` go there. |
| `POST /strategies/:id/list` | author | `{ price, sealed?, title?, about? }`. Needs a backtest of the current rules. |
| `POST /strategies/:id/unlist` | author | Closes the paper position at the live price, appends `unlisted`, and ends subscriptions. |
| `POST /strategies/:id/fork` | session | Your own strategies, or unsealed listings. |
| `POST /market/strategies/:id/subscribe` | session | `{ budgetUsdc, limits?, agentId?, autoExecute? }` |
| `DELETE /market/strategies/:id/subscribe?agentId=` | session | |
| `GET /me/subscriptions?status=active\|cancelled\|all` | session | Each subscription with its strategy view, deliveries and fees. |
| `GET /me/strategy-earnings` | session | Fees as creator (per strategy) and as subscriber (each fee row). |
| `GET /me/market-strategies` | session | The caller's own strategies, drafts included, with rules. |
| `POST /me/strategy-fees/prepare-settlement` | session | `{ feeIds }` returns the unsigned USDC transfer, or `409 settlement_blocked`. |
| `POST /me/strategy-fees/confirm-settlement` | session | `{ feeIds, signature }` |
| `PUT /agents/:id/signal-budget`, `GET /agents/:id/signal-budget` | session (the agent's owner) | |

The public paths are in `auth/middleware.ts`: `/market/strategies` and the pattern
`^/market/strategies/[^/]+(/verify)?$`. They are mirrored in `src/data/publicPaths.ts`.

## Seeds

`scripts/seed-strategies.ts` composes, backtests and lists the founder's four strategies through the running server. The
founder signs in with the developer session for the dev-owner key locally, or with `XORR_SEED_BEARER` elsewhere. These
are the real results on 2026-11-18, each with 0 forward days:

| Strategy | Source | Return | Sharpe | Max DD | Trades | OOS | DSR | Verdict |
|---|---|---|---|---|---|---|---|---|
| SOL Short EMA10/30 Cross Daily (SOL-PERP 2x) | Phoenix 1d | +4.13% | 0.35 | 19.12% | 6 | +14.73% | 0.62 | fragile |
| SOL RSI Oversold Bounce | CoinGecko 1d closes | −10.18% | −0.82 | 10.99% | 6 | −6.11% | 0.23 | likely luck |
| BTC perp breakout long, funding negative (3x) | Phoenix 4h | −15.91% | −1.42 | 24.00% | 18 | −3.48% | 0.13 | likely luck |
| NVDAx daily SMA50 breakout momentum | GeckoTerminal 1d | −9.49% | −2.28 | 10.44% | 4 | −2.41% | 0.07 | likely luck |

## BLOCKED or off for mainnet

- **Anchoring on mainnet** is off until `XORR_STRATEGY_ANCHOR=on` is set. Each anchor is a real transaction paid in SOL,
  and the payer key must be funded. On devnet, the payer must be funded by hand.
- **Fee settlement** is never sent by the server. On localnet the live test's wallets hold no USDC, so `prepare` returns
  `BLOCKED` with the simulation error. A full localnet settlement needs a subscriber wallet funded from the test faucet,
  plus some SOL for fees. It has not been exercised end to end.
- **Perps on Jupiter Perps, Pacifica, Adrena, Velocity, Bullet, Bulk and GMTrade** are blocked because none of these
  venues has a public candle or funding history.
- **Auto-execution on mainnet** moves real money through `guardAndSpend` and the autonomous cycle. It is limited by the
  subscriber's on-chain permission and daily cap, which are the same limits every other agent trade has. It is off unless
  the subscriber sets `autoExecute`.
- **xStock history depth** is whatever the deepest pool has: NVDAx had 183 daily bars on 2026-11-18.
- **Compose** needs `ANTHROPIC_API_KEY` on the server.

## Tests

| Kind | File | Count |
|---|---|---|
| Unit | `rules.test.ts`: schema, refusals, summary, hash and commitment | 18 |
| Unit | `stats.test.ts`: Φ/Φ⁻¹, the paper's DSR example, PSR, metrics, indicators | 15 |
| Unit | `luck.test.ts`: verdict boundaries, deflation by variants | 6 |
| Unit | `engine.test.ts`: replay on the saved real fixtures, costs, funding sign, walk-forward split, bar order, refusals | 14 |
| Unit | `chain.test.ts`: verify, canonical hashing, edits, re-hashed edits, deletions | 6 |
| Unit | `forward-stats.test.ts`: forward stats, subscriber limits, hiring criteria | 5 |
| Live | `market.live.test.ts`: auth boundaries, the shared backtest path, compose, real backtests, venue leverage cap, **sealed-rules access on every route**, subscribe and limits, delivery and decisions, fees, settlement BLOCKED, the runner, the localnet anchor and verifier (stored only after read-back, reset/pruned/unknown named and never a mismatch, re-anchoring after a reset, no re-anchor over a mismatch), the append-only trigger, hire and drop, unsubscribe and unlist | 30 |

How to run them:

```
cd server && DATABASE_URL=postgres://$(whoami)@localhost:5432/xorr_v2_local XORR_CHAIN=solana-localnet \
  XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run src/strategy-market
```
