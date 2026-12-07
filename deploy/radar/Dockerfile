# MIT · Copyright (c) 2026 Nivesh Gajengi
# Radar on its own (server/src/radar/serve.ts): only the Radar modules and the four packages they import, not the
# whole executor. Build context is server/. Keys arrive as environment variables at run time, never in the image.
FROM node:24-alpine
WORKDIR /app
RUN npm init -y >/dev/null && npm pkg set type=module \
 && npm install --omit=dev --no-audit --no-fund hono@^4.10.7 @hono/node-server@^1.19.6 zod@^4.1.12 dotenv@^17 tsx@^4.20.6 \
 && npm cache clean --force
COPY src/http/get.ts ./src/http/get.ts
COPY src/radar ./src/radar
# World-readable whatever the host checkout's umask was; the app runs as the unprivileged node user.
RUN rm -f src/radar/*.test.ts && chmod -R a+rX src
ENV NODE_ENV=production PORT=8798
USER node
EXPOSE 8798
HEALTHCHECK --interval=60s --timeout=10s --start-period=20s CMD wget -qO- http://127.0.0.1:8798/health >/dev/null || exit 1
CMD ["node", "--import", "tsx", "src/radar/serve.ts"]
