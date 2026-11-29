# syntax=docker/dockerfile:1.7
#
# The XORR landing page and waitlist (Next.js 16, landing/) as a standalone Next server running as `node`.
#
# Build from landing/:   docker build -t xorr-landing landing
# Run:                   docker run --rm -p 3000:3000 -e DATABASE_URL -e WAITLIST_IP_SALT xorr-landing
#
# DATABASE_URL (the waitlist's Postgres) and WAITLIST_IP_SALT are runtime variables passed by name, never baked in.
# Without DATABASE_URL the page still renders and the waitlist API answers with an error ("DATABASE_URL is not set").

ARG NODE_IMAGE=node:24-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

FROM ${NODE_IMAGE} AS build
WORKDIR /app
ENV XORR_NEXT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"]
CMD ["node", "server.js"]
