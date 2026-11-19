# Running the XORR backend in Docker (local)

Rewritten 2026-11-19 from what actually ran that day on this Mac (Mac mini M4, 16 GB, Colima 2 vCPU / 3 GiB VM,
Docker Engine 29.5.2, linux/arm64). `docker-compose.yml` at the repository root is the local stack; the production
stack (two API copies, a worker and Caddy) is `infra/prod/docker-compose.yml`, with its runbook in `docs/v2/RUNBOOK.md`.

| Service | What it is | Limits |
| --- | --- | --- |
| `postgres` | Postgres 17 (`postgres:17-bookworm`), data in the `pgdata` volume, on `127.0.0.1:5433` | `mem_limit: 512m` |
| `migrate` | One-shot: `schema.sql` plus every pending migration (`src/db/migrate.ts`), then exits 0 | `mem_limit: 768m` |
| `server` | The Hono server, every role in one process (`XORR_ROLE=all`), published on **`127.0.0.1:8742`** | `mem_limit: 768m`, V8 heap `--max-old-space-size=448` |
| `fork` (profile `fork`) | Optional mainnet-fork validator from `infra/solana-fork` (x86_64; not run today) | |

The compose project is `xorr-local`, so its containers are `xorr-local-*` and it never touches another project's.

## What ran on 2026-11-19

1. `docker compose build` (first build, cold cache): **4 min 48 s**. The image `xorr-server:local` is **995 MB** on disk
   (`docker images`), 168 MB as compressed content (`docker image inspect`); 542 MB of that is the production
   `node_modules` layer. Later rebuilds after a source change took 10–15 s (only the `src` layer changes).
2. `docker compose up -d`: Postgres healthy in ~5 s, `migrate` applied `schema.sql` and all 55 migrations to an empty
   database and exited 0, then the server started. Its boot log:

   ```text
   xorr executor on :8732 (role all)
     db      postgres://xorr:***@postgres:5432/xorr
     chain    solana-localnet http://host.docker.internal:8899
     delegate CZqacbMj1p2e1ryUfdDHkr9Y4P7ryMnXmwG149qXsoeu (SPL)
     auth     Privy (every route except /health)
   [-] [leader] scheduler:solana-localnet: this process now leads (pid 6)
     scheduler every 30000ms
   ```

