# Knecta — AWS Infrastructure Requirements

> **Version:** 1.0  
> **Date:** March 2026  
> **Status:** Pre-deployment requirements for customer environment  
> **Note:** This document assumes Amazon Neptune replaces Neo4j for graph database operations. Application changes to support Neptune are in progress.

---

## Table of Contents

1. [Technology Stack](#1-technology-stack)
2. [Architecture Overview](#2-architecture-overview)
3. [Compute — ECS / EC2](#3-compute--ecs--ec2)
4. [Database — Amazon RDS (PostgreSQL)](#4-database--amazon-rds-postgresql)
5. [Graph Database — Amazon Neptune](#5-graph-database--amazon-neptune)
6. [Object Storage — Amazon S3](#6-object-storage--amazon-s3)
7. [LLM / AI Services](#7-llm--ai-services)
8. [Networking & Security Groups](#8-networking--security-groups)
9. [Load Balancer — ALB](#9-load-balancer--alb)
10. [DNS & TLS](#10-dns--tls)
11. [Identity & Authentication](#11-identity--authentication)
12. [Secrets Management](#12-secrets-management)
13. [Observability (Optional)](#13-observability-optional)
14. [IAM Roles & Policies](#14-iam-roles--policies)
15. [Environment Variables Reference](#15-environment-variables-reference)
16. [Resource Sizing Summary](#16-resource-sizing-summary)
17. [Network Diagram](#17-network-diagram)
18. [Pre-Deployment Checklist](#18-pre-deployment-checklist)

---

## 1. Technology Stack

### Languages & Runtimes

| Language | Version | Usage |
|----------|---------|-------|
| **TypeScript** | 5.x | Primary language — API, frontend, CLI |
| **Node.js** | 20 LTS (Debian slim) | API server, build tooling |
| **Python** | 3.11 (slim) | Sandbox code execution engine |

### Backend — API (`apps/api`)

| Category | Technology | Version | Purpose |
|----------|-----------|---------|---------|
| **Framework** | NestJS | 11.x | Modular REST API framework |
| **HTTP Server** | Fastify | (via `@nestjs/platform-fastify`) | High-performance HTTP |
| **ORM** | Prisma | 5.22 | PostgreSQL schema management & queries |
| **Graph Driver** | neo4j-driver | 6.x | Neo4j / Neptune Bolt/HTTP connectivity |
| **AI Orchestration** | LangChain | `@langchain/core` 1.x, `@langchain/langgraph` 1.x | LLM chaining, agent graph, tool calling |
| **LLM Providers** | `@langchain/openai` 1.x, `@langchain/anthropic` 1.x | Azure OpenAI, OpenAI, Anthropic integrations |
| **MCP** | `@modelcontextprotocol/sdk` 1.26 | Model Context Protocol server |
| **Authentication** | Passport.js | 0.7 | OAuth strategies (Azure AD, Google, JWT) |
| **Validation** | Zod | 3.25 | Runtime schema validation |
| **API Docs** | Swagger | `@nestjs/swagger` 11.x | OpenAPI spec & interactive docs |
| **Logging** | Pino | 9.x | Structured JSON logging |
| **Observability** | OpenTelemetry | SDK 0.210 | Traces, metrics, spans export |
| **Scheduling** | `@nestjs/schedule` | 6.x | Cron jobs and intervals |

### Backend — Database Drivers

| Database | Library | Version | Purpose |
|----------|---------|---------|---------|
| **PostgreSQL** | `pg` | 8.18 | App database connections |
| **SQL Server** | `mssql` | 12.x | Customer MSSQL data source support |
| **MySQL** | `mysql2` | 3.16 | Customer MySQL data source support |
| **Snowflake** | `snowflake-sdk` | 2.3 | Customer Snowflake data source support |
| **Databricks** | `@databricks/sql` | 1.12 | Customer Databricks data source support |
| **DuckDB** | `duckdb` | 1.4 | In-process analytics (spreadsheet agent) |
| **Neo4j** | `neo4j-driver` | 6.0 | Graph database (migrating to Neptune) |

### Backend — Storage

| Service | Library | Version | Purpose |
|---------|---------|---------|---------|
| **AWS S3** | `@aws-sdk/client-s3`, `@aws-sdk/lib-storage`, `@aws-sdk/s3-request-presigner` | 3.975 | File uploads, pre-signed URLs, multipart |
| **Azure Blob** | `@azure/storage-blob` | 12.26 | Azure Blob storage support |

### Frontend — Web (`apps/web`)

| Category | Technology | Version | Purpose |
|----------|-----------|---------|---------|
| **Framework** | React | 18.x | SPA UI framework |
| **Build Tool** | Vite | 7.3 | Dev server & production bundler |
| **UI Library** | Material UI (MUI) | 5.x | Component library & theming |
| **Charts** | MUI X Charts | 8.27 | Data visualization |
| **Routing** | React Router | 6.x | Client-side routing |
| **Markdown** | react-markdown + remark-gfm | 8.x / 3.x | Rendering AI responses |
| **Code Editor** | CodeMirror (via `@uiw/react-codemirror`) | 4.25 | YAML / SQL editing |
| **Graph Viz** | react-force-graph-2d | 1.29 | Ontology graph visualization |
| **Syntax Highlighting** | react-syntax-highlighter | 15.x | Code block rendering |

### Sandbox — Python Code Executor (`infra/sandbox`)

| Library | Version | Purpose |
|---------|---------|---------|
| **Flask** | 3.0 | HTTP API for code execution |
| **Gunicorn** | 21.2 | Production WSGI server (2 workers) |
| **Pandas** | 2.2 | Data manipulation |
| **NumPy** | 1.26 | Numerical computation |
| **Matplotlib** | 3.8 | Chart generation |
| **Seaborn** | 0.13 | Statistical visualizations |
| **SciPy** | 1.12 | Scientific computing |
| **DuckDB** | 0.10 | In-process SQL analytics |
| **PyArrow** | 15.0 | Parquet / columnar data |
| **openpyxl** / **xlrd** | 3.1 / 2.0 | Excel file reading |

### CLI Tool (`tools/app`)

| Technology | Version | Purpose |
|-----------|---------|---------|
| **Commander.js** | 12.x | CLI argument parsing |
| **better-sqlite3** | 11.x | Local CLI data cache |
| **Chalk** | 5.x | Terminal output styling |

### Testing

| Tool | Version | Scope |
|------|---------|-------|
| **Jest** | 29.x | API unit & integration tests |
| **Vitest** | 4.x | Frontend unit tests |
| **Playwright** | 1.40 | End-to-end browser tests |
| **Supertest** | 7.x | API HTTP integration tests |
| **Testing Library** | React 14.x | React component tests |
| **MSW** | 2.x | API mocking for frontend tests |

### Infrastructure & DevOps

| Tool | Version | Purpose |
|------|---------|---------|
| **Docker** | Multi-stage builds | Containerization (node:20-slim, python:3.11-slim, nginx:alpine) |
| **Docker Compose** | v2 | Service orchestration (base + dev/prod overlays) |
| **nginx** | alpine | Reverse proxy, SSL termination, SSE routing |
| **PostgreSQL** | 15 (alpine) | Primary relational database |
| **Neo4j** | 5 Community → **Amazon Neptune** | Graph database |
| **Prisma Migrate** | 5.22 | Database schema versioning |
| **SWC** | 1.15 | Fast TypeScript compilation (API builds) |

### Key Architectural Patterns

| Pattern | Implementation |
|---------|---------------|
| **Monorepo** | Single repo: `apps/api`, `apps/web`, `tools/app`, `infra/`, `tests/e2e` |
| **AI Agent Graph** | LangGraph state machine (Planner → Navigator → SQL Generator → Executor → Visualizer) |
| **Event Streaming** | Server-Sent Events (SSE) for real-time agent progress |
| **Multi-tenant Graph** | All graph nodes scoped by `ontologyId` property |
| **Encrypted Credentials** | AES-256-GCM for database connection credentials at rest |
| **OAuth 2.0 + JWT** | Passport strategies → JWT access + refresh tokens in HTTP-only cookies |
| **MCP Protocol** | Model Context Protocol server for tool interop |

---

## 2. Architecture Overview

Knecta is composed of the following services:

| Service | Technology | Description |
|---------|-----------|-------------|
| **API** | Node.js 20 / NestJS | Backend REST API, LLM orchestration, data agent |
| **Web** | React (Vite) / nginx:alpine | Static SPA frontend served via nginx |
| **Database** | PostgreSQL 15 | Primary relational store (users, connections, models, chats) |
| **Graph Database** | Amazon Neptune | Ontology graph storage, relationship traversal, vector similarity search |
| **Sandbox** | Python 3.11 / Gunicorn | Isolated code execution environment for data agent (pandas, matplotlib, DuckDB) |
| **Reverse Proxy** | nginx | Request routing, SSL termination, SSE streaming support |

### Production Topology

```
Internet
   │
   ▼
AWS ALB (HTTPS :443)
   │
   ├──► ECS Service: nginx (reverse proxy)
   │       │
   │       ├──► ECS Service: api (:3000)
   │       │       ├──► Amazon RDS PostgreSQL (:5432)
   │       │       ├──► Amazon Neptune (:8182)
   │       │       ├──► ECS Service: sandbox (:8000)
   │       │       ├──► Azure OpenAI / LLM Provider (external HTTPS)
   │       │       └──► Amazon S3 (file storage)
   │       │
   │       └──► ECS Service: web (:80)
   │
   └──► (health check: /nginx-health)
```

---

## 3. Compute — ECS / EC2

We recommend **Amazon ECS on Fargate** for simplicity, or **ECS on EC2** if GPU or advanced instance types are needed in the future.

### Container Definitions

| Container | Base Image | CPU | Memory (Hard Limit) | Memory (Soft Limit) | Port |
|-----------|-----------|-----|---------------------|---------------------|------|
| **api** | `node:20-slim` | 512 | 1024 MB | 512 MB | 3000 |
| **web** | `nginx:alpine` | 256 | 256 MB | 128 MB | 80 |
| **sandbox** | `python:3.11-slim` | 1024 (1 vCPU) | 1024 MB | 512 MB | 8000 |
| **nginx** (reverse proxy) | `nginx:alpine` | 256 | 256 MB | 128 MB | 80 |

> **Note:** The API container requires `openssl`, `python3`, `make`, `g++` at build time for native modules (DuckDB, Prisma). Production image is a slim Node.js runtime.

### Recommended ECS Configuration

- **Cluster type:** Fargate (serverless) or EC2 (m5.large or larger)
- **Desired count:** Minimum 1 task per service, 2 for HA
- **Auto-scaling:** Target CPU utilization 70%, scale 1→4 tasks
- **Health check grace period:** 60 seconds (API needs time for Prisma migrations on first boot)

### Alternative: Single EC2 with Docker Compose

For a simpler initial deployment, a single EC2 instance running Docker Compose is supported:

| Instance Type | vCPU | Memory | Storage | Use Case |
|--------------|------|--------|---------|----------|
| **t3.large** | 2 | 8 GB | 50 GB gp3 | Minimum viable (demo/POC) |
| **m5.xlarge** | 4 | 16 GB | 100 GB gp3 | Recommended (production) |
| **m5.2xlarge** | 8 | 32 GB | 100 GB gp3 | High concurrency |

---

## 4. Database — Amazon RDS (PostgreSQL)

### Specifications

| Parameter | Value |
|-----------|-------|
| **Engine** | PostgreSQL 15.x |
| **Instance class** | `db.t3.medium` (min) / `db.r6g.large` (recommended) |
| **Storage** | 20 GB gp3 (auto-scaling enabled, max 100 GB) |
| **Multi-AZ** | Yes (production) / No (POC) |
| **Database name** | `appdb` |
| **Port** | `5432` |
| **Backup retention** | 7 days |
| **Encryption at rest** | Yes (AWS KMS) |
| **Encryption in transit** | Yes (SSL/TLS enforced) |
| **Parameter group** | Default PostgreSQL 15 |

### Required Database Extensions

None beyond the standard PostgreSQL 15 distribution.

### Schema Management

Knecta uses **Prisma ORM** with automatic migrations. On first boot, the API container runs `prisma migrate deploy` to create all tables. The schema includes:

- Users & authentication (roles, sessions, refresh tokens)
- Database connections (encrypted credentials)
- Semantic models & ontologies
- Data agent chats & messages
- LLM provider configurations
- Data import jobs
- Settings & allowlists

### Connection Requirements

The API container must reach RDS on port **5432** (TCP). Connection string is constructed from individual environment variables:

```
postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@${POSTGRES_HOST}:5432/${POSTGRES_DB}?sslmode=require
```

---

## 5. Graph Database — Amazon Neptune

> **⚠️ IMPORTANT:** The application currently uses Neo4j 5 Community Edition with the Bolt protocol and Cypher query language. We are migrating to Amazon Neptune. The requirements below reflect the target Neptune architecture.

### Specifications

| Parameter | Value |
|-----------|-------|
| **Engine** | Amazon Neptune (latest engine version) |
| **Instance class** | `db.r5.large` (min) / `db.r5.xlarge` (recommended) |
| **Query language** | openCypher (Neptune supports openCypher since 1.2) |
| **Port** | `8182` (Neptune default, HTTPS) |
| **Multi-AZ** | Yes (production) / No (POC) |
| **Storage** | Auto-scaling (Neptune manages storage automatically) |
| **Encryption at rest** | Yes (AWS KMS) |
| **Encryption in transit** | Yes (TLS required) |
| **IAM Authentication** | Recommended (SigV4) |

### Neptune Analytics (for Vector Search)

Knecta uses **vector similarity search** on graph nodes for the data agent's dataset discovery. This requires **Neptune Analytics** capabilities:

| Parameter | Value |
|-----------|-------|
| **Feature** | Vector similarity search on `Dataset` nodes |
| **Embedding dimensions** | 1536 (text-embedding-ada-002) |
| **Similarity function** | Cosine |
| **Index name** | `dataset_embedding` |
| **Property** | `embedding` (float array on Dataset nodes) |

> **Alternative:** If Neptune Analytics vector search is not available or preferred, vector search can be offloaded to **Amazon OpenSearch** with k-NN plugin, or **pgvector** extension on the existing RDS PostgreSQL instance. We will work with the customer to select the best approach.

### Graph Data Model

```
(Dataset)─[:HAS_FIELD]─>(Field)
(Dataset)─[:RELATES_TO]─>(Dataset)
```

| Node Label | Properties |
|-----------|-----------|
| **Dataset** | `name`, `description`, `ontologyId`, `yaml`, `tableName`, `schema`, `embedding` (vector) |
| **Field** | `name`, `type`, `description`, `ontologyId`, `datasetName`, `isPrimaryKey`, `isForeignKey` |

| Relationship | Properties |
|-------------|-----------|
| **HAS_FIELD** | _(none)_ |
| **RELATES_TO** | `name`, `from`, `to`, `fromColumns`, `toColumns`, `yaml` |

### Graph Operations Used

| Operation | Notes |
|-----------|-------|
| Create nodes (batch) | `UNWIND` + `CREATE` — needs openCypher support |
| Create relationships | `MATCH` + `CREATE` — standard openCypher |
| Read all nodes/edges | `MATCH` + `RETURN` — standard |
| Shortest path traversal | Up to 5 hops on `RELATES_TO` edges — Neptune openCypher supports this |
| Delete graph (by ontologyId) | `MATCH` + `DETACH DELETE` — Neptune openCypher supports this |
| Vector similarity search | `db.index.vector.queryNodes()` → **Neptune Analytics equivalent** |

### Connection Requirements

The API container must reach Neptune on port **8182** (HTTPS/WSS). Neptune does not support username/password authentication — use **IAM authentication (SigV4)** or **VPC-only access**.

### Neptune Subnet Group

Neptune requires a **DB subnet group** with subnets in at least **2 Availability Zones** within the VPC.

---

## 6. Object Storage — Amazon S3

### Specifications

| Parameter | Value |
|-----------|-------|
| **Bucket** | One dedicated bucket for Knecta |
| **Region** | Same as compute (e.g., `us-east-1`) |
| **Versioning** | Recommended |
| **Encryption** | SSE-S3 or SSE-KMS |
| **Public access** | **Blocked** (all public access blocked) |
| **Lifecycle rules** | Optional — archive after 90 days |
| **CORS** | Not required (API generates pre-signed URLs) |

### Usage

- File uploads for data imports (CSV, Excel, Parquet)
- Maximum file size: **10 GB** (configurable)
- Pre-signed URLs for upload/download (1-hour expiry)
- Multipart upload with 10 MB part size

### Access Method

The API generates pre-signed URLs server-side. The container needs **S3 read/write** access via IAM role (preferred) or access keys.

---

## 7. LLM / AI Services

Knecta requires access to a Large Language Model for:
- Semantic model generation (analyzing database schemas)
- Ontology creation (knowledge graph construction)
- Data agent (natural language → SQL → visualization)
- Embedding generation (vector representations for search)

### Supported Providers

| Provider | Models | Endpoint |
|---------|--------|----------|
| **Azure OpenAI** | gpt-4o, text-embedding-ada-002 | Customer's Azure OpenAI endpoint |
| **OpenAI** | gpt-4o, text-embedding-3-small | `api.openai.com` |
| **Anthropic** | Claude Sonnet 4.5 | `api.anthropic.com` |

### Network Requirements

The API container must have **outbound HTTPS (443)** access to the LLM provider endpoint. If the customer uses Azure OpenAI within their network, ensure the endpoint is reachable from the VPC.

### Embedding Provider

Vector embeddings are generated for ontology datasets. The same Azure OpenAI endpoint can serve both chat completions and embeddings:

| Parameter | Value |
|-----------|-------|
| **Embedding model** | `text-embedding-ada-002` |
| **Dimensions** | 1536 |
| **Deployment name** | Must be configured separately on Azure OpenAI |

---

## 8. Networking & Security Groups

### VPC Requirements

| Parameter | Value |
|-----------|-------|
| **VPC** | Dedicated or shared VPC |
| **CIDR** | `/16` or larger (e.g., `10.0.0.0/16`) |
| **Subnets** | Minimum 2 AZs |
| **Public subnets** | For ALB, NAT Gateway |
| **Private subnets** | For ECS tasks, RDS, Neptune |
| **NAT Gateway** | Required (for containers to reach external APIs) |
| **Internet Gateway** | Required (for ALB inbound traffic) |

### Security Groups

#### SG-ALB (Application Load Balancer)

| Direction | Protocol | Port | Source | Description |
|-----------|---------|------|--------|-------------|
| Inbound | TCP | 443 | `0.0.0.0/0` | HTTPS from internet |
| Inbound | TCP | 80 | `0.0.0.0/0` | HTTP (redirect to HTTPS) |
| Outbound | TCP | 80 | SG-ECS | To nginx container |

#### SG-ECS (ECS Tasks / EC2 Instance)

| Direction | Protocol | Port | Source/Destination | Description |
|-----------|---------|------|-------------------|-------------|
| Inbound | TCP | 80 | SG-ALB | From ALB to nginx |
| Inbound | TCP | 3000 | SG-ECS (self) | nginx → API (internal) |
| Inbound | TCP | 8000 | SG-ECS (self) | API → Sandbox (internal) |
| Inbound | TCP | 5173 | SG-ECS (self) | nginx → Web dev (internal) |
| Outbound | TCP | 5432 | SG-RDS | To PostgreSQL |
| Outbound | TCP | 8182 | SG-Neptune | To Neptune |
| Outbound | TCP | 443 | `0.0.0.0/0` | To LLM APIs, S3, external services |

#### SG-RDS (PostgreSQL)

| Direction | Protocol | Port | Source | Description |
|-----------|---------|------|--------|-------------|
| Inbound | TCP | 5432 | SG-ECS | From API container |

#### SG-Neptune (Graph Database)

| Direction | Protocol | Port | Source | Description |
|-----------|---------|------|--------|-------------|
| Inbound | TCP | 8182 | SG-ECS | From API container |

### Internal Service Communication (Container-to-Container)

All inter-container communication happens over the Docker bridge network (or ECS task networking). No public exposure required for internal services:

| From | To | Port | Protocol | Purpose |
|------|------|------|----------|---------|
| nginx | api | 3000 | HTTP | API requests, SSE streams |
| nginx | web | 80 | HTTP | Frontend static files |
| api | sandbox | 8000 | HTTP | Python code execution |
| api | RDS | 5432 | TCP | Database queries |
| api | Neptune | 8182 | HTTPS | Graph queries, vector search |
| api | S3 | 443 | HTTPS | File upload/download |
| api | LLM endpoint | 443 | HTTPS | AI model inference |

### SSE (Server-Sent Events) Considerations

The application uses **SSE streaming** for real-time updates. The ALB and any intermediate proxies must support:
- Long-lived HTTP connections (up to **5 minutes** for agent execution)
- No response buffering on SSE routes
- Idle timeout on ALB: set to **300 seconds** minimum

SSE routes:
- `/api/semantic-models/runs/{id}/stream`
- `/api/data-imports/runs/{id}/stream`
- `/api/data-agent/chats/{id}/messages`
- `/api/data-agent/mcp` (MCP Streamable HTTP)

---

## 9. Load Balancer — ALB

| Parameter | Value |
|-----------|-------|
| **Type** | Application Load Balancer (ALB) |
| **Scheme** | Internet-facing |
| **Listeners** | HTTPS (443) → Target Group; HTTP (80) → redirect to HTTPS |
| **Target Group** | nginx container, port 80 |
| **Health check path** | `/nginx-health` |
| **Health check interval** | 30 seconds |
| **Idle timeout** | **300 seconds** (required for SSE streaming) |
| **Stickiness** | Not required |
| **WAF** | Recommended (AWS WAF with managed rules) |

### Routing

All routing is handled by the nginx reverse proxy inside the container network. The ALB simply forwards everything to the nginx container:

| ALB Rule | Target |
|----------|--------|
| `/*` (default) | nginx:80 |

Nginx then routes internally:
- `/api/*` → `api:3000`
- `/.well-known/*` → `api:3000` (OAuth discovery)
- `/*` → `web:80` (React SPA)

---

## 10. DNS & TLS

| Parameter | Value |
|-----------|-------|
| **Domain** | Customer-provided (e.g., `knecta.customer.com`) |
| **DNS** | Route 53 CNAME/Alias → ALB |
| **TLS Certificate** | AWS Certificate Manager (ACM) — attached to ALB |
| **Minimum TLS** | TLS 1.2 |

### OAuth Callback URLs

Once the domain is assigned, the following callback URLs must be configured in the identity provider:

```
https://<domain>/api/auth/google/callback
https://<domain>/api/auth/microsoft/callback
```

---

## 11. Identity & Authentication

Knecta supports the following authentication methods:

| Method | Provider | Requirements |
|--------|---------|-------------|
| **Microsoft / Azure AD (recommended)** | Azure AD / Entra ID | Client ID, Client Secret, Tenant ID |
| **Google OAuth** | Google Cloud | Client ID, Client Secret |

### Azure AD Setup (Recommended for Enterprise)

1. Register an application in Azure AD / Entra ID
2. Configure redirect URI: `https://<domain>/api/auth/microsoft/callback`
3. Grant permissions: `openid`, `profile`, `email`
4. Provide to Knecta team:
   - `MICROSOFT_CLIENT_ID`
   - `MICROSOFT_CLIENT_SECRET`
   - `MICROSOFT_TENANT_ID`

### Initial Admin User

Set `INITIAL_ADMIN_EMAIL` to the email of the first admin user. The first user to log in with this email is automatically assigned the Admin role.

---

## 12. Secrets Management

We recommend **AWS Secrets Manager** or **AWS Systems Manager Parameter Store** for storing sensitive configuration.

### Required Secrets

| Secret | Description | Example |
|--------|------------|---------|
| `POSTGRES_PASSWORD` | RDS master password | _(strong random)_ |
| `JWT_SECRET` | JWT signing key (min 32 chars) | `openssl rand -base64 32` |
| `COOKIE_SECRET` | Cookie signing key (min 32 chars) | `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | AES-256-GCM key for credential encryption | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `AZURE_OPENAI_API_KEY` | LLM provider API key | _(from Azure portal)_ |
| `MICROSOFT_CLIENT_SECRET` | Azure AD OAuth secret | _(from Azure portal)_ |
| `GOOGLE_CLIENT_SECRET` | Google OAuth secret | _(from Google Cloud Console)_ |

### Non-Secret Configuration

| Variable | Description | Example |
|----------|------------|---------|
| `POSTGRES_HOST` | RDS endpoint | `knecta-db.xxx.us-east-1.rds.amazonaws.com` |
| `POSTGRES_DB` | Database name | `appdb` |
| `POSTGRES_USER` | Database user | `knecta` |
| `POSTGRES_SSL` | Enforce SSL | `true` |
| `NEPTUNE_ENDPOINT` | Neptune cluster endpoint | `knecta-graph.xxx.us-east-1.neptune.amazonaws.com` |
| `NEPTUNE_PORT` | Neptune port | `8182` |
| `AZURE_OPENAI_ENDPOINT` | Azure OpenAI base URL | `https://xxx.openai.azure.com` |
| `AZURE_OPENAI_DEPLOYMENT` | Model deployment name | `gpt-4o` |
| `AZURE_OPENAI_API_VERSION` | API version | `2024-02-01` |
| `S3_BUCKET` | S3 bucket name | `knecta-files-prod` |
| `S3_REGION` | AWS region | `us-east-1` |
| `INITIAL_ADMIN_EMAIL` | First admin user | `admin@customer.com` |
| `APP_URL` | Public URL | `https://knecta.customer.com` |

---

## 13. Observability (Optional)

Knecta includes built-in OpenTelemetry instrumentation. If the customer has an observability platform, traces, metrics, and logs can be exported.

| Parameter | Value |
|-----------|-------|
| **Protocol** | OTLP (OpenTelemetry Protocol) |
| **Transport** | HTTP (port 4318) or gRPC (port 4317) |
| **Compatible platforms** | AWS X-Ray, Datadog, Grafana, New Relic, Uptrace |

### Configuration

| Variable | Description |
|----------|------------|
| `OTEL_ENABLED` | `true` to enable |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Collector endpoint (e.g., `http://otel-collector:4318`) |
| `OTEL_SERVICE_NAME` | `knecta-api` |
| `LOG_LEVEL` | `info` (production) / `debug` (troubleshooting) |

If using **AWS X-Ray**, deploy the ADOT (AWS Distro for OpenTelemetry) collector as a sidecar.

---

## 14. IAM Roles & Policies

### ECS Task Role (attached to API container)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "S3Access",
      "Effect": "Allow",
      "Action": [
        "s3:PutObject",
        "s3:GetObject",
        "s3:DeleteObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::knecta-files-prod",
        "arn:aws:s3:::knecta-files-prod/*"
      ]
    },
    {
      "Sid": "NeptuneAccess",
      "Effect": "Allow",
      "Action": [
        "neptune-db:connect",
        "neptune-db:ReadDataViaQuery",
        "neptune-db:WriteDataViaQuery",
        "neptune-db:DeleteDataViaQuery",
        "neptune-db:GetQueryStatus",
        "neptune-db:CancelQuery"
      ],
      "Resource": "arn:aws:neptune-db:<region>:<account-id>:cluster-*/*"
    },
    {
      "Sid": "SecretsAccess",
      "Effect": "Allow",
      "Action": [
        "secretsmanager:GetSecretValue"
      ],
      "Resource": "arn:aws:secretsmanager:<region>:<account-id>:secret:knecta/*"
    }
  ]
}
```

### ECS Task Execution Role

Standard `ecsTaskExecutionRole` with:
- `AmazonECSTaskExecutionRolePolicy` (managed)
- Permission to pull from ECR (if using private registry)
- Permission to read secrets from Secrets Manager / SSM

---

## 15. Environment Variables Reference

Complete list of environment variables required by the API service:

| Variable | Required | Default | Description |
|----------|---------|---------|-------------|
| `NODE_ENV` | Yes | `production` | Runtime environment |
| `PORT` | No | `3000` | API listen port |
| `APP_URL` | Yes | — | Public URL of the application |
| **Database** | | | |
| `POSTGRES_HOST` | Yes | — | RDS endpoint |
| `POSTGRES_PORT` | No | `5432` | Database port |
| `POSTGRES_USER` | Yes | — | Database username |
| `POSTGRES_PASSWORD` | Yes | — | Database password |
| `POSTGRES_DB` | No | `appdb` | Database name |
| `POSTGRES_SSL` | No | `false` | Enable SSL (`true` for production) |
| **Graph Database** | | | |
| `NEPTUNE_ENDPOINT` | Yes | — | Neptune cluster endpoint |
| `NEPTUNE_PORT` | No | `8182` | Neptune port |
| **Authentication** | | | |
| `JWT_SECRET` | Yes | — | JWT signing key |
| `JWT_ACCESS_TTL_MINUTES` | No | `15` | Access token lifetime |
| `JWT_REFRESH_TTL_DAYS` | No | `14` | Refresh token lifetime |
| `COOKIE_SECRET` | Yes | — | Cookie signing key |
| **OAuth** | | | |
| `MICROSOFT_CLIENT_ID` | Yes* | — | Azure AD app client ID |
| `MICROSOFT_CLIENT_SECRET` | Yes* | — | Azure AD app secret |
| `MICROSOFT_TENANT_ID` | No | `common` | Azure AD tenant |
| `MICROSOFT_CALLBACK_URL` | Yes* | — | `https://<domain>/api/auth/microsoft/callback` |
| `GOOGLE_CLIENT_ID` | Yes* | — | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Yes* | — | Google OAuth secret |
| `GOOGLE_CALLBACK_URL` | Yes* | — | `https://<domain>/api/auth/google/callback` |
| **LLM** | | | |
| `LLM_DEFAULT_PROVIDER` | Yes | — | `azure`, `openai`, or `anthropic` |
| `AZURE_OPENAI_API_KEY` | Yes† | — | Azure OpenAI key |
| `AZURE_OPENAI_ENDPOINT` | Yes† | — | Azure OpenAI endpoint |
| `AZURE_OPENAI_DEPLOYMENT` | Yes† | — | Deployment name (e.g., `gpt-4o`) |
| `AZURE_OPENAI_API_VERSION` | Yes† | — | API version (e.g., `2024-02-01`) |
| **Embeddings** | | | |
| `EMBEDDING_DEFAULT_PROVIDER` | No | auto-detect | `azure`, `openai` |
| **Storage** | | | |
| `STORAGE_PROVIDER` | No | `s3` | Storage backend |
| `S3_BUCKET` | Yes | — | S3 bucket name |
| `S3_REGION` | Yes | — | AWS region |
| **Security** | | | |
| `ENCRYPTION_KEY` | Yes | — | AES-256-GCM key (base64) |
| `INITIAL_ADMIN_EMAIL` | Yes | — | First admin user email |
| **Sandbox** | | | |
| `SANDBOX_URL` | No | `http://sandbox:8000` | Python sandbox URL |

> \* At least one OAuth provider (Microsoft or Google) is required.  
> † Required when `LLM_DEFAULT_PROVIDER=azure`.

---

## 16. Resource Sizing Summary

### Minimum (POC / Demo)

| Resource | AWS Service | Specification | Est. Monthly Cost |
|----------|------------|--------------|-------------------|
| Compute | EC2 `t3.large` | 2 vCPU, 8 GB | ~$60 |
| Database | RDS `db.t3.medium` | 2 vCPU, 4 GB, 20 GB storage | ~$50 |
| Graph DB | Neptune `db.r5.large` | 2 vCPU, 16 GB | ~$290 |
| Storage | S3 Standard | 50 GB | ~$1 |
| Load Balancer | ALB | 1 ALB | ~$22 |
| NAT Gateway | NAT | 1 NAT Gateway | ~$45 |
| **Total** | | | **~$468/mo** |

### Recommended (Production)

| Resource | AWS Service | Specification | Est. Monthly Cost |
|----------|------------|--------------|-------------------|
| Compute | ECS Fargate | 4 tasks (API×2, Web×1, Sandbox×1) | ~$120 |
| Database | RDS `db.r6g.large` | 2 vCPU, 16 GB, 50 GB, Multi-AZ | ~$290 |
| Graph DB | Neptune `db.r5.xlarge` | 4 vCPU, 32 GB, Multi-AZ | ~$580 |
| Storage | S3 Standard | 500 GB | ~$12 |
| Load Balancer | ALB | 1 ALB | ~$22 |
| NAT Gateway | NAT | 2 NAT Gateways (HA) | ~$90 |
| Secrets | Secrets Manager | 10 secrets | ~$4 |
| DNS | Route 53 | 1 hosted zone | ~$1 |
| WAF | AWS WAF | Core rule set | ~$10 |
| **Total** | | | **~$1,129/mo** |

> Costs are approximate (US East, on-demand pricing, March 2026). Reserved instances/savings plans reduce costs significantly.

---

## 17. Network Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                          AWS VPC (10.0.0.0/16)                      │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │              Public Subnets (10.0.1.0/24, 10.0.2.0/24)     │    │
│  │                                                             │    │
│  │   ┌─────────────┐          ┌──────────────┐                │    │
│  │   │     ALB     │          │  NAT Gateway │                │    │
│  │   │  :443/:80   │          │              │                │    │
│  │   └──────┬──────┘          └──────┬───────┘                │    │
│  └──────────┼────────────────────────┼────────────────────────┘    │
│             │                        │                              │
│  ┌──────────┼────────────────────────┼────────────────────────┐    │
│  │          │  Private Subnets (10.0.10.0/24, 10.0.11.0/24)  │    │
│  │          ▼                        │                         │    │
│  │   ┌─────────────┐                │                         │    │
│  │   │    nginx     │                │    Outbound to:         │    │
│  │   │    :80       │                │    • LLM APIs (:443)    │    │
│  │   └───┬─────┬───┘                │    • S3 (:443)          │    │
│  │       │     │                     │                         │    │
│  │       ▼     ▼                                               │    │
│  │  ┌────────┐ ┌────────┐   ┌──────────┐                      │    │
│  │  │  api   │ │  web   │   │ sandbox  │                      │    │
│  │  │ :3000  │ │  :80   │   │  :8000   │                      │    │
│  │  └───┬──┬─┘ └────────┘   └──────────┘                      │    │
│  │      │  │                                                   │    │
│  └──────┼──┼───────────────────────────────────────────────────┘    │
│         │  │                                                        │
│  ┌──────┼──┼───────────────────────────────────────────────────┐    │
│  │      │  │  Data Subnets (10.0.20.0/24, 10.0.21.0/24)       │    │
│  │      │  │                                                   │    │
│  │      ▼  ▼                                                   │    │
│  │  ┌──────────┐    ┌────────────────┐                         │    │
│  │  │   RDS    │    │    Neptune     │                         │    │
│  │  │  :5432   │    │     :8182      │                         │    │
│  │  │PostgreSQL│    │  (graph + vec) │                         │    │
│  │  └──────────┘    └────────────────┘                         │    │
│  └─────────────────────────────────────────────────────────────┘    │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘

External:
  ┌────────────┐   ┌──────────────┐   ┌──────────────┐
  │ Azure AD   │   │ Azure OpenAI │   │  Amazon S3   │
  │ (OAuth)    │   │ (LLM + Emb.) │   │  (Files)     │
  │  :443      │   │    :443      │   │    :443      │
  └────────────┘   └──────────────┘   └──────────────┘
```

---

## 18. Pre-Deployment Checklist

### AWS Resources to Provision

- [ ] **VPC** with public + private + data subnets across 2 AZs
- [ ] **Internet Gateway** attached to VPC
- [ ] **NAT Gateway** in public subnet (1 for POC, 2 for HA)
- [ ] **Security Groups** as specified in Section 8
- [ ] **ALB** with HTTPS listener, idle timeout = 300s
- [ ] **ACM Certificate** for the application domain
- [ ] **Route 53** DNS record pointing to ALB
- [ ] **RDS PostgreSQL 15** instance in data subnet
  - [ ] Database `appdb` created
  - [ ] User credentials generated and stored in Secrets Manager
- [ ] **Amazon Neptune** cluster in data subnet
  - [ ] openCypher query language enabled
  - [ ] Neptune Analytics (if vector search will be on Neptune)
  - [ ] IAM authentication configured
- [ ] **S3 Bucket** with public access blocked
  - [ ] Bucket policy for ECS task role
- [ ] **ECR Repositories** (if using ECS): `knecta-api`, `knecta-web`, `knecta-sandbox`, or a single EC2 instance with Docker
- [ ] **ECS Cluster** (Fargate or EC2) — or EC2 instance with Docker Compose
- [ ] **Secrets Manager** secrets created (see Section 12)
- [ ] **IAM Roles** (ECS task role + execution role) with policies from Section 14

### Customer to Provide

- [ ] AWS Account ID and target region
- [ ] VPC ID (if using existing) or approval to create new
- [ ] Domain name for the application
- [ ] Azure AD tenant ID + registered app credentials (Client ID, Secret)
- [ ] Azure OpenAI endpoint + API key + deployment names (chat + embedding)
- [ ] S3 bucket name (or approval to create)
- [ ] Email address for the initial admin user
- [ ] Outbound internet access policy (whitelist of external domains if restricted):
  - LLM provider endpoint (e.g., `*.openai.azure.com`)
  - OAuth provider (e.g., `login.microsoftonline.com`)
  - S3 endpoint (e.g., `s3.us-east-1.amazonaws.com`)

### Knecta Team Will Provide

- [ ] Docker images (pushed to ECR or delivered as tarballs)
- [ ] Docker Compose file / ECS task definitions
- [ ] Environment variable template (`.env.example`)
- [ ] Database migration scripts (run automatically on first boot)
- [ ] Deployment runbook

---

## Appendix: Port Summary

| Port | Protocol | Service | Exposure |
|------|---------|---------|----------|
| **443** | HTTPS | ALB (inbound) | Internet-facing |
| **80** | HTTP | ALB (redirect to 443) | Internet-facing |
| **80** | HTTP | nginx (internal) | ALB → nginx only |
| **3000** | HTTP | API (NestJS) | Internal only |
| **8000** | HTTP | Sandbox (Python) | Internal only |
| **80** | HTTP | Web (nginx/React) | Internal only |
| **5432** | TCP | RDS PostgreSQL | Data subnet only |
| **8182** | HTTPS | Neptune | Data subnet only |

> No database or internal service ports should ever be exposed to the internet.
