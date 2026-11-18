# XORR system design: ~100 testnet users, then a bootstrapped mainnet

Written 2026-11-19. This sits on top of `docs/INFRA.md` (the production runbook, the 321-user load test and the
provider table verified on 2026-11-13) and `docs/v2/DOCKER.md` (running the backend locally in Docker).

Prices marked **verified 2026-11-19** were read on the vendor's own pricing page that day. Prices marked
**INFRA.md 2026-11-13** come from that file's table and were not re-read today. **Estimate** means arithmetic on
assumptions stated next to it, not a measured bill.

## 1. Architecture

```mermaid
flowchart TB
  subgraph Clients
    APP["Phone app (Expo / React Native)"]
    WEB["Web app (Next.js, web/)"]
    LAND["Landing (Next.js, landing/)"]
  end

  subgraph Server["XORR server (Hono, one image, XORR_ROLE = all | api | worker)"]
    API["HTTP API<br/>auth, markets, trade quote/send,<br/>predict, memes, crews, agent chat"]
    SCHED["Scheduler (30 s tick, one leader)<br/>strategy runs, price observations,<br/>meme series, Triad history, list warm-up"]
    AGENT["Agent<br/>(tool-calling LLM inside signed limits)"]
  end

  PG[("Postgres<br/>users, strategies, positions, crews,<br/>messages, idempotency, daily spend,<br/>prepared orders, price history")]

  subgraph Chain["Solana"]
    RPCT["Trading RPC<br/>(the fork / devnet on testnet,<br/>Helius on mainnet)"]
    RPCM["Mainnet read RPC<br/>(public, or Helius / *_RPC)"]
  end

  subgraph Venues["Venues and data"]
    JUP["Jupiter<br/>swaps, prices, Perps"]
    PERPS["Phoenix, Pacifica, Adrena,<br/>Velocity, Bullet, Bulk, GMTrade"]
    TRIAD["Triad (program + API),<br/>pm-AMM, World"]
    GECKO["GeckoTerminal, RugCheck<br/>(memes)"]
    PYTH["Pyth push accounts,<br/>Hyperliquid day reference"]
  end

  PRIVY["Privy (sign-in, embedded wallets)"]
  LLM["Anthropic (Claude Haiku 5.5)"]

  APP -- HTTPS --> API
  WEB -- HTTPS --> API
  LAND -. links .-> WEB
  APP -- signs its own transactions --> RPCT
  API --> PG
  SCHED --> PG
  API --> PRIVY
  API --> RPCT
  SCHED --> RPCT
  API --> RPCM
  SCHED --> RPCM
  API --> JUP
  API --> PERPS
  API --> TRIAD
  SCHED --> TRIAD
  API --> GECKO
  SCHED --> GECKO
  API --> PYTH
  AGENT --> LLM
  API --> AGENT
  SCHED --> AGENT
```

### Data flows

- **Sign-in.** The app signs in with Privy and sends a bearer on every request. The server verifies it with Privy.
  On a local or test chain, a developer bearer (`xorr-dev.<address>`) is accepted only when `XORR_DEV_AUTH=1`,
  `NODE_ENV` is not production, and the chain is not a mainnet.
- **A trade.**
  1. The app asks for a quote.
  2. The server prepares the transaction against the venue (Jupiter, a perps venue or Triad) and stores it in
     `prepared_orders`.
  3. The person signs it in their own wallet.
  4. The server broadcasts it, records the fill and returns a receipt.
  5. Any API copy can send an order that another copy prepared, and a retry gets the recorded outcome, never a second
     send.
- **The agent.**
  - The person signs a delegation on chain: a daily cap, a duration and an allowlist.
  - The scheduler's 30-second tick runs due strategies. The agent (an LLM with tools) proposes or places trades only
    inside those signed limits.
  - The daily spend is enforced in Postgres as well as on chain. A kill switch revokes the delegation.
- **Market data.**
  - Prices and lists come from each venue's API or program accounts, cached in process.
  - Triad's list is one program scan, served from its last result while the next one runs, and warmed at boot and
    every 5 minutes.
  - Chance history is read from Triad's fills on the public RPC, a few paced reads at a time.
  - Price observations and portfolio snapshots go to Postgres.
- **Crews.** Messages go to Postgres, and `pg_notify` wakes readers held on any API copy (held reads up to 25 s).

### What each piece costs

| Piece | Testnet (~100 users) | Bootstrapped mainnet (~100 users) |
| --- | --- | --- |
| Server (one `XORR_ROLE=all` process, ~250 MB RSS) | Railway usage, in the plan below | Railway usage, in the plan below |
| Postgres | Railway Postgres (usage) | Railway Postgres (usage) |
| Trading RPC | The fork's own validator (no metered calls) | Helius Developer **$49** |
| Mainnet read RPC | Public mainnet, or Helius Free ($0) | Helius Developer (same plan) |
| Auth | Privy Free, ≤ 499 MAU ($0) | Privy Free ($0 up to 499 MAU) |
| Agent | Haiku 5.5, about $6–18 | Haiku 5.5, about $6–18 |
| Venue and data APIs | Public endpoints ($0) | Public endpoints ($0). A Jupiter key only if its free limit binds |

