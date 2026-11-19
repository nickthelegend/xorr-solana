# XORR system design

Rewritten 2026-11-19 from what ran that day: the backend built and started in Docker, an end-to-end smoke test through
the container, and a 100-user load test against it. It replaces the earlier 2026-11-19 draft and sits beside
`docs/v2/DOCKER.md` (the local stack), `docs/v2/RUNBOOK.md` (deploy, roll back, migrate, rotate, incidents) and
`docs/v2/LOAD-TEST-2026-11-19.md` (the numbers). `docs/INFRA.md` (2026-11-13) still holds the production compose
design and the older provider survey.

**How to read the numbers.** Every figure is one of:

- **Measured 2026-11-19**, with how (a command, a script, a query).
- **Vendor, read 2026-11-19**: copied from the vendor's own pricing page that day; the URL is given.
- **Code**: a constant in the repository, with the file.
- **Estimate**: arithmetic on stated assumptions. Not a measurement and not a bill.

## 1. Architecture

```mermaid
flowchart TB
  subgraph Clients
    APP["Phone app<br/>Expo / React Native (app/, src/)"]
    WEB["Web app<br/>Next.js (web/)"]
    LAND["Landing<br/>Next.js (landing/)"]
  end

  subgraph Edge["Edge (production only)"]
    LB["Caddy (infra/prod) or the platform proxy<br/>TLS · /readyz checks every 5 s · 35 s answers"]
  end

  subgraph Server["XORR server: one image (server/Dockerfile), XORR_ROLE = all, api or worker"]
    API["HTTP API (Hono)<br/>auth → rate limit → idempotency → beta gate → routes"]
    SCHED["Scheduler: 30 s tick on the leader only<br/>(Postgres advisory lock)"]
    PROBES["/livez · /readyz · /health · /metrics"]
  end

  PG[("Postgres<br/>56 tables · LISTEN/NOTIFY bus · advisory lock")]

  subgraph Solana
    RPCT["Trading chain RPC (SOLANA_RPC_URL)<br/>localnet · the fork · mainnet (Helius)"]
    RPCM["Mainnet read RPC<br/>venue *_RPC, else public mainnet"]
  end

  subgraph Venues["Venues and market data (mainnet)"]
    JUP["Jupiter: swaps, prices,<br/>Perps, prediction API"]
    PERPS["Phoenix · Pacifica · Adrena · Velocity<br/>Bullet · Bulk · GMTrade"]
    PRED["Triad · pm-AMM · World"]
    MEME["GeckoTerminal · RugCheck · pump-sdk"]
    DATA["Pyth · CoinGecko candles · Tessera"]
  end

  PRIVY["Privy<br/>sign-in, embedded wallets"]
  LLM["Anthropic<br/>claude-haiku-5-5"]

  APP -- "HTTPS, bearer" --> LB
  WEB -- "HTTPS, bearer" --> LB
  LAND -. links .-> WEB
  LB --> API
  LB -. health .-> PROBES
  APP -- "signs its own transactions" --> RPCT
  API --> PG
  SCHED --> PG
  API -- "verify token, account" --> PRIVY
  API --> RPCT
  SCHED -- "delegate key sends" --> RPCT
  API --> RPCM
  SCHED --> RPCM
  API --> JUP & PERPS & PRED & MEME & DATA
  SCHED --> JUP & PRED & MEME
  API -- "voice, strategy compose" --> LLM
```

### 1.1 What runs where

| Piece | Role | State it holds | Fact |
| --- | --- | --- | --- |
| HTTP API | Every route (`server/src/app.ts`) | In-process caches, rate-limit buckets, held crew reads | Code |
| Scheduler | Strategy runs, exit sweeps, agents, alerts, Strategy Market sweeps, anchors, snapshots, cleanup | None beyond Postgres | Code: `executor/scheduler.ts`, `SCHEDULER_TICK_MS` 30 000 |
| Leader lock | Exactly one ticking process across copies | `pg_try_advisory_lock(0x584f5252, hashtext('scheduler:<cluster>'))` on a dedicated session | Code: `executor/leader.ts`; measured: the container logged "this process now leads" at boot |
| Postgres | Everything durable | 56 tables after 55 migrations | Measured: `information_schema` on the migrated container database |
| Probes | `/livez` (no I/O), `/readyz` (`SELECT 1` within 2 s, not draining), `/health` (dependencies), `/metrics` (JSON business counters) | — | Measured: all four answered 200 from the container |

`XORR_ROLE=all` (one process with HTTP and the scheduler) is what ran today and is the plan for ~100 testers.
`XORR_ROLE=api` copies plus one `XORR_ROLE=worker` is the scale-out layout (`infra/prod/docker-compose.yml`).

### 1.2 One tick (every 30 s, leader only)

Code: `server/src/executor/scheduler.ts`. In order, each step isolated so one failure does not end the tick:

1. Warm the Predict lists (`warmPredictLists`), then price observations (`observeSweep`).
2. Up to **20 due strategies**, run **one after another** (`ORDER BY next_run_at LIMIT 20`), each through `runStrategy`.
3. Solana exits (stop-loss and take-profit checks every tick), the fork-reset check.
4. Autonomous agents, baskets, alerts.
5. Strategy Market: signals, hires, deliveries, monthly fees; then anchors on their own cadence
   (`STRATEGY_ANCHOR_EVERY_MS`, default 1 h).
6. Snapshots, and idempotency rows older than 24 h deleted.

A tick that is still running when the next interval fires is skipped (`ticking` flag), never overlapped.

## 2. Flows

Each diagram is drawn from the code paths named under it; the smoke test (`scripts/e2e/smoke.mjs`) exercised the
ones marked **ran** through the Docker container on 2026-11-19.

