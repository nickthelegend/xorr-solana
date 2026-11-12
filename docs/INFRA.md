# XORR v2 production infrastructure

Written 2026-11-13 for the 321-person closed beta. Nothing here is deployed yet. The files:

| File | What it is |
| --- | --- |
| [`server/Dockerfile`](../server/Dockerfile) | One image for every role. Multi-stage, `node:24-slim`, runs as `node` (uid 1000), `HEALTHCHECK` on `/livez` |
| [`server/.dockerignore`](../server/.dockerignore) | Keeps `.env*`, `.keys/`, `*.pem` and host `node_modules` out of the build context |
| [`infra/prod/docker-compose.yml`](../infra/prod/docker-compose.yml) | Postgres, one-shot `migrate`, `api-1` + `api-2` (`XORR_ROLE=api`), `worker` (`XORR_ROLE=worker`), Caddy |
| [`infra/prod/Caddyfile`](../infra/prod/Caddyfile) | TLS, optional stickiness per caller (`lb_policy header Authorization`), active checks on `/readyz`, passive failover, gzip/zstd, 1 MB body limit, 35 s upstream answers |
| [`infra/prod/.env.example`](../infra/prod/.env.example) | Variable names only |
| [`docs/LOADTEST.md`](LOADTEST.md) | 321 virtual users against two instances, with the real numbers |

**On `tsx`.** The server runs TypeScript directly (`npm start` = `tsx src/index.ts`), and `tsx` is a devDependency.
The image does not compile and does not ship the dev tree. A separate build stage installs only `tsx`, at the exact
version `package-lock.json` pins (4.23.13). The build fails if the two disagree. The server starts as
`node --import /opt/tsx/node_modules/tsx/dist/loader.mjs src/index.ts`. I tested that start form locally (it ran the
migration). The image itself has not been built: Docker was off-limits on this machine (see "Not verified").

## Architecture

```
                         phones (Expo app, 321 beta testers)
                                       │ HTTPS
                                       ▼
            ┌──────────────── load balancer ────────────────┐
            │ Caddy (compose)  or  the platform's proxy     │   active check  GET /readyz  every 5 s
            │ sticky (optional) · failover · 35 s answers   │   (never /health: it calls the RPC)
            └───────┬─────────────────────────┬─────────────┘
                    ▼                         ▼
            ┌──────────────┐          ┌──────────────┐          ┌──────────────────────┐
            │ api-1        │          │ api-2        │   ...    │ worker               │
            │ XORR_ROLE=api│          │ XORR_ROLE=api│          │ XORR_ROLE=worker     │
            │ all routes   │          │ all routes   │          │ scheduler + Mongo    │
            │ no scheduler │          │ no scheduler │          │ copy; /livez /readyz │
            └──┬───────┬───┘          └──┬───────┬───┘          └──┬────────┬──────────┘
               │ pool  │ LISTEN          │       │                 │ pool   │ advisory lock
               ▼       ▼                 ▼       ▼                 ▼        ▼ (session, direct)
            ┌─────────────────────────────────────────────────────────────────────────┐
            │ Postgres (DIRECT connection: LISTEN/NOTIFY and the lock need a session)  │
            │ users' data · idempotency keys · daily spend · crew messages · NOTIFY bus│
            └─────────────────────────────────────────────────────────────────────────┘
               │ every instance, outbound
               ▼
   Solana RPC (Helius) · Jupiter · Pyth/Hermes · price + chart APIs · Privy · Anthropic
```

