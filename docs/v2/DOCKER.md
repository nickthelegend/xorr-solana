# Running the XORR backend in Docker (local)

Written 2026-11-19. `docker-compose.yml` at the repository root runs the backend the phone's dev build talks to:

| Service | What it is |
| --- | --- |
| `postgres` | Postgres 17, data in the `pgdata` volume, on `127.0.0.1:5433` (5433 so it never collides with a Postgres on the Mac) |
| `migrate` | One-shot: `schema.sql` plus every pending migration (`src/db/migrate.ts`, the image's form of `npm run migrate`), then exits 0 |
| `server` | The Hono server, every role in one process (`XORR_ROLE=all`), on **:8732**, the port the phone app already uses |
| `fork` (profile `fork`) | Optional: the mainnet-fork validator from `infra/solana-fork` (real USDC and xStocks mints, test-USDC authority, Jupiter routes) |

The production stack (two API copies, a worker and Caddy) is a different file: `infra/prod/docker-compose.yml`, with
its runbook in `docs/INFRA.md`.

> **Not run yet.** `docker compose config` validates both profiles, but the images were not built and the stack was
> not started: the Mac was low on memory, so Docker Desktop stayed off. The first `up` below is the first real test.

## First run

1. Start Docker Desktop.
2. Create the env file (it's gitignored; the example has names only):

   ```bash
   cp .env.docker.example .env.docker
   ```

   Fill in `PRIVY_APP_ID` and `PRIVY_APP_SECRET` (the server refuses to start without them), and `ANTHROPIC_API_KEY`
   if you want the agent to answer. The chain lines are already set for a validator on the Mac.
3. Start the local validator on the Mac, as usual, if it isn't running:

   ```bash
   solana-test-validator --quiet --ledger "/Volumes/Extreme SSD/Projects/grokbot/runs/xorr-v2-ledger" --limit-ledger-size 1000000 --gossip-port 8110 --dynamic-port-range 8120-8160 --faucet-port 9910
   ```

   It listens on every interface (`*:8899`), so containers reach it at `host.docker.internal:8899`.

4. Stop the Mac's own server first. Both use port 8732:

   ```bash
   kill $(cat "/Volumes/Extreme SSD/Projects/grokbot/runs/xorr-v2-keep.pid") 2>/dev/null; lsof -tiTCP:8732 -sTCP:LISTEN | xargs kill 2>/dev/null
   ```

5. Build and start:

   ```bash
   docker compose up -d --build
   ```

6. Check it:

   ```bash
   docker compose ps
   ```

   ```bash
   curl -s localhost:8732/readyz
   ```

   ```bash
   docker compose logs -f server
   ```

The phone app's dev build reaches it unchanged (`localhost:8732` from the iOS simulator). Developer sign-in works
because compose sets `NODE_ENV=development` and the env file sets `XORR_DEV_AUTH=1`.

## Everyday commands

```bash
docker compose up -d
```

```bash
docker compose down
```

Rebuild after changing server code:

```bash
docker compose up -d --build server
```

A database shell:

```bash
docker compose exec postgres psql -U xorr
```

Start the database again from nothing (deletes every local row):

```bash
docker compose down -v
```

## Chain options

| Setup | `.env.docker` | Notes |
| --- | --- | --- |
| **Validator on the Mac** (default) | `XORR_CHAIN=solana-localnet`, `SOLANA_RPC_URL=http://host.docker.internal:8899`, `XORR_ALLOW_SEED_KEYS=yes` | The server derives its local keys from a public seed only when the RPC is loopback. From a container the Mac isn't loopback, so `XORR_ALLOW_SEED_KEYS=yes` says the validator is a throwaway. Off localnet and fork the server refuses derived keys whatever this says (`server/src/solana/keys.ts`) |
| **Fork in Docker** (`--profile fork`) | `XORR_CHAIN=solana-fork`, `SOLANA_RPC_URL=http://fork:8080`, `XORR_ALLOW_SEED_KEYS=no`, and all four `XORR_KEY_*` | `docker compose --profile fork up -d --build`. Served on `127.0.0.1:8898`. Agave's binaries are x86_64, so on Apple Silicon this runs emulated and may be very slow or fail; it's meant for an x86 VM (it is the image the hosted executor's fork runs on Railway). Use the Mac's validator on this Mac |
| **Devnet** | `XORR_CHAIN=solana-devnet`, `SOLANA_RPC_URL=<a devnet RPC>`, `XORR_ALLOW_SEED_KEYS=no`, all four `XORR_KEY_*` | No validator to run. Devnet has no xStocks or Jupiter liquidity, so trades that need them fail honestly |

Mainnet market reads (Triad, the perps venues, prices) use the public mainnet RPC unless `HELIUS_API_KEY`,
`MAINNET_RPC` or a venue's own `*_RPC` (`TRIAD_RPC`, `PHOENIX_RPC`, …) is set. The public RPC rate-limits hard.

The Postgres password defaults to `xorr-local`. To change it, export `POSTGRES_PASSWORD` in the shell before `up`: it is
interpolated into the compose file, so `.env.docker` can't set it.

## What changed in the image to make this work

`src/venues/predict/xorr.ts` imports `../../../keeper/*.mjs` (the XORR Markets guards, templates and stats), but
`server/.dockerignore` excluded `keeper/` and the Dockerfile never copied it, so the image could not have started the
predict routes. The Dockerfile now copies `keeper/`, and `.dockerignore` keeps the keeper's key, funding and
resolution files out (`keeper/.keeper-*.json`, `keeper/.creator-*.json`, `keeper/.funding.json`, `keeper/resolutions/`).
This also fixes `infra/prod`, which builds the same image.