### 2.1 Sign-in and the embedded wallet (ran, with the developer bearer)

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone app
  participant Pv as Privy
  participant S as XORR server
  participant DB as Postgres
  P->>Pv: sign in (email / social), Privy creates the embedded Solana wallet
  Pv-->>P: access token (JWT)
  P->>S: POST /wallet/create  Authorization: Bearer <token>
  S->>S: authMiddleware: public path? agent key? dev bearer? else Privy verifyAuthToken (local check)
  S->>Pv: getUser (account record, cached 5 min, re-read once if no embedded wallet yet)
  S->>DB: INSERT wallets … ON CONFLICT(address) DO UPDATE WHERE same user (409 if another user owns it)
  S->>DB: INSERT audit_log (hash-chained, append-only by trigger)
  S-->>P: wallet row, on a test chain a first-fee SOL drip is sent from the payer
  Note over S: Beta gate (XORR_BETA_GATE=1): non-members reach only /beta/* and /feedback
```

Code: `auth/middleware.ts`, `auth/privy.ts`, `auth/walletBinding.ts`, `routes/index.ts` (`/wallet/create`,
`/wallet/connect`), `routes/beta.ts`. The developer bearer `xorr-dev.<address>` stands in for Privy only when
`XORR_DEV_AUTH=1`, `NODE_ENV` is not `production` and the chain is not a mainnet (`auth/devSession.ts`).

### 2.2 Delegation: signing the limits (ran on the Mac's validator)

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone app (user's key)
  participant S as XORR server
  participant C as Solana (SPL Token)
  participant DB as Postgres
  P->>S: GET /delegation/params
  S-->>P: delegate pubkey, USDC mint, decimals, venues ["jupiter"], sellable xStocks
  P->>P: build: create USDC ATA (idempotent) + ApproveChecked(delegate, dailyCap × days) + sell approvals
  P->>C: user signs and sends
  C-->>P: signature (confirmed)
  P->>S: POST /delegation/record {signature, dailyCapUsd, expiresAt}
  S->>C: getTransaction: landed, not failed, signed by the owner
  S->>C: read the token account: delegate == ours, delegatedAmount ≥ cap
  S->>DB: INSERT delegations (cap, expiry, venue_allowlist) + audit_log
  S-->>P: the policy
  Note over P,C: Revoke = the user's own SPL Revoke, POST /delegation/revoke is recorded only once the chain shows no delegate
```

Code: `src/wallet/solanaGrant.ts` (client), `solana/grant.ts` (`recordSolanaGrant`, `readSolanaPolicy`,
`recordSolanaRevoke`). The smoke signed a real `ApproveChecked` for 25 USDC/day × 7 days with the test user's key,
recorded it, read the cap back from `GET /limits`, checked $10 allowed and $30 refused (`daily_cap`), and revoked.

### 2.3 Agent trade inside the limits, and the kill switch

```mermaid
sequenceDiagram
  autonumber
  participant T as Scheduler tick (leader)
  participant DB as Postgres
  participant C as Solana RPC
  participant J as Jupiter
  T->>DB: due strategies (≤ 20), for each:
  T->>DB: claimRun: INSERT strategy_runs ON CONFLICT(period_key) DO NOTHING
  alt period already claimed
    T-->>T: skip (a period runs once)
  end
  T->>DB: wallets.agents_stopped? (kill switch)  → refuse
  T->>DB: agents.risk_limits per trade / per day   → refuse
  T->>C: readDelegation: delegate == ours, delegatedAmount
  T->>DB: readSolanaPolicy + evaluate: kill switch, revoked, expired, spread, daily_spend vs cap
  T->>J: quote
  T->>DB: markBroadcast (from here a failure is "outcome unknown", never retried blindly)
  T->>C: TransferChecked owner → venue vault, signed by the delegate key (SPL enforces the allowance)
  T->>J: swap, on failure refund to the owner
  T->>DB: countSpend (daily_spend upsert), strategy_runs, positions, audit_log
```

The kill switch has two strengths:

- **Soft, instant:** `POST /agents/stop` sets `wallets.agents_stopped`; every path that spends reads it first
  (`rules/engine.ts`, `executor/run.ts`, `bot/autonomous.ts`, `strategy-market/delivery.ts`). The smoke stopped the agents,
  saw a $1 check refused (`agents_stopped`), and resumed.
- **Hard, on chain:** the user's SPL `Revoke`. From that block the delegate key can move nothing, whatever the server
  believes.

Proposals (`POST /proposals/:id/decide`) use an atomic `UPDATE … WHERE decision IS NULL AND expires_at > now()`, and the
trade runs after commit. The LLM never places an order: `bot/llm.ts` only narrates (no tools, output validated), and
`strategy-market/compose.ts` turns a sentence into rules that are a draft until backtested and listed.

### 2.4 Make, list, copy and verify a strategy (make/list/verify ran)

```mermaid
sequenceDiagram
  autonumber
  participant A as Author
  participant S as XORR server
  participant L as Anthropic (Haiku 5.5)
  participant CG as CoinGecko candles
  participant DB as Postgres
  participant C as Solana (SPL Memo)
  participant F as Follower
  A->>S: POST /strategies/compose {prompt}
  S->>L: tool call submit_rules | cannot_express (≤ 4,000 output tokens)
  S->>DB: market_strategies (draft) + genesis hash
  A->>S: POST /strategies/backtest {strategyId}
  S->>CG: real daily closes (paced per host)
  S->>DB: backtest + luck score (deflated Sharpe, walk-forward)
  A->>S: POST /strategies/:id/list {price, about}
  Note over S,C: every tick: signals appended as sha256(canonicalJSON([prevHash, body])), hourly the head is anchored as a Memo "xorr-strategy-market:v1:<id>:<seq>:<hash>" signed by the anchor key
  F->>S: POST /market/strategies/:id/subscribe {budgetUsdc, limits, autoExecute}
  S->>DB: strategy_subscriptions
  Note over S: delivery: size = budget × sizePct, capped by maxUsdcPerTrade, auto-execute spot buys go through guardAndSpend (2.3), everything else becomes a proposal
  F->>S: GET /market/strategies/:id/verify (public)
  S->>DB: recompute the hash chain from genesis
  S->>C: getTransaction for up to 20 anchors: landed, exact memo, signed by the anchor key
  S-->>F: ok + anchorState none | verified | mismatch | unfindable
```

Code: `strategy-market/compose.ts`, `routes.ts` (`/verify` at the route for `/market/strategies/:id/verify`), `anchor.ts`,
`delivery.ts`. The smoke composed a real strategy (1.5–1.8 s), backtested it on CoinGecko daily closes (**80–85 s**,
measured twice; the per-host pacing in `http/get.ts` dominates), listed it and verified it: `ok: true`,
`anchorState: none` (no hourly anchor had run yet for a strategy minutes old).

### 2.5 Crew call → copy (call and delivery ran; the copy needs a mainnet trade)

```mermaid
sequenceDiagram
  autonumber
  participant O as Caller (owner or caller role)
  participant S1 as API copy 1
  participant DB as Postgres
  participant S2 as API copy 2
  participant M as Member
  M->>S2: GET /crews/:id/messages?after=N&wait=25 (held read, LISTEN crew_messages)
  O->>S1: POST /crews/:id/messages {call: kind, market, venue, side, sizeUsd, …}
  S1->>DB: INSERT crew_messages, pg_notify('crew_messages', crewId)
  DB-->>S2: NOTIFY wakes the held read on any copy
  S2-->>M: the call
  M->>M: order sheet prefilled with call.sizeUsd (editable)
  M->>S2: POST /trade/prepare → sign → POST /trade/send (2.6)
  M->>S2: POST /crews/:id/messages/:mid/copies {signature, sizeUsd}
  S2->>DB: crew_copies (PK message+user, UNIQUE signature, format-checked, no RPC)
```

Measured 2026-11-19: the call reached the held reader in the same instant the post answered (smoke); a message posted on
one server copy woke a held read on another in about 0.1 s; under 100 users the post-to-reader p95 was 1.2–1.5 s, which
is the client's own 1.5 s minimum between reads. On a local chain `/trade/prepare` refuses (409, mainnet wallets only),
so no copy was recorded: the route takes only a real trade signature.

### 2.6 Predict order (and every user-signed trade)

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone app
  participant S as XORR server
  participant V as Venue (Jupiter prediction · Triad · pm-AMM)
  participant DB as Postgres
  participant C as Solana
  P->>S: GET /predict/:venue/quote
  S->>V: live quote
  P->>S: POST /trade/prepare {kind: "predict", …} (+ eligibility header for Jupiter, 5–250 USDC)
  S->>S: country gate, prepareTrade: fresh blockhash, simulate twice, ≤ 1,232 bytes
  S->>DB: prepared_orders (10 min TTL, ≤ 1,000 live per owner)
  S-->>P: unsigned transaction + id
  P->>P: the user signs in their own wallet
  P->>S: POST /trade/send {id, signed}
  S->>S: same message bytes, valid ed25519 signatures
  S->>DB: claimOrder: UPDATE … WHERE claimed_at IS NULL (one sender across copies)
  S->>C: send (Helius Sender with HELIUS_API_KEY, else RPC)
  S->>DB: outcome + trade_fills
  S-->>P: receipt, a retry on any copy gets the stored outcome (waits up to 75 s), never a second send
```

Code: `routes/trade.ts`, `trade/pipeline.ts`, `trade/orders.ts`, `trade/prepared-store.ts`, `trade/sender.ts`.

### 2.7 Meme quick-buy

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone app
  participant S as XORR server
  participant G as GeckoTerminal / RugCheck
  participant B as pump-sdk curve or Jupiter
  participant C as Solana
  P->>S: GET /memes/feed?kind=trending (cached 60 s per kind+page, keyless GeckoTerminal ≈ 10 calls/min)
  P->>S: GET /memes/tokens/:mint/safety (RugCheck + mint/freeze authority, informational, does not gate)
  P->>S: POST /memes/prepare {mint, side, amount: 0.1 | 0.5 | 1 SOL, slippageBps ≤ 1,000 (default 100)}
  S->>B: bonding curve, or Jupiter once migrated, minimum output floored
  S-->>P: unsigned transaction + tradeId
  P->>P: user signs
  P->>S: POST /memes/send {tradeId, transaction}
  S->>C: sendPreparedTrade (same claim-once path as 2.6)
```

Memes work only with a mainnet wallet, and `/memes/` counts against the per-identity upstream limit (60/min).

## 3. Data model

56 tables after all 55 migrations (measured: `information_schema.tables` on the migrated container database). The
diagram shows the core and every foreign key between them; the rest are listed below it. `user_id` is Privy's DID
(`did:privy:…`, or `did:xorr-dev:<address>` on test chains) and is a text column, not a foreign key.

```mermaid
erDiagram
  wallets ||--o{ delegations : grants
  wallets ||--o{ daily_spend : "spent per day"
  wallets ||--o{ strategies : owns
  wallets ||--o{ positions : holds
  wallets ||--o{ agents : hires
  wallets ||--o{ proposals : receives
  wallets ||--o{ faucet_claims : claims
  wallets ||--o{ audit_log : "trail (hash chain)"
  agents ||--o{ strategies : runs
  strategies ||--o{ strategy_runs : "one per period_key"
  crews ||--o{ crew_members : has
  crews ||--o{ crew_messages : has
  crew_messages ||--o{ crew_copies : copied
  crew_messages ||--o{ crew_messages : "reply_to"
  market_strategies ||--o{ strategy_signals : "hash chain"
  market_strategies ||--o{ strategy_anchors : "memo anchors"
  market_strategies ||--o{ strategy_variants : variants
  market_strategies ||--o{ strategy_subscriptions : hired
  market_strategies ||--o{ market_strategies : "forked from"
  strategy_subscriptions ||--o{ strategy_deliveries : delivers
  strategy_subscriptions ||--o{ strategy_fees : bills
  wallets ||--o{ strategy_subscriptions : subscribes
  agents ||--o{ market_strategies : authors
  beta_invites ||--o{ beta_members : seats

  wallets {
    text id PK
    text user_id
    text address UK
    text cluster
    boolean agents_stopped
    text risk_profile
  }
  delegations {
    text id PK
    text wallet_id FK
    text delegate_pubkey
    numeric daily_cap_usd
    timestamptz expires_at
    text_array venue_allowlist
    boolean revoked
    text grant_signature
  }
  daily_spend {
    text wallet_id PK
    date day PK
    numeric spent_usd
  }
  strategies {
    text id PK
    text wallet_id FK
    text kind
    text state
    jsonb params
    timestamptz next_run_at
    numeric daily_allocation_usd
  }
  strategy_runs {
    text id PK
    text strategy_id FK
    text period_key UK
    text status
    numeric usd
    text signature
  }
  audit_log {
    bigint seq PK
    text wallet_id
    text action
    text signature
    text prev_hash
    text hash
  }
  crew_messages {
    bigint id PK
    uuid crew_id FK
    text kind
    jsonb call
    bigint reply_to FK
  }
  crew_copies {
    bigint message_id PK
    text user_id PK
    text signature UK
    numeric size_usd
  }
  market_strategies {
    text id PK
    text author_user_id
    jsonb rules
    text rules_hash
    text status
    jsonb backtest
  }
  strategy_signals {
    text strategy_id PK
    int seq PK
    jsonb body
    text prev_hash
    text hash
  }
  strategy_anchors {
    bigint id PK
    text strategy_id FK
    text head
    text memo
    text signature
    text genesis_hash
  }
  prepared_orders {
    uuid id PK
    text kind
    text owner
    timestamptz expires_at
    timestamptz claimed_at
    jsonb outcome
  }
  idempotency {
    text user_id PK
    text key PK
    text request_hash
    timestamptz broadcast_at
    text claim_id
  }
```

Not drawn (each keyed by `wallet_id` or `user_id` unless noted): `agent_baskets`, `agent_keys` (sha256 only),
`agent_looks`, `agent_signal_budgets`, `agent_snapshots`, `alerts`, `app_config`, `basket_runs`, `business_treasuries`,
`corporate_action_notices`, `devices`, `direct_messages`, `disposals`, `feedback`, `follows`, `limit_orders`,
`meme_pool_series`, `messages`, `multiplier_observations`, `notification_prefs`, `portfolio_snapshots`,
`position_sleeves`, `predict_mark_series`, `price_observations` (symbol, at), `reserve_attestations`,
`schema_migrations`, `trade_fills` (PK signature), `user_profiles`, `watchlist_items`, `watchlist_order`,
`withdrawal_addresses`, and the crew and beta tables above.

## 4. Where each limit is enforced

| Limit | Where | Enforced by | Code | Notes |
| --- | --- | --- | --- | --- |
| Total the bot may move | **On chain** | SPL Token `delegatedAmount` (daily cap × days) | `src/wallet/solanaGrant.ts`, pre-checked in `executor/place.ts` | The only limit the server cannot bypass |
| Revoke | **On chain** | SPL `Revoke` by the owner | `solana/grant.ts` | Hard stop |
| Daily cap | Postgres | `evaluate` reads `daily_spend`; `countSpend` adds after the fill | `rules/engine.ts`, `executor/place.ts` | Check and spend are separate transactions with no lock (§7, finding 4) |
| Expiry, revoked record | Postgres | `evaluate` | `rules/engine.ts` | |
| Kill switch | Postgres | `wallets.agents_stopped`, read first by every spender | `agents/routes.ts`, `rules/engine.ts` | Measured: `/limits/check` refuses while stopped |
| Per-agent risk limits | Postgres | `agentLimitRefusal` (per trade, per day from `strategy_runs`) | `executor/run.ts` | |
| Venue allowlist | Process | Hard-coded `['jupiter']` | `solana/grant.ts` | Not on chain |
| One run per period | Postgres | `strategy_runs.period_key` UNIQUE | `executor/run.ts`, `schema.sql` | |
| One send per prepared order | Postgres | `UPDATE prepared_orders … WHERE claimed_at IS NULL` | `trade/prepared-store.ts` | Across copies |
| POST replay | Postgres | `idempotency` (user, key), body hash, broadcast mark | `http/idempotency.ts` | 24 h |
| Per-identity request rate | Process, per copy | 300/min general, 60/min upstream-metered | `http/rate-limit.ts` | N copies ⇒ about N× |
| `/market/*` per client IP | Process, per copy | 240/min keyed on the first `X-Forwarded-For` | `app.ts` | Spoofable without a proxy that overwrites the header (§7) |
| `/rpc` relay | Process, per copy | 60 calls / 10 s per IP, method allowlist | `routes/rpcRelay.ts` | |
| Crew posting | Process, per copy | 20 messages/min per user | `routes/crews.ts` | |
| Order sizes | Request validation | perps usd ≤ 1e9, leverage 1–1,000, slippage ≤ 1,000 bps; memes slippage ≤ 1,000 bps; Jupiter predict 5–250 USDC | `venues/perps/index.ts`, `venues/memes/trade.ts`, `routes/trade.ts` | User-signed trades have no daily cap: the user signs each one |

## 5. Measured on 2026-11-19

All of this ran on one Mac mini (M4, 16 GB) with Colima giving Docker **2 vCPU and 3 GiB**, while other projects and
four other agents used the same machine; the host was swapping. Treat latencies as an upper bound for one small box.

- **Docker:** image 995 MB on disk, first build 4 min 48 s; three boot blockers and one venue-read bug fixed (DOCKER.md).
- **Smoke** (`node scripts/e2e/smoke.mjs`, through `127.0.0.1:8742`): **49 steps: 44 PASS, 0 FAIL, 4 BLOCKED, 1 SKIP**
  (a later smoke straight after a restart had 3 FAIL, not reproduced on a second boot: the open issue in §6).
  BLOCKED: Jupiter prediction events (`PREDICT_REGION_SECRET` and a geolocating edge are not configured), XORR markets
  (`XORR_KEEPER_PUBLIC_KEY` not set), and the faucet twice (the Mac validator's USDC keeps mainnet's mint authority).
  SKIP: a copy's trade, since `/trade/prepare` is mainnet-only by design.
- **Load test** (`scripts/loadtest/run.sh`, 100 users, 30 s ramp + 240 s hold, the v2 mix; details in
  `docs/v2/LOAD-TEST-2026-11-19.md`):

  | | Run 1 (before) | Run 2 (deadline, last-scan caching) | Run 3 (+ World metadata) | Run 4 (+ `/health` from last probe) | Run 5 (+ perps deadline) |
  | --- | --- | --- | --- | --- | --- |
  | Requests, rate | 7,626 in 291 s, 26.2 req/s | 7,437 in 294 s, 25.3 req/s | 7,679 in 293 s, 26.2 req/s | 8,027 in 294 s, 27.3 req/s | 7,482 in 294 s, 25.4 req/s |
  | Errors | 1.49 % | 0.35 % | 0.18 % | 0.02 % (no meme token pages) | 0.28 % (all GeckoTerminal) |
  | Non-held p50 / p95 / p99 | 4 / 666 / 4,999 ms | 5 / 276 / 3,137 ms | 4 / 165 / 4,823 ms | 5 / 61 / 494 ms | **4 / 100 / 483 ms** |
  | `/predict/markets` | 47.7 % timeouts, p50 27.8 s | p95 6.1 s (deadline) | p95 6.0 s (deadline) | p50 10, p95 77 ms | **p50 10, p95 159 ms** |
  | `/health` p95 | 3,513 ms | 566 ms | 2,682 ms | 14 ms | **23 ms** |
  | `/perps/quote` p95 | 3,552 ms | 1,838 ms | 1,190 ms | 8,991 ms | **890 ms** |
  | Server CPU mean / p95 (of one core) | 12.7 % / 37.4 % | 15.8 % / 47.0 % | 9.2 % / 35.7 % | 13.9 % / 37.6 % | 11.6 % / 40.6 % |
  | Server memory mean / max | 422 / 456 MiB | 384 / 415 MiB | 371 / 389 MiB | 401 / 439 MiB | 443 / 489 MiB |
  | Postgres connections max | 13 | 13 | 13 | 13 | 13 |
  | Crew post-to-reader p95 | 1,479 ms | 1,358 ms | 1,186 ms | 1,176 ms | 1,241 ms |

  In runs 2 and 3 the Predict list sat at its 6 s deadline because World's first ranking had not finished on the
  throttled public RPC (the limit is per client IP and shared with everything else on the Mac); once it lands, as in
  runs 4–5 and a short probe run, the list answers in milliseconds with every venue. `/perps/quote` waited for its
  slowest of eight venues (p95 up to 9 s) until each venue got 4 s (`d4ca8e7`, run 5: p95 890 ms).

- **First bottleneck:** not CPU, memory or Postgres, but reads on the public mainnet RPC and keyless APIs on the request
  path: the combined Predict list waited for World's ranking sweep, pm-AMM scanned per request, `/health` callers waited
  on a slow Pyth read, GeckoTerminal allows about 10 calls a minute. Fixed: a per-venue deadline on the combined list,
  last-result caching for pm-AMM and World, `/health` from the last finished probe, and a 4 s deadline per perps venue
  (`81960b8`, `2f3bcf9`, `d2ab11b`, `e704f2b`, `d4ca8e7`). Not fixable in code: the public RPC's and GeckoTerminal's keyless limits,
  which are shared per client IP; the fix is a paid RPC on the venue `*_RPC` variables (§10).
- **Two copies, one database:** a second `all` process stood by on the scheduler lock, and a crew message posted on one
  copy woke a held read on the other in about 0.1 s.

## 6. Failure modes and recovery

| Failure | What users see | What the system does | Recovery |
| --- | --- | --- | --- |
| Server process crashes | Requests fail until restart | Platform/compose restarts it (`restart: unless-stopped`, `/livez` health check) | Interrupted runs are closed by `reconcileInterruptedRuns` when the next leader is elected |
| Deploy / SIGTERM | Nothing, if behind a proxy | `/readyz` → 503, grace (6 s behind Caddy), drain runs ≤ 10 s, release the lock last | Held crew reads are cut; the app re-reads after 3 s |
| Postgres down | Everything that reads data fails; `/readyz` 503 | Pool errors; the scheduler's lock session drops | Restore Postgres; the lock is re-taken within 15 s |
| Two schedulers (deploy overlap) | Nothing | Advisory lock: the second stands by | — |
| Trading RPC down or 429 | Sends and balance reads fail with readable errors; `/health` rpc down | Each run fails and is recorded; `period_key` lets the next period run | Provider status; move venue scans to their own `*_RPC` |
| Send outcome unknown (timeout after broadcast) | "Pending", then the receipt | `markBroadcast` makes a 5xx keep the idempotency key; prepared-order claim stops a second send | Retries get the stored outcome or 409 `outcome_unknown` |
| Venue API down or slow | That venue drops out of comparisons and lists | Per-venue try/catch and deadline (4 s per perps quote, 6 s per Predict list venue); lists served from the last scan; circuit breakers (`upstreams` on `/health`) | Closes on its own |
| Native module missing (ARM Linux) | Velocity reads and Bulk order preparation unavailable | Lazy load; one-line error per call | Run on x86_64 |
| Privy outage | New sign-ins fail; signed-in people within ~5 min | Tokens verify locally; the account record is cached 5 min, then re-read | Wait |
| Anthropic outage or no key | Agent voice and compose answer "Setup required" | No LLM in the money path | Wait, or rotate the key |
| Fee payer out of SOL | Sends fail | `/health` gas shows the balance | Top up |
| Delegate key leaked | Funds within every user's allowance at risk | — | RUNBOOK §5e: scheduler off, users revoke, rotate |
| **Open:** a stall right after one restart | Measured once: two `POST /wallet/create` took 164 s and 224 s and a balance read 104 s during a 4 min 15 s first tick | Not reproduced on a second boot (create 0.97 s); the tick's steps take ~5 s alone; everything chain- or upstream-bound from the container was slow in that window, so most likely host contention; resource not isolated | Watch `/wallet/create` times after each deploy; if it recurs, give the drip its own connection (LOAD-TEST §3) |

## 7. Security model

- **Authentication.** Every route requires a session except an explicit public list (`auth/middleware.ts`): the
  probes, `/rpc`, market and quote reads under `/market/`, `/perps/`, `/predict/` (lists only) and `/memes/feed`, the
  Strategy Market's public list, detail and verify, and the MoonPay webhook (HMAC-checked). Sessions are Privy tokens
  verified locally; agents use API keys stored as sha256; `/ops/*` takes `OPERATOR_TOKEN` (`timingSafeEqual`).
- **Developer sign-in** is honoured only with `XORR_DEV_AUTH=1`, `NODE_ENV` not production and a non-mainnet chain.
  The local stack publishes on loopback only for this reason.
- **Keys.** Four server keys (`XORR_KEY_DELEGATE`, `_PAYER`, `_VENUE_VAULT`, `_DEV_OWNER`), from the environment or
  `XORR_KEY_DIR`. Seed-derived keys only on localnet or the fork with a loopback RPC, or with `XORR_ALLOW_SEED_KEYS=yes`
  for a throwaway validator; otherwise the server refuses to boot. The delegate key's blast radius is each user's SPL
  allowance. `.dockerignore` keeps every key file out of images.
- **Money path.** The user signs every user-initiated trade; the server only prepares, simulates and relays. The bot
  spends only through the SPL delegation, after the Postgres checks in §4.
- **Tamper evidence.** `audit_log` is append-only by trigger and hash-chained (`GET /activity/verify`). Strategy
  signals are hash-chained and anchored as signed Memos on Solana.
- **Findings from today's review (not fixed):**
  1. CORS falls back to `*` when `ALLOWED_ORIGINS` is unset (`app.ts`). Bearer auth limits the damage; set it in
     production for the web app's origin.
  2. The `/market/*` per-IP limit trusts the first `X-Forwarded-For` entry. Behind Caddy that header is the real
     client; exposed directly (or behind a proxy that appends rather than overwrites), any caller can pick its own
     bucket. The load test used exactly this to give 100 virtual users 100 addresses.
  3. All rate limits are per process: N copies ⇒ N× the stated limit.
  4. The daily cap is check-then-spend without a lock (§4). The scheduler runs a wallet's strategies one at a time, so
     the window is a strategy run racing an API-side spend (an approved proposal, a Strategy Market auto-execute) for
     the same wallet. The on-chain allowance still bounds the total.

## 8. Observability

- **Logs:** one line per request with a request id (`[abcd1234] GET /path 200 3ms`), honouring an incoming
  `x-request-id`; console only.
- **Probes:** `/livez`, `/readyz` (includes `scheduler: leader | standby | off`), `/health` (postgres, rpc, gas, pyth,
  tessera, upstream breakers; probed at most once per 10 s per process, and answered from the last finished probe while
  the next runs), `/metrics` (JSON: runs by status, failure causes,
  fills by venue, strategies, alerts, spend today).
- **Gaps:** no Sentry or OpenTelemetry in the server, and no request-latency or RPS metrics; today's latency numbers came
  from the load generator and from parsing the access log. The cheapest next step is Sentry for errors (Developer plan: 5k errors,
  vendor, read 2026-11-19) and an uptime monitor on `/readyz` and `/health` (UptimeRobot Free: 50 monitors at a 5-minute
  interval, vendor, read 2026-11-19).
- **Alert on:** `/readyz` failing; `/health` 503; no copy reporting `scheduler: leader` for 5 min; log lines
  `crew listener lost`, `idle client error`, `[leader]`; the fee payer's SOL on `/health`.

## 9. Scaling path

**Measured at 100 users:** 25–27 req/s for 100 people with the app open and browsing (about 0.25 req/s each); the
server used 9–16 % of one core on average (p95 36–47 %) and at most 489 MiB; Postgres idled at 13 connections. CPU per
request, from the five runs: **0.35–0.6 % of a core per req/s** of this mix (9.2 ÷ 26.2, 11.6 ÷ 25.4, 12.7 ÷ 26.2,
13.9 ÷ 27.3, 15.8 ÷ 25.3; the spread is the host's own load). Everything below takes the high end and is an **Estimate**: it assumes CPU grows
linearly with requests and the mix stays the same.

| Open at once | Requests | Server | Postgres | Mainnet reads | Auth | Breaks first |
| --- | --- | --- | --- | --- | --- | --- |
| **100** (testnet) | 25–27 req/s (measured) | One `XORR_ROLE=all`, 768 MB cap (measured peak 489 MiB) | One small instance, 13 connections (measured) | A Helius plan for the venue `*_RPC` variables: the public RPC refused list scans at this load (measured) | Privy Free | Keyless upstreams (measured) |
| **1,000** | ~250 req/s if all are open; ~50 if one in five is | ~1.5 cores ⇒ 2 API copies + 1 worker (`infra/prod`) | 2 × 12 + 13 = 37 connections (code arithmetic) | Each copy runs its own list scans and caches: about 2–3× the background RPC load | **Privy Core, $299/month from the 500th MAU** (vendor) | The Privy cost step; per-process rate limits become N× looser |
| **10,000** | ~2,500 req/s all open; ~500 at one in five | ~15 cores ⇒ 8+ API copies | 100+ direct connections: put a transaction pooler under the query pool and keep `LISTEN` and the advisory lock on direct sessions (today `db/index.ts` uses the unpooled URL for the pool too) | Helius Business ($499, 200 req/s, vendor) or a dedicated node; move list scans into the worker and serve lists from Postgres, so N copies do not scan N times | Above 2,499 MAU: the next Privy tier's price was not read | The scheduler: ≤ 20 strategies per 30 s tick, run one after another (code) — at ~2 s a run, 20 runs fill 40 s, the next tick is skipped, and one leader manages at most ~1,200 runs an hour, so runs must go parallel across wallets |

**Background RPC per process (Estimate, from the code's cadences while people use the app):** `/health` ≤ 0.2 calls/s;
Triad, World and pm-AMM list scans ≤ one `getProgramAccounts` each per minute (10 credits each, vendor) plus World's ~60
vault batches per minute; Pyth once a minute. That is about 100 credits a minute, **~4.5M credits a month**, before any
user's own balance reads, quotes or sends: over Helius Free (1M) and inside Developer (10M).

**Order of moves:** (1) set a Helius plan on the venue `*_RPC` variables; (2) a GeckoTerminal key or a longer meme cache;
(3) at ~60 % sustained CPU or p95 above 300 ms on cheap reads, split into API copies + a worker; (4) cap invites at 450
MAU until the Privy step is budgeted; (5) at 10k, shared caches and parallel runs.

## 10. Costs

Vendor prices were read on 2026-11-19 from these pages: Railway ([pricing](https://railway.com/pricing),
[plans](https://docs.railway.com/reference/pricing/plans)), Helius ([pricing](https://www.helius.dev/pricing)), Privy
([pricing](https://www.privy.io/pricing)), Anthropic
([pricing](https://platform.claude.com/docs/en/about-claude/pricing)), Hetzner
([cost-optimized](https://www.hetzner.com/cloud/cost-optimized/),
[regular](https://www.hetzner.com/cloud/regular-performance/)), DigitalOcean
([droplets](https://www.digitalocean.com/pricing/droplets),
[databases](https://www.digitalocean.com/pricing/managed-databases)), Neon ([pricing](https://neon.com/pricing)),
Jupiter ([plans](https://developers.jup.ag/docs/portal/plans.md)), GeckoTerminal
([dex-api](https://www.geckoterminal.com/dex-api)), Sentry ([pricing](https://sentry.io/pricing/)), UptimeRobot
([pricing](https://uptimerobot.com/pricing/)).

| Vendor | Price read 2026-11-19 |
| --- | --- |
| Railway | Hobby $5/month including $5 of usage; Pro $20/month including $20. RAM $10/GB-month, vCPU $20/vCPU-month, volume $0.15/GB-month, egress $0.05/GB. Whether replicas bill per replica and whether Postgres bills as plain usage: **not stated** on either page |
| Helius | Free $0: 1M credits, 10 req/s, 1 `sendTransaction`/s. Developer $49: 10M credits, 50 req/s, 5/s. Business $499: 100M credits, 200 req/s, 50/s. Standard calls 1 credit; `getProgramAccounts` 10 credits |
| Privy | Free 0–499 MAU; Core $299/month for 500–2,499 MAU |
| Anthropic Haiku 5.5 | Prompts ≤ 100k tokens: $0.10/MTok in, $0.50/MTok out, cache hits $0.01/MTok. Over 100k: $0.50 / $2.50 / $0.05 |
| Hetzner | CX23 (2 vCPU x86, 4 GB) €5.99 and CAX11 (2 Arm, 4 GB) €6.49, both shown **"not available"**; CPX22 (2 vCPU AMD, 4 GB) from €16.99, available. Excl. VAT |
| DigitalOcean | Droplets 1 GiB $6, 2 GiB $12, 4 GiB (2 vCPU) $24; managed Postgres from $15.15 |
| Neon | Free 100 CU-hours per project; Launch $0.106 per CU-hour |
| Jupiter API | Keyless 0.5 req/s (30/min); Free key 1 req/s; Developer $25/month, 10 req/s |
| GeckoTerminal | Keyless about 10 calls/min (stated as "from 10 calls/min to 250" for the paid API) |
| Sentry / UptimeRobot | Sentry Developer free, 5k errors; UptimeRobot Free 50 monitors, 5-minute interval |

**Agent (Estimate).** A `/bot/say` turn is capped at 400 output tokens (`bot/llm.ts`); assume ~4,000 input tokens
(system prompt, tape, history). At Haiku 5.5's ≤ 100k-token row: 4,000 × $0.10/M + 400 × $0.50/M = **$0.0006 a turn**.
A strategy compose is capped at 4,000 output tokens (`strategy-market/compose.ts`); with ~3,000 in, about $0.0023. 100
people × 10 turns a day × 30 days = 30,000 turns ≈ **$18/month**; at 3 a day ≈ $5.40.

**~100 testers on testnet (Estimate, monthly):**

| Line | Basis | Monthly |
| --- | --- | --- |
| Railway Hobby | $5 plan, includes $5 of usage (vendor) | $5 (counts toward usage) |
| Server usage | 0.49 GB × $10 (measured peak RSS) + 0.05–0.16 vCPU × $20 (load tests 0.09–0.16 with everyone open; testers will not all be on) | $5.90–8.10 |
| Postgres usage | ~0.1 GB × $10 (measured 52–97 MiB) + 1 GB volume × $0.15; that Railway bills Postgres as usage is **not stated** on its pages | ~$1.15 |
| Fork validator | Not run today: assume 2–4 GB RAM. On Railway $20–40; on a Hetzner CPX22 (2 vCPU AMD x86, 4 GB, available today) €16.99 | $20–40, or €16.99 |
| Mainnet reads | Helius Developer (vendor); Free's 1M credits are below the ~4.5M estimate above | $49 (or $0 and accept refused list scans) |
| Auth | Privy Free, ≤ 499 MAU (vendor) | $0 |
| Agent | above | $5–18 |
| Errors, uptime | Sentry Developer, UptimeRobot Free (vendor) | $0 |
| **Total** | | **≈ $81–116** with Helius and the fork on Railway; **≈ $12–28 + €16.99** with the fork on a Hetzner CPX22 and no Helius |

**~100 users on a cheap mainnet (Estimate, monthly):**

| Line | Basis | Monthly |
| --- | --- | --- |
| Railway Hobby + usage | server + Postgres as above, no validator; the $5 plan covers the first $5 | ≈ $7–10 |
| Solana RPC | Helius Developer: 10M credits, 50 req/s, 5 `sendTransaction`/s (vendor); also `HELIUS_API_KEY` for Helius Sender (`trade/sender.ts`) | $49 |
| Jupiter | Stock trades need `JUPITER_API_KEY` (`trade/jupiter.ts`). Free key, 1 req/s (vendor); stock quote requests at 100 users measured ≈ 0.23/s (how many reach Jupiter was not measured). Developer $25 when it binds | $0 |
| Auth | Privy Free, cap invites below 500 MAU | $0 |
| Agent | above | $5–18 |
| Errors, uptime | free tiers | $0 |
| **Total** | Helius is most of it | **≈ $61–77**, plus the Apple Developer Program (price not re-read today) |

Cheaper with more operating work: one Hetzner CPX22 (€16.99, available today) running `infra/prod` instead of Railway
saves little at this size and makes Nick the operator (patches, backups, Docker). Hetzner's cheaper CX23 (€5.99) and
CAX11 (€6.49) were both shown "not available" today, and the CAX11 is Arm, where Velocity and Bulk orders do not run.

## 11. Plans

### 11.1 ~100 testers on testnet

1. **Chain: the mainnet fork** (`infra/solana-fork`, x86_64). It is the only test chain with real xStocks mints,
   Jupiter routes and a test-USDC authority, so the faucet works there (the Mac's plain validator could not mint).
2. **Server:** one `XORR_ROLE=all` service from `server/` on an x86 host (Railway, `server/railway.json`; health check
   `/readyz`; Railway builds with Railpack and runs `npm start`, not the Dockerfile), `NODE_ENV=production` (developer
   sign-in off), `XORR_BETA_GATE=1`, and the memory measured here: a 768 MB service limit with
   `NODE_OPTIONS=--max-old-space-size=448`.
3. **Postgres:** Railway Postgres in the same project; `DATABASE_URL_UNPOOLED` = its direct URL.
4. **Mainnet reads:** a Helius key in `TRIAD_RPC`, `WORLD_RPC`, `PMAMM_RPC`, `MEMES_RPC`, `VELOCITY_RPC`, `ADRENA_RPC`,
   `GMTRADE_RPC`, `JUPPERPS_RPC` (the public RPC refused list scans at 100 users).
5. **Close the BLOCKED rows** from the smoke where they matter for testers: `XORR_KEEPER_PUBLIC_KEY` (XORR markets),
   `PREDICT_REGION_SECRET` and a geolocating edge (Jupiter prediction), a GeckoTerminal key or a longer meme cache.
6. **Keys:** the four `XORR_KEY_*` in Railway's secret store (RUNBOOK §4).
7. **Watch:** UptimeRobot on `/readyz` and `/health`; alert on no scheduler leader; `/metrics` daily.
8. **Rollout:** invite in waves of 25 beta codes. Before each wave, run `scripts/e2e/smoke.mjs` against a staging copy and
   check: cheap reads p95 < 50 ms server-side, error rate < 1 %, Helius credits on pace.

### 11.2 A cheap mainnet

1. The same image with `XORR_CHAIN=solana-mainnet` and `ALLOW_MAINNET=yes`; Helius Developer as `SOLANA_RPC_URL` and
   `HELIUS_API_KEY`; a free Jupiter key; Privy Free with invites capped at 450 MAU.
2. Run the CI (`.github/workflows/v2.yml`) green and the smoke's non-chain sections against staging before each deploy.
3. Start with low daily caps in the app's defaults; the SPL allowance is the hard ceiling.
4. Nightly `pg_dump` off the database host, 14 kept, one rehearsed restore (RUNBOOK §5f).
5. Add Sentry to the server before real money (today there is no error reporting beyond logs).
6. Split into API copies + a worker only when §9's triggers fire.
