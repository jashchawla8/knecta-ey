FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src/ src/
COPY bin/ bin/

RUN npm run build

# ── Production ────────────────────────────────────────────────────────────────

FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --ignore-scripts

COPY --from=builder /app/dist/ dist/
COPY bin/ bin/

RUN chmod +x bin/knecta.js

ENTRYPOINT ["node", "bin/knecta.js"]
