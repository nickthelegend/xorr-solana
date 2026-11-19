# XORR v2 runbook: deploy, roll back, migrate, rotate keys, incidents

Written 2026-11-19. It covers the v2 backend (`server/`, one image, roles `all | api | worker`). Read it with
`docs/v2/SYSTEM-DESIGN.md` (what each piece is) and `docs/v2/DOCKER.md` (the local stack that ran today). The older
`docs/RUNBOOK.md` and `docs/INFRA.md` cover the Base-era stack; where they disagree with this file, this file wins for v2.

Every command here either ran on 2026-11-19 (marked **ran**) or is the documented form of one that did, with the
change named. Nothing in this file prints a secret: keys are referred to by variable name only.

## 0. Where things run

| Environment | Server | Postgres | Chain RPC | Who deploys |
| --- | --- | --- | --- | --- |
| Local (this Mac) | `docker compose` project `xorr-local`, `127.0.0.1:8742` | container, `127.0.0.1:5433` | the Mac's `solana-test-validator`, `host.docker.internal:8899` | you |
| Testnet (~100 testers) | Railway service from `server/` (`server/railway.json`), or `infra/prod` on one VM | Railway Postgres (direct URL) | the mainnet fork (`infra/solana-fork`) | Nick |
| Mainnet | same image, `XORR_CHAIN=solana-mainnet`, `ALLOW_MAINNET=yes` | managed Postgres | Helius | Nick, deliberately |

Locally and on a VM the server is the Docker image (`server/Dockerfile`). Railway does not use that file:
`server/railway.json` builds `server/` with Railpack and starts `npm start` (tsx), with `npm run migrate` as the
pre-deploy command and `/readyz` as the health check. The code is the same; only the build and the environment differ.

## 1. Deploy

### 1a. Local Docker (ran)

```bash
cd xorr-v2
docker compose up -d --build        # postgres, then the one-shot migrate, then the server
docker compose ps                   # migrate "Exited (0)", postgres and server "healthy"
curl -s 127.0.0.1:8742/readyz       # {"ready":true,"role":"all","scheduler":"leader",...}
node scripts/e2e/smoke.mjs          # the pass/fail table; exit 1 on any FAIL
```

Check memory first on the 16 GB Mac (`memory_pressure`, `sysctl vm.swapusage`). The build needs about 5 minutes the
first time and 10–15 s after a source change (only the `src` layer is rebuilt).

### 1b. Railway (testnet or mainnet)

1. Set the variables in the service (names: `infra/prod/.env.example` and `docs/INFRA.md` §1). Never leave a `NAME=`
   empty: an empty value is an empty string, not "unset".
2. Push the branch Railway watches. `server/railway.json` runs `npm run migrate` as the pre-deploy command, so a failed
   migration stops the deploy before traffic moves.
3. The health check is `/readyz` (Postgres `SELECT 1` and not draining), never `/health`, which answers 503 when an
   upstream such as the RPC or Pyth is unhealthy.
4. After it is live, run the smoke against it with a developer bearer only where dev sign-in is allowed (never in
   production): `node scripts/e2e/smoke.mjs --api https://<host> --skip-chain`. In production dev sign-in is off, so
   use the app itself and `/health`.

### 1c. One VM with `infra/prod` (two API copies, a worker, Caddy)

```bash
XORR_IMAGE_TAG=$(git rev-parse --short HEAD)
docker compose -f infra/prod/docker-compose.yml build
docker compose -f infra/prod/docker-compose.yml run --rm migrate
docker compose -f infra/prod/docker-compose.yml up -d --no-deps api-1     # wait for /readyz through Caddy
docker compose -f infra/prod/docker-compose.yml up -d --no-deps api-2
docker compose -f infra/prod/docker-compose.yml up -d --no-deps worker
```

One copy at a time. On SIGTERM a copy turns `/readyz` 503, keeps serving for `SHUTDOWN_READY_GRACE_MS` (6 s behind
Caddy), drains scheduled runs for up to 10 s and exits (`stop_grace_period: 25s`). The worker goes last; while it is
down nobody ticks, and the new worker takes the advisory lock as soon as it starts.