## 2. Sizing for ~100 testnet users

### Measured

- **Load test** (`docs/LOADTEST.md`):
  - 321 virtual users made 13,079 requests in 173 s, which is 75.4 req/s. 0 errors.
  - p50 4 ms and p95 12 ms on everything except held reads.
  - Peak RSS was about 237 MB per process.
  - That is about **0.23 req/s for each user who has the app open**. The mix was deliberately busy.
- **Database:** the local development database is **17 MB** after a week of use. The largest table is
  `price_observations` at 3.7 MB, then reserve attestations (0.5 MB) and crew members (0.4 MB).

### Estimates for 100 users

**Requests.** All 100 open at once: 100 × 0.23 ≈ **23 req/s, ~1,400 req/min** (peak). A more realistic 20 open at a
time: **≈ 5 req/s, ~280 req/min**. The load test ran three times this peak on one instance at single-digit CPU.

**RPC calls:**

| Who | Calls |
| --- | --- |
| Health probe (cached 10 s) | ≤ 0.2 calls/s per process |
| Scheduler, Triad scans (warmed) | One `getProgramAccounts` per market and pool scan every 5 min. Every 60 s while someone has Predict open |
| Scheduler, Triad history | ≤ 18 `getTransaction` reads per 30 s tick, 450 ms apart, only while a market page asks: ≤ 0.6 calls/s |
| People | Balance reads, quotes and sends. Only the sends are bursty |

On the fork the trading calls cost nothing. On Helius Free, 1M credits a month averages **0.39 credits/s**. The
background reads alone sit near that, so a testnet that reads mainnet through Helius Free should expect to run out.
Leave the venue scans on the public RPC (`TRIAD_RPC` unset) or budget for Developer.

**Database:** 17 MB in a week of development across all tables. For 100 people, assume up to ~10× the write rate:
**well under 1 GB in a year**. A 1 GB volume is enough to start.

**One small VM is enough for the server.** Two layouts for testnet:

1. **The fork, as the hosted executor runs today:** server + Postgres + the mainnet-fork validator.
   - The validator is the heavy part. Assume **2–4 GB RAM** for a fork with the cloned accounts (estimate, not
     measured).
   - On Railway at $10/GB-month that is **$20–40** for the validator, plus ~$6–8 for the server and Postgres
     (INFRA.md's estimate).
   - On one VM with `docker compose --profile fork`, a 4 GB x86 box. Hetzner CX23 (2 vCPU / 4 GB) is **€5.99/mo**,
     but **every Hetzner cost-optimized type was "not available" today** (verified 2026-11-19).
   - DigitalOcean's largest verified basic droplet is 2 GB / 2 vCPU at **$18/mo** (verified 2026-11-19). That is
     likely too small for the fork plus Postgres; the 4 GB droplet's price was not checked.
2. **Devnet:** server + Postgres only, about **$6–8/mo** on Railway Hobby (INFRA.md). No validator to host, but devnet
   has no xStocks and no Jupiter liquidity, so trading is limited to what devnet has.

**Recommendation for 100 testnet users:** keep the fork (it's the only testnet where stocks, perps quotes and Jupiter
routes behave like mainnet). Run it on Railway beside the server, or on one 4 GB x86 VM once Hetzner has stock.

## 3. Bootstrapped mainnet plan (~100 real users)

| Line item | Choice | Monthly | Source |
| --- | --- | --- | --- |
| Hosting plan | Railway **Hobby**, includes $5 of usage | **$5** | verified 2026-11-19 ([pricing](https://railway.com/pricing)) |
| Server usage | 0.5 GB RAM avg at $10/GB + 0.1 vCPU avg at $20/vCPU | ≈ **$7** | rates verified 2026-11-19; RAM and CPU averages are an estimate (load test: 3–9 % of a core) |
| Postgres | Railway Postgres, 0.25 GB RAM + 1 GB volume at $0.15/GB | ≈ **$2.65** | rates verified 2026-11-19; that Postgres bills as plain usage is unverified (INFRA.md) |
| Egress | $0.05/GB | ≈ **$1–3** | rate verified 2026-11-19; volume is an estimate (responses not measured) |
| Solana RPC | Helius **Developer**: 10M credits, 50 RPS, 5 `sendTransaction`/s | **$49** | verified 2026-11-19 ([pricing](https://www.helius.dev/pricing)) |
| Auth | Privy **Developer (free)**, 0–499 MAU | **$0** | verified 2026-11-19 ([pricing](https://www.privy.io/pricing)) |
| Agent | Claude **Haiku 5.5**: $0.10 / MTok input, $0.50 / MTok output (prompts up to 100,000 tokens) | ≈ **$6–18** | prices verified 2026-11-19 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)); usage is an estimate, below |
| iOS distribution | Apple Developer Program, $99/yr | **$8.25** | INFRA.md 2026-11-13 |
| Errors, uptime | Sentry Developer, UptimeRobot Free | **$0** | INFRA.md 2026-11-13 |
| **Total** | Hobby's $5 includes the first $5 of usage, so hosting is $5 + (usage − $5) ≈ $10.65–12.65 | **≈ $74–88 / month** | sum of the lines above |

Railway usage comes to about $10.65–12.65 (server, Postgres, egress). Hobby's $5 covers the first $5 of it, so the
hosting bill is about **$11–13**. Helius
is over half the total. It is the one line not to cut on mainnet: the public RPC rate-limits sends and history reads,
and a trade that fails on a 429 is the worst experience in the app.

**Agent estimate.**
- Inputs:
  - A chat turn is capped at 400 output tokens (`server/src/bot/llm.ts`), with roughly 4,000 input tokens (system
    prompt, tool definitions, recent context). The input size is an estimate.
  - A strategy compose is capped at 4,000 output tokens (`strategy-market/compose.ts`).
- Per turn: 4,000 × $0.10/M + 400 × $0.50/M = **$0.0006**.
- Per month:
  - 100 users × 10 turns a day × 30 days = 30,000 turns ≈ **$18**.
  - At 3 turns a day, about **$6**.
  - A strategy compose (about 3k in, up to 4k out) costs about $0.0023. A hundred a month is $0.23.

**Cheaper, with more operating work:**
- **One VM with `infra/prod/docker-compose.yml`** replaces the Railway lines: about €6–9/mo at Hetzner when in stock,
  or DigitalOcean $6–18 (verified 2026-11-19). That saves ~$5–10 a month, and Nick becomes the operator: OS patches,
  backups and Docker upgrades. While travelling, Railway is worth the difference.
- **Credits.** AWS Activate Founders (up to $5,000, self-funded is fine) and Google for Startups Start ($2,000) would
  cover the hosting lines for a long time (INFRA.md 2026-11-13). Neither covers Helius or Privy.

## 4. Scaling triggers

| Watch | Trigger | Move | Cost step |
| --- | --- | --- | --- |
| **Privy MAU** | 450 monthly active users | Cap sign-ups or budget the next tier | **$0 → $299/mo** at the 500th MAU (Core, 500–2,499). This is the biggest step in the plan (verified 2026-11-19) |
| Helius credits / RPS | Gauge above 70 % mid-month, or 429s in the logs | Move scans off it (`TRIAD_RPC`, `MEMES_RPC`), then Business | $49 → **$499** (100M credits, 200 RPS) |
| Server CPU / latency | CPU > 60 % sustained, p95 > 300 ms on cheap reads, memory > 75 % | Phase 2 in INFRA.md: 2 API copies + 1 worker | + about $3–5 per copy on Railway (INFRA.md, unverified per-replica billing) |
| Postgres | > 1 GB or > 70 % of the volume | Grow the volume. Prune `price_observations` older than 90 days | $0.15/GB-month |
| Agent spend | > $50/mo | Cache the system prompt (Haiku 5.5 cache hits at $0.01/MTok), shorten context, cap turns per user per day | |
| Haiku prompt size | Any prompt over 100,000 tokens | That price row covers prompts up to 100k tokens; longer prompts are priced differently on the same page | |

## 5. Risks

- **RPC rate limits.** The public mainnet RPC throttles at about one `getTransaction` a second and refuses batches.
  Triad's chance history reads it a few transactions at a time and keeps partial progress on a 429. The Triad market
  list now serves its last scan while refreshing (`keptRead`), so a slow scan never blocks Predict. On mainnet, put
  the scans behind Helius or a venue-specific `*_RPC`, and keep the paced history reader.
- **History is sampled.** It reads ~90 transactions per market plus the newest 12, not every fill, so a chart is real
  but thinned. A paid archive RPC, or an indexer (Helius webhooks into Postgres), is the path to full history.
- **Key custody.** `XORR_KEY_DELEGATE` can move users' delegated USDC within their signed caps; `XORR_KEY_PAYER`
  pays fees.
  - Off localnet the server refuses to derive keys and refuses to boot without them.
  - Keep the four keys only in the platform's secret store and a password manager, never in the repo or an image
    (`.dockerignore` excludes `.keys/`, `*.key`, `*keypair*.json` and the keeper's key files).
  - Plan a rotation: a new delegate means every user re-delegates. Watch the fee payer's SOL balance on `/health`.
- **Single process.** Phase 1 runs HTTP and the scheduler in one process. A crash stops both until the platform
  restarts it. Held reads and the scheduler need an always-on instance, so free tiers that sleep can't host it.
- **The fork resets.** The testnet's test funds start over when the fork restarts each day. Testers must be told, and
  the app says so on Deposit.
- **Vendor cliffs.**
  - Privy's free tier ends at 499 MAU.
  - Hetzner's small VMs were out of stock today.
  - Railway's Postgres pricing as plain usage is unverified.
  - Re-check every price link before paying.
