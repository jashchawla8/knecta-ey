# Getting started from scratch

This guide is for a developer or automation agent bringing up **Knecta** locally for the first time: Docker Compose, required secrets, database migrations, authentication, and **EY Incubator (EYQ) LLM** configuration for both the **web app** and **CLI-style workflows**.

---

## Prerequisites

- **Docker Desktop** (or Docker Engine + Compose v2) with enough RAM for Node, PostgreSQL, Neo4j, and the Python sandbox (~4 GB+ comfortable).
- **Git**.
- **Google Cloud OAuth** credentials (Google sign-in is required for normal login unless you rely on dev-only test auth—see below).
- **EY Incubator API key** (if you use the EYQ LLM gateway instead of public OpenAI/Anthropic).

---

## 1. Clone and open the compose directory

```bash
git clone <your-repo-url> Knecta
cd Knecta/infra/compose
```

All Docker commands below assume your current working directory is `infra/compose`.

---

## 2. Create `.env` from the template

```bash
cp .env.example .env
```

Edit `.env` and set at least the values in the checklist below.

### Minimum checklist (local development)

| Variable | Purpose |
|----------|---------|
| `JWT_SECRET` | Signing JWTs (min 32 characters). Example: `openssl rand -base64 32` |
| `COOKIE_SECRET` | Cookie encryption (min 32 characters); may fall back to `JWT_SECRET` if unset in some paths—set it explicitly for clarity |
| `ENCRYPTION_KEY` | 32-byte key for AES-256-GCM (DB connection credentials). Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth (see [Google Cloud Console](https://console.cloud.google.com/apis/credentials)) |
| `GOOGLE_CALLBACK_URL` | Must match your app URL, e.g. `http://localhost:8319/api/auth/google/callback` |
| `INITIAL_ADMIN_EMAIL` | First user with this email becomes **Admin** after login; also used for allowlist seeding |
| At least one **LLM** configuration | See [EY Incubator](#4-ey-incubator-eyq-llm-configuration) or use `OPENAI_*` / `ANTHROPIC_*` / Azure vars from `.env.example` |

### URLs (defaults are usually correct)

- `APP_URL=http://localhost:8319`
- `POSTGRES_*` defaults match `base.compose.yml` (`db`, `postgres`, etc.)

### Storage (S3)

File upload and some flows expect **S3** settings (`S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`). For a minimal first boot, set a bucket you can access; without valid storage, storage-dependent features will fail at runtime.

### Observability (optional)

- Default stack: set `OTEL_ENABLED=false` in `.env` if you are not running the OTEL compose file.
- Full stack: `docker compose -f base.compose.yml -f dev.compose.yml -f otel.compose.yml up` and configure `OTEL_EXPORTER_OTLP_ENDPOINT` / `UPTRACE_DSN` per `.env.example`.

---

## 3. Start the stack

From `infra/compose`:

```bash
docker compose -f base.compose.yml -f dev.compose.yml up --build
```

**What starts:**

- **Nginx** on **http://localhost:8319** (web + API under same origin)
- **API** (NestJS), **Web** (Vite dev), **PostgreSQL**, **Neo4j**, **Python sandbox**, **PgAdmin** (dev overlay)

**Handy URLs**

| What | URL |
|------|-----|
| App | http://localhost:8319 |
| Swagger | http://localhost:8319/api/docs |
| Neo4j Browser | http://localhost:7474 |
| PgAdmin (dev) | http://localhost:5050 |

---

## 4. EY Incubator (EYQ) LLM configuration

The API treats **EY Incubator** as an **OpenAI-compatible** HTTP API (chat + embeddings) with an `api-key` header.

### 4a. Environment variables (Docker / API process)

Set in `infra/compose/.env` (these are passed through in `base.compose.yml`):

| Variable | Required | Description |
|----------|----------|-------------|
| `EY_INCUBATOR_API_KEY` | Yes | API key (sent as `api-key` header) |
| `EY_INCUBATOR_BASE_URL` | No | Full base URL for the deployment; default in code points at the standard EY Incubator OpenAI-style path |
| `EY_INCUBATOR_MODEL` | No | Default model/deployment name (default `gpt-5`) |
| `LLM_DEFAULT_PROVIDER` | Recommended | Set to `ey_incubator` so chat and agents prefer EY without DB provider rows |
| `EMBEDDING_DEFAULT_PROVIDER` | Optional | Set to `ey_incubator` if ontology **vector search** should use EY embeddings (requires `EY_INCUBATOR_API_KEY`; embedding path reuses the same EY config) |

After changing `.env`, recreate the API container:

```bash
docker compose -f base.compose.yml -f dev.compose.yml up -d --build api
```

### 4b. Admin UI (stored providers)

Server-side env keys are **not** the only option. Admins can register providers in the database (encrypted at rest):

1. Sign in as an **Admin**.
2. Open **System settings**: http://localhost:8319/admin/settings  
3. Tab **LLM Providers** → **Add Provider**.
4. Choose **EY Incubator** and fill:
   - **API Key** (required)
   - **Base URL** (optional—leave blank to use the default EY endpoint)
   - **Model / Deployment** (optional—default `gpt-5`)
5. Enable the provider and optionally mark it **default**. Use **Test** to verify connectivity.

**Note:** Env-based LLM config and DB-stored providers can coexist; resolution order is documented in the API (`LlmService` / provider service). For predictable first-time behavior, set `LLM_DEFAULT_PROVIDER` and/or a single default provider in the UI.

### 4c. CLI and other OpenAI-compatible clients

- **`tools/app` (repo CLI, command `app`)**  
  This CLI talks to **your running API** (device login, Docker helpers, Prisma). It does **not** embed your EY key for model calls—**LLM usage is always on the server**. Configure EY via `.env` or Admin UI as above.

- **Separate CLIs** (e.g. a dedicated `knecta-cli` or LangChain scripts in another repo)  
  If the tool expects **OpenAI-compatible** env vars, map them to EYQ like this:
  - **API key** → same value as `EY_INCUBATOR_API_KEY`
  - **Base URL** → the OpenAI-compatible base URL your team uses (often the deployment URL up to `/v1` or as required by that CLI—check that tool’s README)

Always follow your internal EYQ documentation for the exact host, deployment name, and headers.

---

## 5. Database migrations and seed (first time)

The API container **does not** automatically run Prisma migrations on startup. After PostgreSQL is up:

**Option A — from the host** (port `5432` exposed in `dev.compose.yml`):

```bash
cd ../../apps/api
# Uses POSTGRES_* from environment; ensure POSTGRES_HOST=localhost when running on host
set POSTGRES_HOST=localhost
npm run prisma:migrate
npm run prisma:seed
```

On **macOS/Linux**, use `export POSTGRES_HOST=localhost` instead of `set`.

**Option B — one-shot inside the API container** (from `infra/compose`):

```bash
docker compose -f base.compose.yml -f dev.compose.yml exec api npx prisma migrate deploy
docker compose -f base.compose.yml -f dev.compose.yml exec api npx prisma db seed
```

(Use the repo’s `npm run prisma:*` scripts when possible—they wrap `scripts/prisma-env.js` and construct `DATABASE_URL` consistently.)

Then **restart the API** if it had failed earlier due to missing tables.

---

## 6. First login and access control

1. Ensure `INITIAL_ADMIN_EMAIL` matches the Google account you will use (or add your email to the allowlist as Admin after bootstrap).
2. Open http://localhost:8319 and complete **Google** OAuth.
3. If login is denied, an admin must add your email under **Admin → Allowlist** (or use seeded allowlist rules from `INITIAL_ADMIN_EMAIL`).

### Development-only test login (no Google)

When `NODE_ENV` is not `production`, the API may expose test auth endpoints for E2E. **Do not enable test auth in production** (startup will fail if misconfigured). See comments in `infra/compose/.env.example` under **Test Authentication**.

---

## 7. Verify LLM and embeddings

1. **Swagger**: http://localhost:8319/api/docs — exercise an authenticated flow or LLM provider test if available.
2. **Admin UI**: **LLM Providers** → **Test** on the EY Incubator row.
3. **Semantic model / Data Agent**: Run a small action that hits the LLM; if embeddings matter, confirm `EMBEDDING_DEFAULT_PROVIDER=ey_incubator` when using EY for ontology vector search.

---

## 8. Optional: observability stack

```bash
docker compose -f base.compose.yml -f dev.compose.yml -f otel.compose.yml up --build
```

Configure `OTEL_*` and `UPTRACE_DSN` per `.env.example`. Uptrace UI is typically at **http://localhost:14318** when that stack is enabled.

---

## 9. Troubleshooting

| Symptom | Things to check |
|---------|------------------|
| API exits or errors on startup | `JWT_SECRET`, `ENCRYPTION_KEY`, DB reachable (`db:5432` inside compose) |
| 401 / cannot log in | Google callback URL, allowlist, `INITIAL_ADMIN_EMAIL` |
| LLM errors | `LLM_DEFAULT_PROVIDER`, `EY_INCUBATOR_API_KEY`, base URL/model; Admin provider **Test** |
| “Relation does not exist” / Prisma errors | Run `prisma migrate deploy` + seed (section 5) |
| CORS or wrong API host | Use the app via **http://localhost:8319** (Nginx), not raw container port |
| Storage errors | `S3_*` and IAM credentials |

---

## 10. Where this is defined in the repo

- Compose: `infra/compose/base.compose.yml`, `dev.compose.yml`, `otel.compose.yml`
- Env template: `infra/compose/.env.example`
- EY env mapping: `apps/api/src/config/configuration.ts` (`llm.eyIncubator`)
- Admin LLM UI: `apps/web/src/components/admin/LlmProviderDialog.tsx` (type `ey_incubator`)
- Repo dev CLI: `tools/app/README.md` (`app` command)

For high-level product behavior, see the root `README.md` and `docs/` specs as applicable.
