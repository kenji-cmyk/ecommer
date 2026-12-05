# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build

WORKDIR /app

# Compile the native SQLite driver if a prebuilt binary is unavailable.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY app/web-ui/package.json app/web-ui/package-lock.json ./app/web-ui/
RUN npm ci --prefix app/web-ui --include=dev --no-audit --no-fund

COPY app/web-ui ./app/web-ui
RUN npm run build:web && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=4004 \
    CDS_REQUIRES_DB_KIND=sqlite \
    CDS_REQUIRES_DB_CREDENTIALS_URL=/app/data/db.sqlite

WORKDIR /app

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/app/web-ui/dist ./app/web-ui/dist
COPY db ./db
COPY srv ./srv
COPY server.js ./
COPY .cdsrc.json ./
COPY scripts/docker-init.cjs scripts/hash-password.cjs ./scripts/

RUN mkdir -p /app/data && chown node:node /app/data
USER node

VOLUME ["/app/data"]
EXPOSE 4004

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 4004) + '/health', { signal: AbortSignal.timeout(3000) }).then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))"]

CMD ["sh", "-c", "node scripts/docker-init.cjs && exec node node_modules/@sap/cds/bin/serve.js"]
