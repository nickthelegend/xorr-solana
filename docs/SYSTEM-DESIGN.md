# XORR system design: every service

One page per question a reviewer asks: what runs, where it runs, what it holds, how it is checked and how it fails.
The deep version (flows, the 56-table data model, the 2026-11-19 load test, costs) is
[docs/v2/SYSTEM-DESIGN.md](v2/SYSTEM-DESIGN.md); the deploy runbook is [docs/v2/RUNBOOK.md](v2/RUNBOOK.md); the
local Docker stack is [docs/v2/DOCKER.md](v2/DOCKER.md); mainnet money and commands are [docs/MAINNET.md](MAINNET.md).

This entry is **Solana only**. The repository also holds the Base build (`contracts/`, `subgraph/`, `subgraph-aqua/`,
`infra/base-fork/`); none of it runs in the Solana deployment and it is listed at the end only so nothing is unexplained.

## The shape

```mermaid
flowchart LR
  subgraph Clients
    APP["Phone app<br/>Expo (app/, src/)"]
    WEB["Web app<br/>Next.js (web/)"]
    LAND["Landing + waitlist<br/>Next.js (landing/)"]
    PAD["xorrpad desk + pad<br/>(xorrpad repo)"]
    MCPC["MCP clients"]
  end
  CADDY["Caddy (prod)<br/>TLS, /readyz"]
  subgraph Server["server image (server/Dockerfile)"]
    API["api: Hono HTTP + /mcp"]
    WRK["worker: 30 s scheduler<br/>(leader lock)"]
    MIG["migrate (one shot)"]
  end
  PG[("Postgres 17")]
  KEEP["keeper (same image)<br/>XORR Markets, devnet"]
  RPC["Solana RPC<br/>(XORR proxy on mainnet)"]
  VEN["Venues: Jupiter, Phoenix,<br/>pm-AMM, Triad, Pyth, ..."]
  PRIVY["Privy"]
  LLM["Anthropic Haiku"]

  APP & WEB & PAD & MCPC --> CADDY --> API
  LAND -. links .-> WEB
  LAND --> WLDB[("waitlist Postgres")]
  API & WRK --> PG
  MIG --> PG
  API & WRK --> RPC & VEN
  API --> PRIVY & LLM
  KEEP --> RPC
  KEEP --> VEN
  APP & WEB -- "user signs own tx" --> RPC
```

The rule that shapes everything: **the server never holds a user's key.** A user's trade is built and simulated by
the server, signed in the user's wallet (Privy embedded wallet, a Solana wallet, or the xorrpad), and sent. The only
server-side signers are the delegate (inside on-chain limits the user signed) and, in its own container, the keeper's
devnet market creator.

## Services

| Service | Code | Image | Port | State it holds | Health | Runs today |
|---|---|---|---|---|---|---|
| Phone app | `app/`, `src/` | EAS build (`eas.json`), not Docker | — | Device keychain (session), nothing else | — | Dev builds; v1 store build |
| Web app | `web/` | `web/Dockerfile` (standalone Next, `node` user) | 8736 | None (browser session only) | `GET /login` < 500 | v1 on Vercel (`npm run deploy:web:solana`) |
| Landing + waitlist | `landing/` | `landing/Dockerfile` | 3000 | Waitlist rows in its own Postgres (`DATABASE_URL`) | `GET /` < 500 | xorr.finance (Vercel) |
| API | `server/src/app.ts` | `server/Dockerfile`, `XORR_ROLE=api` | 8787 (8732 local) | In-process caches, rate-limit buckets | `/livez` (no I/O), `/readyz` (`SELECT 1` ≤ 2 s) | v1 at api.xorr.finance (Railway, `server/railway.json`) |
| Worker | `server/src/executor/scheduler.ts` | same image, `XORR_ROLE=worker` | none | None beyond Postgres | leader log line, `/metrics` on api | `XORR_ROLE=all` in one process for the beta |
| Migrate | `server/src/db/migrate.ts` | same image, one shot | — | Applies `schema.sql` + migrations, exits 0 | exit code | before every deploy |
| MCP | `server/src/mcp/routes.ts` | inside the API (`POST /mcp`) | API's | None; read-only tools over public data | API's | with the API |
| Postgres | — | `postgres:17-bookworm` | 5432 (5433 local) | Everything durable: users, strategies, positions, idempotency, LISTEN/NOTIFY bus, advisory lock | `pg_isready` | Docker locally; managed in prod (INFRA.md) |
| Caddy | `infra/prod/Caddyfile` | `caddy:2.10-alpine` | 443 | TLS certificates | upstream `/readyz` every 5 s | prod compose only |
| Keeper | `server/keeper/` | server image, `node keeper/run.mjs` | none | `state/`, `resolutions/` (volumes); reads the creator key file read-only | its log + state files | **BLOCKED**: needs a devnet creator funded with devnet SOL (Nick; the faucet has a CAPTCHA) |
| Mainnet fork | `infra/solana-fork/` | `infra/solana-fork/Dockerfile` (x86) | 8080 (8898 local) | Fork ledger volume | RPC `getHealth` | rehearsals only |