Phase 1 (the beta's start) is the same picture with one box, `XORR_ROLE=all`: HTTP, the scheduler and the Mongo
copy in one process, with no load balancer of our own.

## What lives in each instance, and what is shared

Behind a load balancer, anything in process memory exists **once per copy**. Nothing below is wrong at 2–3 copies,
but the limits are N times looser than the code says, and caches are N times colder.

| Per instance (memory) | Where | Effect with N API copies |
| --- | --- | --- |
| Per-identity rate limit: 300 req/window general, 60/window upstream-metered, window 60 s (`RATE_LIMIT_*`) | `http/rate-limit.ts` | Behind Caddy a signed-in caller is pinned to one copy, so their limit holds as written until that copy fails over. Behind a proxy without stickiness (Railway) it is about N × the limit |
| Per-IP limit on `/market/*` and `/yield/supply`, 240/min | `app.ts` | About N × 240. It keys on the first `X-Forwarded-For` entry. Caddy overwrites a client-sent XFF, so behind Caddy that entry is the real address |
| RPC relay: 60 calls / 10 s per IP | `routes/rpcRelay.ts` | About N × 60 |
| Crew posting: 20 messages/min per user | `routes/crews.ts` (`posts`) | About N × 20 |
| Beta-member "yes" cache, 60 s | `routes/beta.ts` | Each copy does one DB read per member per minute. A revocation is not instant (and isn't meant to be) |
| Upstream HTTP cache, in-flight de-duplication, per-host spacing lanes | `http/get.ts` | Each copy asks upstream on its own. The 1.1 s spacing queue is per copy, so the shared upstream sees N × the rate |
| Price refresh every 25 s, chart and logo warm-up at boot | `routes/market.ts` (`warmMarketCache`, every role) | N + 1 processes poll the same price URL: about 2.4 req/min each |
| Pyth marks, logos, funded-by, observations, snapshot throttle | `market/pyth.ts`, `market/logos.ts`, `routes/funded-by.ts`, `market/observed.ts`, `routes/index.ts` | Cold per copy after a deploy. Correct either way |
| Meme landing-time samples, last 1000 (`/memes/latency`) | `venues/memes/latency.ts` | Each copy reports only the sends it broadcast, and says so ("Current server process") |
| Held crew reads (who is waiting on which crew) | `crew/live.ts` (`waiters`) | Local. The **wake** is shared: `pg_notify` reaches every copy's `LISTEN` |
| `/health` dependency probe, shared for `HEALTH_CACHE_MS` (10 s) | `routes/ops.ts` | Each copy probes the RPC at most twice per 10 s, however many phones ask: about 0.2 RPC calls/s per copy (Pyth's read is cached separately for 60 s). Before 2026-11-13 every call probed, about 21 RPC calls/s at 321 open phones |

| Shared (Postgres) | Why it is safe across copies |
| --- | --- |
| Every user row, strategy, position, crew, message, beta seat | One database |
| Idempotency keys (`idempotency` table) | A retried POST that lands on the other copy still gets the first answer |
| Daily spend caps (`daily_spend`) | Enforced in the database, not in memory |
| Scheduler leadership (`pg_try_advisory_lock`, `executor/leader.ts`) | Only one process ticks, even if two `worker`/`all` processes overlap in a deploy |
| Crew wake-ups (`LISTEN crew_messages` / `pg_notify`) | A post on api-1 wakes a reader held on api-2. The load test measured the post-to-reader time (LOADTEST.md) |
| Strategy run claims (unique period key) | A period can only be claimed once |
| Prepared orders between quote and send: trades 10 min, venue reviews 24 h (`prepared_orders`, `trade/prepared-store.ts`) | Any copy can send an order another copy prepared. One copy claims it (`UPDATE … WHERE claimed_at IS NULL`) and broadcasts; a retry on any other copy waits for the recorded outcome and gets the same receipt, never a second send. Expired rows are deleted. Before 2026-11-13 they lived in memory and round robin failed every other send as "Prepared trade unavailable" (`trade/prepared-orders.live.test.ts` prepares on one copy and sends through another) |

**Replicas are safe without sticky sessions.** Nothing a trade or a crew needs to be correct is held by one copy, so a proxy that cannot pin callers (Railway's) is fine at 2+ API replicas. Caddy still pins callers by their bearer token (`lb_policy header Authorization`); that is optional now and only keeps the per-identity rate limit at its written value. A copy that goes down moves its callers to another, and their prepared orders go with them.

**Database connections per process:** `PG_POOL_MAX` (default 10) + 1 readiness probe + 1 crew `LISTEN`, + 1 advisory
lock on the scheduler leader. Two API copies and one worker come to 3 × 12 + 1 = 37 at most, and one `all` instance
to 13. All of them must be **direct** (unpooled): `db/index.ts` prefers `DATABASE_URL_UNPOOLED` for the pool as well.

**A held `LISTEN` keeps a serverless database awake.** Each instance holds one `LISTEN` connection open, and the
scheduler ticks every 30 s. A Neon compute will therefore never autosuspend, so budget compute hours for 24 × 7.

## The cheapest production setup, in two phases

### Phase 1: one always-on instance + managed Postgres (start here)

- One instance, `XORR_ROLE=all` (the default): HTTP, scheduler and Mongo copy in one process. It needs about 250 MB of
  RSS; under the load test it peaked at 237 MB. Give it 512 MB.
- Managed Postgres with a direct URL in `DATABASE_URL_UNPOOLED`.
- The platform's own proxy and health check, pointed at **`/readyz`**. `railway.json` now says `/readyz`. It said
  `/health`, which answers 503 whenever the RPC, the fee payer's balance or Pyth is unhealthy, so a deploy could fail
  over an upstream wobble.
- `SHUTDOWN_READY_GRACE_MS=0`. Railway moves traffic to the new deployment before it signals the old one.

The load test supports this for 321 people. A single `all` instance plus one API copy handled the full 321-user mix
(~85 req/s) with 0 errors, a 12 ms p95 and ~8 % CPU each (LOADTEST.md). That is far under what one instance can take.

### Phase 2: 2+ API copies + 1 worker behind a load balancer (when needed)

Move when any of these is true: CPU above ~60 % sustained on the one instance, p95 above 300 ms on the cheap reads,
memory above ~75 %, or you need deploys with zero dropped requests (rolling across copies). On a VM, that move is
`infra/prod/docker-compose.yml` as written. On a platform, it is two services from the same image: `XORR_ROLE=api`
with replicas ≥ 2, and `XORR_ROLE=worker` with exactly one replica and no public domain.

Held reads: the load balancer must allow **≥ 30 s** responses (the app holds a read for 25 s). Caddy here allows 35 s.

## Providers: prices and free credits (verified 2026-11-13)

Every figure comes from the provider's own page, read on **2026-11-13** (WebSearch, then the official page). "Unverified"
means I couldn't confirm it on an official page that day. USD per month unless stated. Prices change, so re-check the
link before paying.

### Where the server runs

| Provider | Verified today | Link | Notes |
| --- | --- | --- | --- |
| **Railway** | Trial: $5 one-time, 30 days, no card. Free: $1/mo credit, 0.5 GB / 1 vCPU. **Hobby $5/mo including $5 of usage**, Pro $20 including $20. Usage: RAM $10/GB-mo, vCPU $20/vCPU-mo, volume $0.15/GB-mo, egress $0.05/GB | [pricing](https://railway.com/pricing), [plans](https://docs.railway.com/reference/pricing/plans) | `server/railway.json` already deploys here. Postgres billed as plain RAM/CPU/volume usage: **unverified**. Whether Hobby strictly needs a card: unverified (the docs mention a post-paid card) |
| Render | Free web service sleeps after 15 min idle (750 h/mo). Cheapest always-on: **$7/mo, 512 MB**. Postgres: free 1 GB **expires after 30 days**, paid from $6 (256 MB) / $19 (1 GB) | [pricing](https://render.com/pricing), [free](https://render.com/docs/free) | Sleeping breaks the scheduler and held reads, so free is not usable |
| Fly.io | shared-cpu-1x: 256 MB $2.19, **512 MB $3.69**, 1 GB $6.70. No free allowance for new orgs (trial $1 / 7 days). Bills under $5 waived for personal orgs. Managed Postgres from $38 | [pricing](https://docs.fly.io/about/pricing), [postgres](https://docs.fly.io/postgres) | Card after trial |
| Koyeb | Free: one 0.1 vCPU / 512 MB instance, **scales to zero after 1 h idle**. eco-micro 512 MB $2.68. Postgres free 5 h, Small $29.76 | [instances](https://www.koyeb.com/docs/reference/instances), [pricing](https://www.koyeb.com/pricing) | Scale-to-zero breaks the scheduler |
| Google Cloud | Trial **$300 / 90 days** (card). Cloud Run free tier: 2M requests, 180k vCPU-s, 360k GiB-s a month | [free](https://docs.cloud.google.com/free/docs/free-cloud-features) | An always-on instance (min-instances 1, CPU always on) goes past the free tier |
| AWS | Free plan: **$100 at signup + up to $100 more** for onboarding tasks, 6 months | [free](https://aws.amazon.com/free/) | Card requirement and change date: unverified |
| Azure | Free account: **$200 / 30 days** + 12 months of free services (card) | [free account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account) | |
| DigitalOcean | Droplet **$4** (512 MiB) / **$6** (1 GiB). App Platform $5 (512 MiB). Managed Postgres $15.15 (1 GiB) | [droplets](https://www.digitalocean.com/pricing/droplets), [app platform](https://www.digitalocean.com/pricing/app-platform), [databases](https://www.digitalocean.com/pricing/managed-databases) | |
| Oracle Cloud Always Free | Ampere A1: **2 OCPU + 12 GB in total**, 2 AMD micro VMs, 200 GB block, 10 TB egress | [always free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) | **Idle instances are reclaimed after 7 days** below 20 % CPU / network / memory, and this app idles below that. "Out of host capacity" is common. Card: unverified. Fine as a spare, not as the only production box |
| Hetzner Cloud | CX23 (2 vCPU / 4 GB) **€5.99**, CAX11 (2 Ampere / 4 GB) **€6.49**, CPX02 (1 vCPU / 1 GB) €5.49–6.49, excl. VAT | [cost-optimized](https://www.hetzner.com/cloud/cost-optimized), [regular](https://www.hetzner.com/cloud/regular-performance) | **All three showed "not available" today.** 2026 price rises are reported only by third parties: unverified. The cheapest VM for the compose stack *when in stock* |

### Postgres

| Provider | Verified today | Link | Fit for XORR |
| --- | --- | --- | --- |
| Railway Postgres | Same project, private network, billed as usage (unverified, see above) | [railway](https://railway.com/pricing) | Direct connection, so LISTEN and the advisory lock work. No compute-hour meter |
| **Neon** | Free: **100 CU-hours / project / month**, suspends after 5 min idle, 5 GB egress, no card. Launch: no minimum, **$0.106 / CU-hour**, $0.35/GB-mo | [pricing](https://neon.com/pricing) | **Free won't last the month here.** The crew `LISTEN` and the 30 s scheduler keep the compute awake all the time: 0.25 CU × 730 h ≈ 183 CU-h. On Launch that is about 183 × $0.106 ≈ **$19.4/mo** + storage. Free storage size: the page's wording was unclear (unverified) |
| Supabase | Free: **500 MB**, pauses after 7 days of inactivity, 2 projects. Pro from $25 (includes $10 compute credit) | [pricing](https://supabase.com/pricing) | Free compute is a fixed instance, not metered. The app is never idle for 7 days. Direct connections are IPv6-only without the IPv4 add-on: **unverified**, check before choosing |
| Render / DO / Fly | $6 / $15.15 / $38 (above) | | |

### The rest of the stack

| Service | Verified today | Link | For 321 people |
| --- | --- | --- | --- |
| **Helius** (Solana RPC) | Free: **1M credits/mo, 10 RPS**, `sendTransaction` 1/s, no card. Developer **$49**: 10M credits, 50 RPS | [pricing](https://www.helius.dev/pricing) | Start on Free. With `/health` cached (fixed today, below), health checks cost 0.2 RPC/s per copy. Move to Developer when you see 429s or the monthly credit gauge runs fast |
| **Privy** | Free **up to 499 MAU**. Core $299/mo for 500–2,499 | [pricing](https://www.privy.io/pricing) | 321 fits Free. The **500th** monthly user costs $299/mo, so cap the beta below that |
| **Expo EAS** | Free: **15 Android + 15 iOS builds**, 1,000 update MAU. Starter $19 (+$45 build credit, 3k MAU) | [pricing](https://expo.dev/pricing) | Whether the 15 builds reset monthly: unverified. Build locally (`eas build --local`) if you run out |
| **Apple Developer Program** | **$99 / year**. TestFlight: up to **10,000 external** + 100 internal testers. The first external build goes through Beta App Review | [program](https://developer.apple.com/programs/whats-included/), [TestFlight](https://developer.apple.com/testflight/) | Submit the first build for beta review days ahead of the invite date |
| **Sentry** | Developer (free): **5k errors/mo**, 1 user, 30-day retention. Team $29 | [pricing](https://sentry.io/pricing/) | Enough for the beta |
| Better Stack | Free: **10 monitors + heartbeats in total, 3-min checks**, 1 status page, Slack/email alerts | [pricing](https://betterstack.com/pricing) | A heartbeat can watch the scheduler |
| UptimeRobot | Free: **50 monitors, 5-min interval**, 1 status page, "personal and commercial" use. Solo $9/mo (annual) | [pricing](https://uptimerobot.com/pricing/) | |

### Free credits and startup programs

| Program | Verified today | Eligibility | Link |
| --- | --- | --- | --- |
| **AWS Activate Founders** | Up to **$5,000** (starts at $1,000) | **Self-funded OK**, pre-Series B, founded < 10 years ago, Paid-tier account | [activate](https://aws.amazon.com/startups/credits) |
| AWS Activate Portfolio | Up to $200,000 | Needs an Org ID from an accelerator, VC or angel | same |
| **Google for Startups Cloud** | Start tier **$2,000**. Scale $200,000 / AI $350,000 over 2 years | Start: founded in the last 2 years, a working MVP, plans to raise. Scale: a known pre-seed–Series A investor, a working website. Crypto mining and non-compliant token issuers excluded | [benefits](https://cloud.google.com/startup/benefits) |
| **Microsoft for Startups** | **Changed 2025-07-02** ("Founders Hub" retired). Self-service: **$1,000 (90 days) + $4,000 (180 days)** after business verification. Investor track from $100,000, by referral code only | Business verification | [changes](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups). The marketing page's "up to $150,000" vs the docs' "$100k": unverified |
| DigitalOcean Hatch | **Applications paused**, relaunch in early 2027 | Partner referral, ≤ $10M raised | [hatch](https://www.digitalocean.com/hatch) |
| GCP / AWS / Azure trials | $300 / 90 d, $100 + $100 / 6 mo, $200 / 30 d | Card | above |

**Apply first:** AWS Activate Founders (self-funded is enough) and Google for Startups Start ($2k). Neither needs an
investor, and together they pay for Phase 2 on a hyperscaler for a long time. Microsoft's self-service $1k + $4k
comes next, if XORR has a registered business to verify. None of these is needed to launch on the stack below.

## Recommended stack for the beta

| Piece | Choice | Monthly cost |
| --- | --- | --- |
| Server | **Railway Hobby**, one service, `XORR_ROLE=all`, 512 MB, health check `/readyz` (`server/railway.json`) | $5 plan including $5 usage (below) |
| Postgres | **Railway Postgres** in the same project, `DATABASE_URL_UNPOOLED` = its private direct URL | (in the same usage) |
| Solana RPC | Helius Free → Developer if throttled | $0 → $49 |
| Auth | Privy Free (≤ 499 MAU) | $0 |
| App builds | Expo Free | $0 |
| iOS distribution | Apple Developer Program, TestFlight | $99/yr ≈ $8.25 |
| Errors | Sentry Developer | $0 |
| Uptime | UptimeRobot Free (or Better Stack Free for 3-min checks) | $0 |

**Railway usage, estimated from today's rates** (the usage itself isn't measured on Railway yet). Server ~0.25 GB
average RAM is $2.50, plus ~0.05 vCPU average (load test: 3–9 % of one core at full beta load) is $1. Postgres
~0.25 GB is $2.50, plus a little CPU and a 1 GB volume at $0.15. That's about **$6–7 of usage, a $6–8 bill on
Hobby**. Egress at $0.05/GB isn't in that figure, because response sizes weren't measured. Expect a few dollars.

**Total: about $14–17/month** including Apple, or **about $63–66** once Helius Developer is needed. Neon instead of
Railway Postgres adds about $19 (compute never sleeps, above).

**Why not cheaper:** the compose stack on a €6 Hetzner box is cheaper once two copies are needed, but it makes Nick
the operator (OS patches, backups, Docker) while he travels. Hetzner's small types were also out of stock today. Fly
at $3.69 needs a $38 Postgres. Free tiers that sleep (Render, Koyeb) break the scheduler and the crew room's held reads.

**Phase 2 on the same provider:** on Railway, a second service from the same repo with `XORR_ROLE=worker` (no domain,
1 replica), and the web service set to `XORR_ROLE=api` with 2 replicas. Each replica should bill its own RAM (unverified), so about +$3–5
per copy. On credits: Cloud Run (API, min 2 instances) + Cloud SQL, or the compose stack on one EC2/GCE VM.

## Deploy runbook

### 1. Environment (names only; the full list with notes is `infra/prod/.env.example`)

Required for the beta:

- Database: `DATABASE_URL_UNPOOLED` (direct), and `DATABASE_URL` (pooled, optional).
- Chain: `XORR_CHAIN`, `ALLOW_MAINNET` (exactly `yes` on `solana-mainnet`), `SOLANA_RPC_URL` (Helius).
- Server keys: `XORR_KEY_DELEGATE`, `XORR_KEY_PAYER`, `XORR_KEY_DEV_OWNER`, `XORR_KEY_VENUE_VAULT`. Off localnet the
  server refuses to derive a key and refuses to boot without one when it is used.
- Auth: `PRIVY_APP_ID`, `PRIVY_APP_SECRET`, and `OPERATOR_TOKEN` for `/ops/*`. There is no `OPS_TOKEN` variable.
- Beta: `XORR_BETA_GATE=1`.
- Agent: `ANTHROPIC_API_KEY` (or `OPENROUTER_API_KEY`).
- Ops: `XORR_BUILD_SHA` (shown by `/health`), and `NODE_ENV=production`, which also turns dev sign-in off.
- Process: `XORR_ROLE` (`all` / `api` / `worker`) and `SHUTDOWN_READY_GRACE_MS` (0 on Railway, 6000 behind Caddy).
- CORS: `ALLOWED_ORIGINS` only if a browser client calls the API. The native app doesn't need it.

**Never leave a `NAME=` line empty.** An empty value is an empty string, not "unset". `RATE_LIMIT_GENERAL=` makes
the limit 0, and `SOLANA_RPC_URL=` makes an RPC with no address. Leave unused names commented out.

### 2. Migrations

- Railway: `preDeployCommand: npm run migrate` (already in `server/railway.json`). It runs before the new deployment
  takes traffic, and a failed migration stops the deploy.
- Compose: the `migrate` service runs `src/db/migrate.ts` once. Every server waits for it to exit 0
  (`service_completed_successfully`).
- Migrations are recorded in `schema_migrations`, so re-running them costs nothing. They run with no statement timeout.
  Write them **additive**: add columns and tables, and never drop or rename one in the same deploy that stops using it.
  Rollback (below) runs the previous image against the new schema.

### 3. Health checks

| Probe | Meaning | Who uses it |
| --- | --- | --- |
| `GET /livez` | Process is up. No I/O | Docker `HEALTHCHECK` (restart on failure) |
| `GET /readyz` | Postgres answers `SELECT 1` within 2 s and the copy is not draining | Load balancer / platform health check |
| `GET /health` | Full report: DB, RPC, fee payer, Pyth, Tessera | People, the app's status screen, the uptime monitor |

### 4. Deploy (compose on a VM)

```bash
git -C xorr-v2 pull --ff-only
docker compose -f infra/prod/docker-compose.yml build
docker compose -f infra/prod/docker-compose.yml run --rm migrate
docker compose -f infra/prod/docker-compose.yml up -d --no-deps api-1
# wait for /readyz on api-1 (Caddy puts it back), then:
docker compose -f infra/prod/docker-compose.yml up -d --no-deps api-2
docker compose -f infra/prod/docker-compose.yml up -d --no-deps worker
```

One copy at a time. On SIGTERM, `/readyz` turns 503 at once. The copy keeps serving for 6 s, so Caddy's 5 s check sees
it, then drains in-flight scheduled runs for up to 10 s (`stop_grace_period: 25s`). A crew read still held at that
point is cut, and the app reads again after 3 s. The worker restarts last. While it is down, nobody ticks, and the new
worker takes the advisory lock as soon as it starts.

Tag every image you deploy (`XORR_IMAGE_TAG=<git sha>`), so rollback has something to roll back to.

### 5. Rollback

- Railway: Deployments → the last good deployment → **Redeploy**. Migrations are additive, so the old build runs on
  the new schema.
- Compose: `XORR_IMAGE_TAG=<previous sha> docker compose -f infra/prod/docker-compose.yml up -d --no-build api-1 api-2 worker`.
- Never roll back by restoring the database. That loses every trade and message since the backup. Restore only for data
  loss.

### 6. Backups

- Managed Postgres: the provider's point-in-time restore. Free tiers keep a short history, so check the window on the
  plan you pick before the beta starts.
- Plus a nightly logical dump you control, kept off the database host:
  `pg_dump --format=custom "$DATABASE_URL_UNPOOLED" > xorr-$(date -u +%F).dump`. Keep 14. Rehearse a restore once into a
  scratch database (`pg_restore -d <scratch> xorr-….dump`) before the beta opens.
- Compose: `docker compose -f infra/prod/docker-compose.yml exec -T postgres pg_dump -U xorr -Fc xorr > xorr-$(date -u +%F).dump`
  from cron on the VM, then copy it elsewhere (object storage).
- The server keys (`XORR_KEY_*`) are not in the database. Keep them in a password manager. Losing the delegate key
  means users must re-delegate.

### 7. Alerts (all have free tiers; see the pricing section)

- **Uptime:** an HTTP monitor on `https://<domain>/readyz` every 1–5 min, and a second on `/health` that alerts on 503.
  That one catches the RPC, the fee payer running low and Pyth.
- **Errors:** Sentry for the app (Expo) and the server. The server does not have the Sentry SDK yet: add `@sentry/node`
  before the beta, or rely on the platform's log alerts.
- **Logs:** request logs carry a request id (`[abcd1234] GET /path 200 3ms`). Set the platform's log alert on
  `idle client error`, `crew listener lost`, `[leader]` and `SIGTERM`.
- **Scheduler:** `/readyz` on the worker reports `scheduler: leader | standby`. Alert if no process reports `leader`
  for 5 minutes.
- **Fee payer:** `/health` reports its SOL balance. Top it up before it is the reason trades fail.

## Not verified here

- The Docker image was **not built** and the compose stack was **not started**. The Mac is low on memory and disk, so
  colima/Docker stayed off. `docker compose config` validated the compose file. The image's start command
  (`node --import …/tsx/dist/loader.mjs`) ran locally on Node 26 (the image uses Node 24). The first real build should
  happen on a CI runner or the target host.
- The Caddyfile was reviewed by hand against Caddy 2.10's directives (no `caddy validate`: Caddy isn't installed here).
- No provider deployment was made.
