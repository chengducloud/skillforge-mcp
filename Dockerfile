# syntax=docker/dockerfile:1

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Drop dev dependencies from the runtime tree.
RUN npm prune --omit=dev

# ---- runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    SKILLFORGE_HTTP_HOST=0.0.0.0 \
    SKILLFORGE_HTTP_PORT=7331 \
    SKILLFORGE_ROOTS=/app/skills \
    SKILLFORGE_LOG_LEVEL=info

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY skills ./skills

# Skills are mounted read-only in practice; the process only needs read access.
USER node:node

EXPOSE 7331
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD node -e "fetch('http://127.0.0.1:7331/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/cli.js", "serve", "--http", "--host", "0.0.0.0", "--port", "7331"]
