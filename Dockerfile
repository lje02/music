# Stage 1: Fetch Bun binary for frozen lockfile installation
FROM oven/bun:1-alpine AS bun-bin

# Stage 2: Build frontend assets and bundle TypeScript server
FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun

COPY package.json bun.lock .npmrc ./
RUN bun install --frozen-lockfile

COPY . .
RUN npm run build && \
    ./node_modules/.bin/esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=server.mjs

# Stage 3: Install reproducible production-only runtime dependencies
FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts

# Stage 4: Minimal production runtime
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8000

COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.mjs ./server.mjs

RUN chown -R node:node /app
USER node

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/health >/dev/null 2>&1 || exit 1

STOPSIGNAL SIGTERM
CMD ["node", "server.mjs"]
