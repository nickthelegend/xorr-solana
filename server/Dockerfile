# syntax=docker/dockerfile:1.7
#
# The XORR executor as one image (2026-11-13). The same image runs every role: XORR_ROLE=all | api | worker
# (src/runtime/role.ts), and the one-shot migration (`node --import <tsx> src/db/migrate.ts`, see infra/prod).
#
# Build from server/:   docker build -t xorr-server server
#
# On tsx: the server runs its TypeScript directly (`npm start` is `tsx src/index.ts`) and tsx is a devDependency. This
# image does NOT compile and does NOT ship the dev tree (vitest, typescript, @types). Instead the `tsx` stage installs
# tsx alone, at the version package-lock.json pins, into /opt/tsx, and the server starts as `node --import <tsx loader>`.
# The production node_modules stays `npm ci --omit=dev`. If the lockfile's tsx moves, bump TSX_VERSION with it — the
# build checks the two agree and fails loudly if they do not.

ARG NODE_IMAGE=node:24-slim

# ---------------------------------------------------------------------------------------------------------------------
# deps: the production dependency tree, with build tools for the one native addon that compiles (bigint-buffer; it falls
# back to pure JS without them, more slowly). The tools stay in this stage.
FROM ${NODE_IMAGE} AS deps
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

# ---------------------------------------------------------------------------------------------------------------------
# tsx: only the TypeScript runner, pinned to the lockfile's version.
FROM ${NODE_IMAGE} AS tsx
ARG TSX_VERSION=4.23.13
WORKDIR /opt/tsx
COPY package-lock.json /tmp/package-lock.json
RUN locked="$(node -p "require('/tmp/package-lock.json').packages['node_modules/tsx'].version")" \
 && if [ "$locked" != "$TSX_VERSION" ]; then \
      echo "TSX_VERSION=$TSX_VERSION but package-lock.json pins tsx $locked: bump the ARG" >&2; exit 1; \
    fi \
 && npm init -y >/dev/null \
 && npm install --no-audit --no-fund --omit=dev "tsx@${TSX_VERSION}" \
 && rm /tmp/package-lock.json

# ---------------------------------------------------------------------------------------------------------------------
# runtime
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=8787 \
    XORR_KEY_DIR=/app/.keys \
    NODE_OPTIONS=--enable-source-maps
WORKDIR /app

# `node` (uid 1000) ships with the official image; nothing below runs as root.
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=tsx --chown=node:node /opt/tsx /opt/tsx
COPY --chown=node:node package.json tsconfig.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
# src/venues/predict/xorr.ts imports ../../../keeper/*.mjs (the XORR Markets guards, templates and stats), so the image
# carries the keeper's code; .dockerignore keeps its key and state files out.
COPY --chown=node:node keeper ./keeper
# XORR_KEY_DIR must exist and belong to `node`. src/evm/client.ts runs `mkdir(XORR_KEY_DIR)` at import on every chain
# (on Solana the EVM side reads as `localnet` and keeps a throwaway EVM key there), and /app is root's, so without this
# the server died at boot with `EACCES: mkdir '/app/.keys'` — found the first time the image ran, 2026-11-19. Nothing is
# baked in: .dockerignore keeps every key file out, and real keys arrive as XORR_KEY_* environment variables.
RUN mkdir -p /app/.keys && chown node:node /app/.keys && chmod 700 /app/.keys
USER node

EXPOSE 8787

# /livez does no I/O: a failure means the process is wedged, not that Postgres or the RPC is slow. Readiness (/readyz)
# is the load balancer's question and lives in infra/prod/Caddyfile. Node 24 has fetch built in, so no curl in the image.
HEALTHCHECK --interval=15s --timeout=3s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/livez').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]

# node is PID 1 and handles SIGTERM itself (src/index.ts drains). Run with `init: true` (compose) or `--init` so zombie
# children, if any library ever forks, are reaped.
CMD ["node", "--import", "/opt/tsx/node_modules/tsx/dist/loader.mjs", "src/index.ts"]