**Architecture:** the image runs on linux/arm64 since 2026-11-19 (Velocity and Bulk load their native SDKs lazily, so
an ARM host boots), but on ARM Linux Velocity's reads and Bulk's order preparation are unavailable: neither ships a
linux-arm64 binary. Prefer an x86_64 host for testnet and mainnet.

## 2. Roll back

- **Railway:** Deployments → the last good deployment → Redeploy.
- **Compose:** `XORR_IMAGE_TAG=<previous sha> docker compose -f infra/prod/docker-compose.yml up -d --no-build api-1 api-2 worker`.
- **Local:** `git checkout <good commit> -- server && docker compose up -d --build server`, or keep the previous image
  tagged (`docker tag xorr-server:local xorr-server:<sha>` before rebuilding).

Migrations are additive (§3), so the previous image runs on the newer schema. **Never roll back by restoring the
database**: that loses every trade, message and audit entry since the dump. Restore only for data loss (§5f).

## 3. Migrate

- Migrations live in `server/src/db/migrations/` and are applied in order by `src/db/migrate.ts` (`schema.sql` first,
  then each file not yet in `schema_migrations`). Re-running is free. On 2026-11-19 a fresh database took all 55
  migrations in one run of the `migrate` container (**ran**), which then listed the 56 tables it made.
- Name a new one with `cd server && npx tsx src/db/new-migration.ts <what-it-does>` (prints a timestamped filename).
- **Additive only in one deploy:** add tables and nullable columns; never drop or rename something the running image
  still reads. Drop it one deploy later.
- Run it: locally `docker compose run --rm migrate` (or `docker compose up -d`, which runs it first); Railway runs it as
  the pre-deploy command; compose on a VM `docker compose -f infra/prod/docker-compose.yml run --rm migrate`.
- Long migrations: there is no statement timeout on the migration connection. Create big indexes `CONCURRENTLY` in a
  migration of their own.

## 4. Rotate keys and secrets

All of these are environment variables. Rotate in the platform's secret store, then redeploy (Railway restarts the
service; compose: `up -d` the affected services). Locally they live in the gitignored `.env.docker`.

| Secret | Variable(s) | Effect of rotating | Steps |
| --- | --- | --- | --- |
| Privy app secret | `PRIVY_APP_SECRET` (`PRIVY_APP_ID` is public) | None for users: bearer tokens are verified with Privy's public key | New secret in the Privy dashboard → set → redeploy → revoke the old one |
| Anthropic key | `ANTHROPIC_API_KEY` | Agent voice and strategy compose pause for the redeploy | New key in the console → set → redeploy → delete the old key |
| Helius key | `HELIUS_API_KEY`, and any `*_RPC` URL that embeds it | RPC calls fail until redeployed | New key → update every URL that carries it → redeploy |
| Operator token | `OPERATOR_TOKEN` (`/ops/*`) | Only operator calls | Generate 32+ random bytes → set → redeploy |
| Agent API keys | rows in `agent_keys` (sha256 only) | That agent's machine calls | Issue a new key, then revoke the old row |
| **Fee payer** | `XORR_KEY_PAYER` | Sends need SOL in the new payer | Fund the new key, set it, redeploy, sweep the old one's SOL |
| **Venue vault** | `XORR_KEY_VENUE_VAULT` | In-flight venue transfers | Drain to the new vault after redeploy |
| **Delegate** | `XORR_KEY_DELEGATE` | **Every user must re-delegate**: their SPL approvals name the old key | Only for a compromise (§5e). Announce, set the new key, redeploy; the app shows "permission needs renewing" |
| Dev owner | `XORR_KEY_DEV_OWNER` | Test chains only | Set and redeploy |

Off localnet and the fork the server refuses to derive keys (`server/src/solana/keys.ts`) and refuses to boot without the
ones it uses. Keep the four `XORR_KEY_*` only in the secret store and a password manager; `.dockerignore` keeps key
files out of every image.

## 5. Incidents

Start with three reads; none needs a shell on the host:

```bash
curl -s https://<host>/readyz      # is this copy taking traffic, and is it the scheduler leader?
curl -s https://<host>/health      # every dependency with status and latency
curl -s https://<host>/metrics     # JSON aggregates (not Prometheus)
```

Logs carry a request id on every line (`[abcd1234] GET /path 200 3ms`); a client that sends `x-request-id` gets it back.

### 5a. `/readyz` is 503

Postgres did not answer `SELECT 1` within 2 s, or the copy is draining. Check the database first (Railway: the Postgres
service's metrics; compose: `docker compose exec postgres pg_isready -U xorr`). Connections per copy: `PG_POOL_MAX`
(default 10) + 1 readiness + 1 crew `LISTEN` (+1 advisory lock on the leader). Measured on 2026-11-19 under 100 users:
see `docs/v2/LOAD-TEST-2026-11-19.md`.

### 5b. `/health` degraded or down

| Dependency | Typical cause | Action |
| --- | --- | --- |
| `rpc` (critical) | RPC down or rate-limited | Check the provider's status; move venue scans off it (`TRIAD_RPC`, `MEMES_RPC`, `PMAMM_RPC`…) |
| `gas` | Fee payer low on SOL | Top up `XORR_KEY_PAYER`'s address before sends fail |
| `pyth` | No usable equity marks (US market closed, or Pyth down) | Usually benign off-hours; equities fall back to other sources |
| `tessera` | Pre-IPO marks unavailable | Pre-IPO screens show stale or no marks |
| `upstreams` | A circuit breaker is open | The named upstream is failing; it closes on its own |

### 5c. Nothing is ticking (no strategy runs, no anchors)

`/readyz` on every `all`/`worker` copy shows `scheduler: leader | standby | off`. If none says `leader` for 5 minutes:
the worker is down or `SCHEDULER=off`. Restart the worker; it takes the advisory lock (`pg_try_advisory_lock`, retried
every 15 s). Runs interrupted by a crash are closed by `reconcileInterruptedRuns` when the next leader is elected.

### 5d. Users report "nothing loads"

1. `/readyz` and `/health` as above.
2. 429s in the logs: the per-identity limit (300/min general, 60/min upstream-metered) or the `/market/*` per-IP limit
   (240/min). Behind a proxy that does not overwrite `X-Forwarded-For`, every user can share one bucket or spoof one
   (see SYSTEM-DESIGN §7).
3. Privy outage: new sign-ins fail. Existing tokens still verify locally, but each account's record is re-read from
   Privy after 5 minutes (`auth/privy.ts`), so signed-in people start failing within about 5 minutes.

### 5e. Suspected key compromise

- **Delegate key** (it can move every user's delegated USDC up to their on-chain allowance):
  1. Stop the scheduler at once: set `SCHEDULER=off` on the worker (or scale it to 0) and redeploy.
  2. Tell users to revoke in the app (one SPL `Revoke` each); the chain then refuses the key whatever the server does.
  3. Rotate `XORR_KEY_DELEGATE` (§4) and re-enable the scheduler; users re-delegate to the new key.
  There is no global on-chain switch: the per-user `Revoke` is the hard stop, and `wallets.agents_stopped` is the
  per-user soft stop the server honours.
- **Payer or venue vault:** rotate (§4) and move funds.
- **Privy secret or Anthropic key:** rotate (§4). Neither can move funds.

### 5f. Data loss

Restore the latest dump into a scratch database, compare, then cut over:

```bash
pg_restore -d <scratch-url> xorr-YYYY-MM-DD.dump
```

Nightly dumps: `pg_dump --format=custom "$DATABASE_URL_UNPOOLED" > xorr-$(date -u +%F).dump` (Railway or a VM cron);
keep 14 and copy them off the database host. Rehearse a restore once before testers arrive.

## 6. Local Docker housekeeping (ran)

```bash
docker compose down                       # stop and remove the containers; keeps the pgdata volume
docker compose down -v                    # also deletes the database (every local row)
docker compose exec postgres psql -U xorr # a shell
docker compose logs -f server
```

Never `docker system prune`, `volume prune` or `image prune` on this Mac: other projects' containers and volumes
(Clashy) live in the same Colima VM.