3. Probes from the Mac: `/livez` 200 (`{"ok":true,"role":"all"}`), `/readyz` 200 (`"scheduler":"leader"`), `/health`
   200 with postgres, rpc (the Mac's validator), gas and tessera up and Pyth `degraded` ("no usable equity marks on chain
   right now", outside US market hours).
4. `node scripts/e2e/smoke.mjs` through the container: **49 steps, 44 PASS, 0 FAIL, 4 BLOCKED, 1 SKIP** (the table is
   in `docs/v2/LOAD-TEST-2026-11-19.md` §1). Run again on the final image straight after a restart, wallet creation
   and a balance read stalled for minutes behind the first scheduler tick (3 FAIL; the open issue in the same file).
5. `scripts/loadtest/run.sh`: 100 users against the container, five times (before, between and after the fixes) plus
   one short probe run (same file, §2–3); the final run measured 25.4 req/s, 0.28 % errors (all GeckoTerminal), p95
   100 ms. The server peaked at 489 MiB of its 768 MiB cap and Postgres at 97 MiB of 512 MiB; the stack was taken down
   between runs to give the Mac its memory back.
6. A second server container from the same image, with the CI job's environment (placeholder Privy values), against
   the same Postgres: it stood by on the scheduler lock (`/readyz` `"scheduler":"standby"`), passed the smoke's
   `probes,sign-in,crews,people` sections, and woke a held crew read on the first container through `LISTEN/NOTIFY`.
7. `docker compose down` after measuring (the `pgdata` volume is kept). Sizes at the end: `xorr-server:local` 995 MB,
   `postgres:17-bookworm` 675 MB.

Midway, the Colima VM itself was stopped from outside (SIGINT to its host agent at 00:29:27 UTC, during the Mac's
memory watchdog's critical sweep); `colima start` brought it back and the stack's `restart: unless-stopped` containers
came up with it. If `docker` suddenly says it cannot connect to `/var/run/docker.sock`, check `colima list` first.

### What had to be fixed for the image to run at all

The image had never been started before today. Four things broke, in this order, each fixed in its own commit:

| Symptom | Cause | Fix |
| --- | --- | --- |
| `EACCES: permission denied, mkdir '/app/.keys'` at import | `src/evm/client.ts` creates `XORR_KEY_DIR` on every chain; `/app` belongs to root and the server runs as `node` | `server/Dockerfile` creates `/app/.keys` owned by `node` (mode 700). This also broke `infra/prod`, which builds the same image |
| `Cannot find module '@triton-one/yellowstone-grpc-napi-linux-arm64-gnu'` at import | The Velocity SDK requires yellowstone-grpc, which ships no linux-arm64 binding (npm, checked today) | `venues/perps/velocity.ts` loads the SDK on first use; on ARM Linux Velocity calls fail with one line naming the platform, every other venue works |
| `Cannot find module 'bulk-keychain-linux-arm64-gnu'` at import | bulk-keychain bundles darwin, linux-x64 and win32 binaries only | `venues/perps/bulk.ts` requires it on first use; only Bulk order preparation needs it |
| pm-AMM 502 and 4 of 8 perps venues unpriced in the container (fine on the host) | Venue reads fell back to `SOLANA_RPC_URL`, which here is the local validator, and failed the mainnet genesis check | `venues/perps/shared.ts` and `venues/memes/shared.ts` skip the server's own RPC when it is not mainnet |

On an x86_64 host (Railway, most VMs) the two native modules load normally.

## First run

1. Docker: this Mac uses **Colima** (`colima start`; the `colima` context). Docker Desktop works the same way.
2. The env file (gitignored; the example has names only):

   ```bash
   cp .env.docker.example .env.docker
   ```

   Fill in `PRIVY_APP_ID` and `PRIVY_APP_SECRET` (the server refuses to start without them) and `ANTHROPIC_API_KEY` for
   the agent. The chain lines are already set for a validator on the Mac. Today's `.env.docker` was written by copying
   only those three named lines out of the main env files, never by copying a whole file.
3. The local validator on the Mac must be running and listening on every interface (`*:8899`), so containers reach it at
   `host.docker.internal:8899`. Don't start a second one if it is already up (`lsof -iTCP:8899 -sTCP:LISTEN`).
4. Check memory on the 16 GB Mac before building: `memory_pressure` (want ≥ 30 % free) and `sysctl vm.swapusage`.
5. Build and start:

   ```bash
   docker compose up -d --build
   ```

6. Check it:

   ```bash
   docker compose ps                     # migrate "Exited (0)", postgres and server "(healthy)"
   curl -s 127.0.0.1:8742/readyz
   node scripts/e2e/smoke.mjs            # the end-to-end table
   docker compose logs -f server
   ```

The host dev server keeps `:8732`. To have the phone's dev build (which calls `localhost:8732`) use the container
instead, stop the host server and start the stack with `XORR_DOCKER_PORT=8732 docker compose up -d`. The port is
published on loopback only, because developer sign-in is on in this stack.

## Everyday commands

```bash
docker compose up -d                      # start
docker compose down                       # stop; keeps the database volume
docker compose up -d --build server       # rebuild after changing server code
docker compose exec postgres psql -U xorr # a database shell
docker compose down -v                    # start the database again from nothing (deletes every local row)
```

Never `docker system prune`, `volume prune` or `image prune` here: other projects share the Colima VM.

## Chain options

| Setup | `.env.docker` | Notes |
| --- | --- | --- |
| **Validator on the Mac** (default, ran today) | `XORR_CHAIN=solana-localnet`, `SOLANA_RPC_URL=http://host.docker.internal:8899`, `XORR_ALLOW_SEED_KEYS=yes` | The server derives its local keys from a public seed only for a loopback RPC; from a container the Mac is not loopback, so `XORR_ALLOW_SEED_KEYS=yes` says the validator is a throwaway. The derived keys equal the host server's (same delegate `CZqacb…`) |
| **Fork in Docker** (`--profile fork`) | `XORR_CHAIN=solana-fork`, `SOLANA_RPC_URL=http://fork:8080`, `XORR_ALLOW_SEED_KEYS=no`, all four `XORR_KEY_*` | Agave's binaries are x86_64: on Apple Silicon this runs emulated and is meant for an x86 VM. Not run today |
| **Devnet** | `XORR_CHAIN=solana-devnet`, `SOLANA_RPC_URL=<a devnet RPC>`, `XORR_ALLOW_SEED_KEYS=no`, all four `XORR_KEY_*` | Devnet has no xStocks or Jupiter liquidity |

Mainnet market reads (Triad, perps venues, pm-AMM, memes) use a venue's own `*_RPC` (`TRIAD_RPC`, `PMAMM_RPC`,
`MEMES_RPC`…) when set, then `SOLANA_RPC_URL` only if it answers as mainnet, then the public mainnet RPC, which
rate-limits hard.

**What the Mac's validator cannot do today:** its USDC mint was cloned from mainnet with the real mint authority, so
`POST /faucet` refuses honestly ("the chain has to be restarted with XORR's bootstrap", `npm run setup:solana-fork`).
The delegation, limits and revoke flows do not need a balance and ran end to end.

The Postgres password defaults to `xorr-local`. To change it, export `POSTGRES_PASSWORD` in the shell before `up`.
