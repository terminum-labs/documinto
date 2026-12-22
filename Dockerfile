# ==============================================================================
# Documinto — Terminum Cloud & Cloud Run Ready Production Dockerfile
# - Zero required secrets (auto-generated in DB on first boot)
# - Auto-switches between PostgreSQL / Cloud SQL (DATABASE_URL) and SQLite
# - Quantum-safe ML-DSA-65 (NIST FIPS 204) PDF sealing
# - Listens on 0.0.0.0:$PORT (default 8080) with /health & /healthz probes
# ==============================================================================

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src

RUN npm run build

# ---- Lightweight Production Runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev --no-audit --no-fund; else npm install --omit=dev --no-audit --no-fund; fi

COPY --from=builder /app/dist ./dist

RUN mkdir -p /data && chown node:node /app /data

USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--no-warnings", "dist/server.mjs"]
