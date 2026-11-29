# syntax=docker/dockerfile:1.7
#
# The XORR web app (Next.js 16, web/) as one small image: a standalone Next server, no dev tree, running as `node`.
#
# Build from web/ (NEXT_PUBLIC_* values are baked into the browser bundle, so they are build arguments):
#   docker build -t xorr-web \
#     --build-arg NEXT_PUBLIC_API_URL=https://api.xorr.finance \
#     --build-arg NEXT_PUBLIC_PRIVY_APP_ID=... --build-arg NEXT_PUBLIC_PRIVY_CLIENT_ID=... \
#     --build-arg NEXT_PUBLIC_SOLANA_RPC=... web
#
# NEXT_PUBLIC_XORR_DEV_AUTH is deliberately not an argument here: developer sign-in never ships in an image.
# A missing NEXT_PUBLIC_API_URL fails the build loudly instead of producing an app that talks to nothing.

ARG NODE_IMAGE=node:24-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_PRIVY_APP_ID
ARG NEXT_PUBLIC_PRIVY_CLIENT_ID
ARG NEXT_PUBLIC_SOLANA_RPC
ARG NEXT_PUBLIC_PLAY_STORE_URL
ARG NEXT_PUBLIC_DAPP_STORE_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_PRIVY_APP_ID=${NEXT_PUBLIC_PRIVY_APP_ID} \
    NEXT_PUBLIC_PRIVY_CLIENT_ID=${NEXT_PUBLIC_PRIVY_CLIENT_ID} \
    NEXT_PUBLIC_SOLANA_RPC=${NEXT_PUBLIC_SOLANA_RPC} \
    NEXT_PUBLIC_PLAY_STORE_URL=${NEXT_PUBLIC_PLAY_STORE_URL} \
    NEXT_PUBLIC_DAPP_STORE_URL=${NEXT_PUBLIC_DAPP_STORE_URL} \
    XORR_NEXT_STANDALONE=1 \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN if [ -z "$NEXT_PUBLIC_API_URL" ]; then \
      echo "Setup required: --build-arg NEXT_PUBLIC_API_URL=<the XORR server's public URL>" >&2; exit 1; \
    fi \
 && npm run build

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=8736 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 8736
# Any answer below 500 means the Next server is up; the API's health is the server container's own check.
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8736)+'/login').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