Compose: `docker compose up -d --build` runs Postgres, migrate and the server. `--profile web` adds the web app and
landing; `--profile keeper` adds the keeper; `--profile fork` adds the mainnet fork. Production layout (two API copies,
one worker, Caddy) is `infra/prod/docker-compose.yml`.

## How each service fails, and what the user sees

| Failure | Detected by | What happens | What the user sees |
|---|---|---|---|
| API copy wedged | `/livez` healthcheck | Docker restarts it; Caddy drops it after one failed `/readyz` | Requests go to the other copy |
| Postgres slow or down | `/readyz` 503 | Copies leave the pool; the scheduler skips ticks, never double-runs | "Service unavailable", retry |
| Two workers | Postgres advisory lock | Only the lock holder ticks | Nothing |
| RPC rate limit or wrong node | adapters fail loudly; trade pipeline re-simulates only on `BlockhashNotFound` | The trade is not sent | An error instead of a review; nothing is signed |
| A venue changes its API | schema hash checks (Bullet), simulation before signing | That venue's builder throws "integration requires review"; other venues continue | An error for that venue only |
| Missing key or account | boot guards (`ALLOW_MAINNET`, venue env names) | The route answers 503 "Setup required: <NAME>" | "Setup required", never a fake fill |
| Keeper key missing | compose bind with `create_host_path: false`; `chain.mjs` mode 0600 check | The keeper does not start | The XORR Markets reads answer "Setup required: XORR_KEEPER_PUBLIC_KEY" (`keeper/paths.mjs`) |
| Keeper pointed at mainnet | genesis + mint guards before key access and before every send | Refuses | — |

## Secrets

- Images never contain a secret: each service has a `.dockerignore` that drops `.env*`, key files and `node_modules`.
- Server keys and tokens arrive as environment variables by name (`infra/prod/.env.example` lists the names).
- Web `NEXT_PUBLIC_*` values are public by design and are build arguments; developer sign-in is never a build argument.
- The keeper's signing file is mounted into the keeper container only, read-only. The HTTP process never imports
  `chain.mjs`, `run.mjs`, `keygen.mjs` or `fund.mjs` (`server/keeper/README.md`).
- Mainnet RPC with a key is the XORR proxy (api.xorr.finance), passed by variable name only.

## Scaling, in the order it is needed

1. Beta (~100 testers): one `XORR_ROLE=all` container + managed Postgres, measured on 2026-11-19
   ([LOAD-TEST](v2/LOAD-TEST-2026-11-19.md)).
2. More traffic: `api` copies behind Caddy + one `worker`; the advisory lock already guarantees one scheduler.
3. Heavy reads: venue lists and prices are cached per process; the next step is a shared cache, not more Postgres.

## What was built and run, and what was not

| Item | Status |
|---|---|
| `server/Dockerfile` image, local compose, smoke + 100-user load test | Built and run 2026-11-19 ([DOCKER.md](v2/DOCKER.md)) |
| `docker compose config` for the default, `web` and `keeper` profiles | Validated 2026-11-29 |
| `web/Dockerfile`, `landing/Dockerfile`, the keeper service | Written 2026-11-29; **not built yet**: the Docker daemon answered 500 and the Mac was out of swap that evening |
| Keeper lifecycle on devnet | BLOCKED on devnet SOL for the creator (Nick) |

## Not part of the Solana deployment

`contracts/` (Foundry, Base), `subgraph/` and `subgraph-aqua/` (The Graph on Base), `infra/base-fork/` (Anvil fork of
Base). They belong to the Base build of XORR and are never started by the Solana compose files.
