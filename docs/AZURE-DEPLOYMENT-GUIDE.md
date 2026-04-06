# The Ontology Master App — Azure Deployment Presentation

> 📽️ **Presentation Deck — Azure Cloud Deployment Strategy**  
> **Date:** April 2026  
> **Prepared for:** Technical stakeholders, platform teams, and decision-makers  
> **Prepared by:** Engineering Team

---

## 📋 Agenda

| # | Topic | Duration |
|---|-------|----------|
| 1 | [What We Built](#slide-1--what-we-built) | 5 min |
| 2 | [How It Works — Architecture Deep Dive](#slide-2--how-it-works) | 10 min |
| 3 | [Where We Are Today](#slide-3--where-we-are-today) | 5 min |
| 4 | [Azure Deployment — Three Options](#slide-4--azure-deployment-options) | 15 min |
| 5 | [CI/CD with GitHub Actions](#slide-5--cicd-with-github-actions) | 10 min |
| 6 | [Infrastructure as Code](#slide-6--infrastructure-as-code) | 10 min |
| 7 | [Cost Comparison & Recommendation](#slide-7--cost-comparison--recommendation) | 5 min |
| 8 | [Roadmap & Next Steps](#slide-8--roadmap--next-steps) | 5 min |

---

# Slide 1 — What We Built

## The Ontology Master App

**Ask your data questions in plain English. Get answers with SQL, charts, and explanations.**

The Ontology Master App is an AI-powered data platform. Users connect their databases, and an AI agent uses a **knowledge graph** (ontology) to understand the data landscape — tables, columns, relationships, join paths — then writes SQL, runs it, verifies the results, and explains the answer in natural language.

### The Value Proposition

```
┌─────────────────────────────────────────────────────────────────────┐
│                                                                     │
│   "What was our total revenue by region last quarter?"              │
│                                                                     │
│                          ┌─────┐                                    │
│                          │  ▼  │                                    │
│                                                                     │
│   ┌──────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐       │
│   │          │   │          │   │          │   │          │       │
│   │  PLAN    │──►│ NAVIGATE │──►│ BUILD    │──►│ EXECUTE  │       │
│   │          │   │          │   │  SQL     │   │          │       │
│   │ What do  │   │ Find the │   │ Write    │   │ Run the  │       │
│   │ we need? │   │ tables & │   │ the      │   │ query    │       │
│   │          │   │ joins    │   │ query    │   │          │       │
│   └──────────┘   └──────────┘   └──────────┘   └──────────┘       │
│                                                       │             │
│                                                       ▼             │
│                                  ┌──────────┐   ┌──────────┐       │
│                                  │          │   │          │       │
│                                  │ EXPLAIN  │◄──│ VERIFY   │       │
│                                  │          │   │          │       │
│                                  │ Answer   │   │ Validate │       │
│                                  │ in plain │   │ results, │       │
│                                  │ English  │   │ generate │       │
│                                  │ + chart  │   │ charts   │       │
│                                  └──────────┘   └──────────┘       │
│                                                                     │
│   Result: "$4.2M total — West region led with 38% of revenue."     │
│   + interactive bar chart                                           │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

### Key Capabilities

| Capability | Description |
|-----------|-------------|
| 🧠 **AI Data Agent** | 6-phase pipeline powered by LLMs (Azure OpenAI, OpenAI, Anthropic) |
| 🕸️ **Knowledge Graph** | Ontology of datasets, fields, and relationships for intelligent join-path discovery |
| 🔌 **Multi-Database** | Connect PostgreSQL, SQL Server, MySQL, Snowflake, Databricks |
| 📊 **Auto Visualization** | Python sandbox generates charts from query results |
| 🔐 **Enterprise Auth** | OAuth 2.0 (Azure AD / Google), RBAC, encrypted credentials |
| 🤖 **MCP Protocol** | AI clients (Claude, ChatGPT, Cursor) can query data via Model Context Protocol |
| 📁 **Data Import** | Upload CSV, Excel, Parquet files for analysis |

---

# Slide 2 — How It Works

## Application Architecture

The Ontology Master App runs as a set of **Docker containers** — a React frontend, a NestJS API backend, a Neo4j graph database, and a Python sandbox for code execution.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                                                                              │
│   USERS                                                                      │
│   ├── Web Browser (React UI)                                                │
│   ├── AI Clients (Claude, ChatGPT, Cursor — via MCP protocol)              │
│   └── CLI Tool                                                               │
│                                                                              │
└──────────────────────┬───────────────────────────────────────────────────────┘
                       │ HTTPS (:443)
                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     REVERSE PROXY  (Nginx)                                   │
│                                                                              │
│   • TLS termination              • Path-based routing                       │
│   • SSE streaming (no buffer)    • 5-min timeout for agent routes           │
│   • Security headers             • 110 MB upload limit                      │
│                                                                              │
│   ┌──────────────────────┐    ┌────────────────────────────────────┐         │
│   │ /*        → Web App  │    │ /api/*          → API Server      │         │
│   │ /.well-known/* → API │    │ /api/data-agent/mcp → API (SSE)   │         │
│   └──────────────────────┘    └────────────────────────────────────┘         │
└────────┬──────────────────────────────────┬──────────────────────────────────┘
         │                                  │
         ▼                                  ▼
┌─────────────────────┐    ┌────────────────────────────────────────────────────┐
│                     │    │                                                    │
│   WEB APP           │    │   API SERVER  (NestJS + Fastify)                  │
│   (React SPA)       │    │                                                    │
│                     │    │   ┌─────────────────────────────────────────────┐  │
│   • Material UI     │    │   │ Auth         │ Users & RBAC               │  │
│   • React Router    │    │   │ Connections   │ Semantic Models            │  │
│   • Chart rendering │    │   │ Ontology      │ Data Agent (LangGraph)    │  │
│   • Graph viz       │    │   │ Storage       │ Data Import               │  │
│   • Code editor     │    │   │ MCP Server    │ Settings & Audit          │  │
│                     │    │   └─────────────────────────────────────────────┘  │
│   nginx:alpine      │    │                                                    │
│   Port 80           │    │   node:20-slim  /  Port 3000                      │
│                     │    │                                                    │
└─────────────────────┘    └─────┬──────────────┬──────────────┬───────────────┘
                                 │              │              │
                   ┌─────────────┘        ┌─────┘        ┌────┘
                   ▼                      ▼              ▼
┌──────────────────────┐  ┌──────────────────┐  ┌────────────────────┐
│   APP DATABASE       │  │  KNOWLEDGE GRAPH │  │  PYTHON SANDBOX    │
│   (PostgreSQL 15)    │  │  (Neo4j 5)       │  │  (Flask/Gunicorn)  │
│                      │  │                  │  │                    │
│   • Users & roles    │  │  • Datasets      │  │  • pandas          │
│   • Chats & messages │  │  • Fields        │  │  • matplotlib      │
│   • Connections      │  │  • Relationships │  │  • DuckDB          │
│   • Semantic models  │  │  • Embeddings    │  │  • seaborn         │
│   • Import jobs      │  │                  │  │                    │
│   • Audit trail      │  │  Cypher queries  │  │  Isolated code     │
│                      │  │  + vector search │  │  execution for     │
│   Port 5432          │  │  Port 7687       │  │  charts & verify   │
│   (managed service)  │  │  (container)     │  │  Port 8000         │
└──────────────────────┘  └──────────────────┘  └────────────────────┘

         EXTERNAL SERVICES
         ┌──────────────────────┐  ┌───────────────────────┐
         │  LLM Provider        │  │  User's Databases     │
         │  • Azure OpenAI      │  │  • PostgreSQL         │
         │  • OpenAI            │  │  • SQL Server         │
         │  • Anthropic         │  │  • MySQL / Snowflake  │
         │  • GPT-4o + embed.   │  │  • Databricks         │
         └──────────────────────┘  └───────────────────────┘
```

### Container Inventory

> 💡 **Key point:** These are the same Docker images regardless of deployment target.  
> The containers don't change — only *where* they run changes.

| # | Container | Image | Port | Memory | Stateful? | Purpose |
|---|-----------|-------|------|--------|-----------|---------|
| 1 | **api** | `node:20-slim` | 3000 | 512 MB | No | Backend, auth, agent orchestration |
| 2 | **web** | `nginx:alpine` | 80 | 128 MB | No | React SPA (static files) |
| 3 | **neo4j** | `neo4j:5-community` | 7687 | 1 GB | **Yes** | Knowledge graph |
| 4 | **sandbox** | `python:3.11-slim` | 8000 | 512 MB | No | Code execution, charts |
| 5 | **db** | `postgres:15-alpine` or managed | 5432 | 256 MB | **Yes** | Application data |

### Critical Networking Requirement: SSE Streaming

The Data Agent streams real-time progress to the browser via **Server-Sent Events (SSE)**. This is the most infrastructure-sensitive aspect of the application.

```
Browser ◄───── SSE stream (text/event-stream) ───── API Server

  Events flow for 30 seconds to 5 minutes:
  
  { phase: "plan",     status: "Analyzing your question..." }
  { phase: "navigate", datasets: ["orders", "customers"]    }
  { phase: "sql",      query: "SELECT region, SUM(...)..."   }
  { phase: "execute",  rowCount: 42                          }
  { phase: "verify",   chart: "data:image/png;base64,..."   }
  { phase: "explain",  answer: "Revenue was $4.2M..."       }
```

**Any load balancer, gateway, or proxy MUST:**
- ✅ Support HTTP/1.1 (SSE doesn't work over HTTP/2 in most setups)
- ✅ Set idle timeout ≥ **300 seconds** (5 minutes)
- ✅ Disable response buffering on agent routes
- ❌ Must NOT terminate connections after 60s (default on many Azure services)

---

# Slide 3 — Where We Are Today

## Current Production Deployment

Today, the Ontology Master App runs on a **single Ubuntu VPS** with Docker Compose. It's straightforward, reliable, and we've been running it in production.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     CURRENT STATE: Single VPS                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│   Internet ──► VPS Nginx (host network, TLS via Let's Encrypt)             │
│                     │                                                       │
│                     ├── /api/*  → 127.0.0.1:3100 ─┐                        │
│                     └── /*      → 127.0.0.1:3101   │                       │
│                                                    │                       │
│   ┌────────────────────────────────────────────────┼───────────────────┐   │
│   │  Docker Compose (bridge network)               │                   │   │
│   │                                                │                   │   │
│   │  ┌────────────┐  ┌────────────┐               │                   │   │
│   │  │  api :3000  │  │  web :80   │               │                   │   │
│   │  │  ► :3100    │  │  ► :3101   │               │                   │   │
│   │  └──┬──────────┘  └────────────┘               │                   │   │
│   │     │                                          │                   │   │
│   │     ├──► neo4j :7687  (internal only)          │                   │   │
│   │     ├──► sandbox :8000 (internal only)         │                   │   │
│   │     └──► Cloud PostgreSQL (external)           │                   │   │
│   │                                                                    │   │
│   └────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
│   External: AWS S3 (storage) │ OpenAI/Anthropic (LLM)                      │
│   Deploy: SSH + git pull + docker compose up                               │
│   Secrets: .env file on disk                                               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### What Works Well ✅

- Simple to understand and operate
- Single `docker compose up -d` deploys everything
- Existing shell scripts handle install, update, rollback
- Low cost (~$50-80/mo for VPS + cloud DB)

### What We Want to Improve 🎯

| Gap | Impact |
|-----|--------|
| Single point of failure | VM goes down = app goes down |
| Manual deploys via SSH | Slow, error-prone, no audit trail |
| No auto-scaling | Can't handle traffic spikes |
| `.env` file for secrets | Not enterprise-grade |
| No CI/CD pipeline | Builds happen on the server |
| No Infrastructure as Code | Can't reproduce environment reliably |
| Manual TLS renewal | Certbot cron can fail silently |
| No centralized logging | SSH + `docker logs` to debug |

---

# Slide 4 — Azure Deployment Options

We've designed three deployment paths. They use the **exact same Docker images** — only the orchestration and surrounding infrastructure changes.

```
                    SAME DOCKER IMAGES
                    ┌─────────────────┐
                    │  api  │  web    │
                    │  neo4j │ sandbox │
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
     ┌────────────┐  ┌────────────┐  ┌────────────┐
     │  Option A  │  │  Option B  │  │  Option C  │
     │            │  │            │  │            │
     │  Azure VM  │  │ Container  │  │    AKS     │
     │  + Docker  │  │   Apps     │  │            │
     │  Compose   │  │            │  │ Kubernetes │
     │            │  │ Serverless │  │            │
     │  🟢 Simple │  │ 🟡 Managed │  │ 🔴 Enterprise│
     └────────────┘  └────────────┘  └────────────┘
```

---

## Option A — Azure VM with Docker Compose

> 🟢 **Simplest** — Mirrors exactly what we do today on the VPS  
> ⏱️ Setup: Hours  |  💰 Cost: ~$100–200/mo  |  👥 Best for: POC, small teams

### Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              AZURE  (East US)                                │
│                                                                              │
│   Internet ──► NSG ──► Static Public IP                                      │
│                              │                                               │
│                              ▼                                               │
│   ┌──────────────────────────────────────────────────────────────────────┐   │
│   │  Azure VM  (Standard_B2ms — 2 vCPU, 8 GB, 64 GB SSD)              │   │
│   │  Ubuntu 22.04 LTS                                                   │   │
│   │                                                                     │   │
│   │  ┌──────────────────────────────────────────────────────────────┐   │   │
│   │  │  Host Nginx  (TLS termination — Let's Encrypt / Certbot)    │   │   │
│   │  │  /api/* → :3100    /* → :3101    SSE: 300s timeout          │   │   │
│   │  └──────────┬────────────────────────┬─────────────────────────┘   │   │
│   │             │                        │                              │   │
│   │  ┌──────────▼────────────────────────▼─────────────────────────┐   │   │
│   │  │  Docker Compose  (compose.yml — same file as VPS)           │   │   │
│   │  │                                                             │   │   │
│   │  │  ┌────────┐  ┌────────┐  ┌────────┐  ┌──────────┐         │   │   │
│   │  │  │  api   │  │  web   │  │ neo4j  │  │ sandbox  │         │   │   │
│   │  │  │ :3000  │  │  :80   │  │ :7687  │  │  :8000   │         │   │   │
│   │  │  └──┬─────┘  └────────┘  └────────┘  └──────────┘         │   │   │
│   │  │     │            Docker volume: neo4j-data                  │   │   │
│   │  └─────┼───────────────────────────────────────────────────────┘   │   │
│   └────────┼───────────────────────────────────────────────────────────┘   │
│            │                                                               │
│     ┌──────▼─────────────────┐  ┌─────────────────┐  ┌────────────────┐   │
│     │  Azure DB for         │  │  Azure OpenAI   │  │  Azure Blob    │   │
│     │  PostgreSQL Flexible  │  │  (gpt-4o +      │  │  Storage       │   │
│     │  (B1ms, 32 GB)        │  │   embeddings)   │  │  (Hot, LRS)    │   │
│     └────────────────────────┘  └─────────────────┘  └────────────────┘   │
│                                                                            │
└────────────────────────────────────────────────────────────────────────────┘
```

### What's the Same vs. What Changes

| Aspect | VPS (Today) | Azure VM |
|--------|-------------|----------|
| Docker Compose file | ✅ Same | ✅ **Same file** |
| Container images | ✅ Same | ✅ **Same images** |
| Deploy scripts | `install.sh`, `update.sh` | ✅ **Same scripts** |
| PostgreSQL | Cloud-hosted | Azure DB for PostgreSQL |
| File storage | AWS S3 | Azure Blob Storage |
| LLM | OpenAI / Anthropic | Azure OpenAI |
| Secrets | `.env` file | `.env` file (same) |
| TLS | Certbot | Certbot (same) |

**Bottom line:** Change 5-6 env vars in `.env`, run the same install script. Done.

---

## Option B — Azure Container Apps  ⭐ Recommended

> 🟡 **Managed** — Serverless containers, no VMs to patch  
> ⏱️ Setup: 1–2 days  |  💰 Cost: ~$300–400/mo  |  👥 Best for: Production

### Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              AZURE  (East US)                                │
│                                                                              │
│   Internet                                                                    │
│      │                                                                        │
│      ▼                                                                        │
│   ┌──────────────────────────────────────────────────────────────────────┐    │
│   │  Azure Front Door  (Standard)                                        │    │
│   │  ✓ Global CDN          ✓ Managed TLS (auto-renew)                   │    │
│   │  ✓ WAF (OWASP rules)   ✓ Custom domain                             │    │
│   │                                                                      │    │
│   │  Route: /api/*  → API origin     Route: /* → Web origin             │    │
│   └───────────┬──────────────────────────────────┬───────────────────────┘    │
│               │                                  │                            │
│               ▼                                  ▼                            │
│   ┌──────────────────────────────────────────────────────────────────────┐    │
│   │  Container Apps Environment  (VNet: 10.0.1.0/24)                     │    │
│   │                                                                      │    │
│   │  ╔══════════════ EXTERNAL (public ingress) ═══════════════════════╗  │    │
│   │  ║                                                               ║  │    │
│   │  ║  ┌────────────────────────┐    ┌────────────────────────┐     ║  │    │
│   │  ║  │  📦 API               │    │  📦 Web                │     ║  │    │
│   │  ║  │  0.5 vCPU / 1 Gi      │    │  0.25 vCPU / 0.5 Gi   │     ║  │    │
│   │  ║  │  Scale: 1 → 4         │    │  Scale: 1 → 2          │     ║  │    │
│   │  ║  │  Port 3000            │    │  Port 80               │     ║  │    │
│   │  ║  │  Env: Key Vault refs  │    │  (static files)        │     ║  │    │
│   │  ║  └──┬─────────┬──────────┘    └────────────────────────┘     ║  │    │
│   │  ║     │         │                                               ║  │    │
│   │  ╚═════╪═════════╪═══════════════════════════════════════════════╝  │    │
│   │        │         │                                                   │    │
│   │  ╔═════╪═════════╪══ INTERNAL (no public access) ════════════════╗  │    │
│   │  ║     │         │                                               ║  │    │
│   │  ║     │         │  ┌──────────────────┐  ┌──────────────────┐   ║  │    │
│   │  ║     │         └─►│  📦 Neo4j        │  │  📦 Sandbox      │◄──╝  │    │
│   │  ║     │            │  1 vCPU / 2 Gi   │  │  1 vCPU / 1 Gi   │      │    │
│   │  ║     │            │  Scale: 1 (fixed) │  │  Scale: 1 (fixed)│      │    │
│   │  ║     │            │  Volume: Azure    │  │  (stateless)     │      │    │
│   │  ║     │            │  Files for /data  │  │                  │      │    │
│   │  ║     │            └──────────────────┘  └──────────────────┘      │    │
│   │  ╚═════╪════════════════════════════════════════════════════════════╝    │
│   └────────┼────────────────────────────────────────────────────────────┘    │
│            │                                                                 │
│     ┌──────▼─────────────────┐  ┌──────────────────┐  ┌────────────────┐    │
│     │  Azure DB for         │  │  Azure Key Vault  │  │  Azure OpenAI  │    │
│     │  PostgreSQL Flexible  │  │  (all secrets)    │  │  (gpt-4o +     │    │
│     │  GP D2s_v3, VNet      │  │                   │  │   embeddings)  │    │
│     │  Private Endpoint     │  │  Managed Identity │  │                │    │
│     └────────────────────────┘  └──────────────────┘  └────────────────┘    │
│                                                                              │
│     ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────────┐    │
│     │  Azure Container │  │  Azure Blob      │  │  Azure Monitor +    │    │
│     │  Registry (ACR)  │  │  Storage         │  │  Application        │    │
│     │  3 images        │  │  (file uploads)  │  │  Insights           │    │
│     └──────────────────┘  └──────────────────┘  └──────────────────────┘    │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Why This Option Stands Out

| Feature | How It Helps |
|---------|-------------|
| **No VMs** | Microsoft patches the OS — we focus on the app |
| **Auto-scaling** | API scales from 1 to 4 replicas based on HTTP traffic |
| **Managed TLS** | Front Door handles certificates — no Certbot cron jobs |
| **Key Vault integration** | Secrets injected as env vars, never on disk |
| **Revision-based deploys** | Push a new image → new revision → zero-downtime cutover |
| **Built-in observability** | Log Analytics, metrics, and tracing out of the box |
| **Managed Identity** | Containers access Azure services without storing API keys |

---

## Option C — Azure Kubernetes Service (AKS)

> 🔴 **Enterprise** — Full Kubernetes with maximum control  
> ⏱️ Setup: 2–5 days  |  💰 Cost: ~$400–700/mo  |  👥 Best for: Multi-tenant, regulated

### Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                              AZURE  (East US)                                │
│                                                                              │
│   Internet ──► App Gateway v2  (WAF + TLS + OWASP 3.2)                      │
│                       │                                                      │
│                       ▼                                                      │
│   ┌──────────────────────────────────────────────────────────────────────┐   │
│   │  AKS Cluster  (2-3 nodes × Standard_D2s_v5)                        │   │
│   │                                                                     │   │
│   │  Namespace: ontology-master                                         │   │
│   │  ┌─────────────────────────────────────────────────────────────┐    │   │
│   │  │                                                             │    │   │
│   │  │  Ingress Controller  (Nginx or AGIC)                        │    │   │
│   │  │  • /api/* → api-svc:3000     • /* → web-svc:80             │    │   │
│   │  │  • proxy-read-timeout: 300   • proxy-buffering: off         │    │   │
│   │  │                                                             │    │   │
│   │  │  ┌───────────────────┐  ┌───────────────────┐              │    │   │
│   │  │  │ Deployment: api   │  │ Deployment: web   │              │    │   │
│   │  │  │ Replicas: 2       │  │ Replicas: 2       │              │    │   │
│   │  │  │ HPA: 2 → 8       │  │ HPA: 2 → 4       │              │    │   │
│   │  │  │ CPU: 250m–500m    │  │ CPU: 100m–250m    │              │    │   │
│   │  │  │ Mem: 256Mi–512Mi  │  │ Mem: 64Mi–128Mi   │              │    │   │
│   │  │  │ Health probes ✓   │  │ Health probes ✓   │              │    │   │
│   │  │  └───────┬───────────┘  └───────────────────┘              │    │   │
│   │  │          │  ClusterIP services                              │    │   │
│   │  │  ┌───────▼───────────┐  ┌───────────────────┐              │    │   │
│   │  │  │ StatefulSet:      │  │ Deployment:        │              │    │   │
│   │  │  │ neo4j             │  │ sandbox            │              │    │   │
│   │  │  │ PVC: 64GB         │  │ Replicas: 1-2      │              │    │   │
│   │  │  │ Azure Premium Disk│  │ (stateless)        │              │    │   │
│   │  │  └───────────────────┘  └───────────────────┘              │    │   │
│   │  │                                                             │    │   │
│   │  │  Secrets: Key Vault CSI Driver                              │    │   │
│   │  │  Identity: Workload Identity (managed, no API keys)         │    │   │
│   │  └─────────────────────────────────────────────────────────────┘    │   │
│   │                                                                     │   │
│   │  Add-ons: Monitor for Containers │ Cluster Autoscaler (2→5 nodes)  │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
│                                                                              │
│   ┌─────────────────┐  ┌──────────────────┐  ┌─────────────────────────┐    │
│   │ Azure PostgreSQL │  │  Azure OpenAI    │  │  Azure Blob + ACR +    │    │
│   │ D4s, HA, Private │  │  Private EP      │  │  Key Vault             │    │
│   │ Endpoint         │  │                  │  │                         │    │
│   └─────────────────┘  └──────────────────┘  └─────────────────────────┘    │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### When to Choose AKS

AKS is the right choice **only** when:
- ✅ You need **multi-region** deployment
- ✅ Compliance requires **network policies** and **pod security standards**
- ✅ You're running **multiple applications** in the same cluster
- ✅ The team already has **Kubernetes expertise**
- ❌ Probably overkill for a single-tenant deployment with a small team

---

# Slide 5 — CI/CD with GitHub Actions

## Current State → Target State

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│   TODAY (Manual)                         TARGET (Automated)                 │
│                                                                             │
│   Developer                              Developer                          │
│      │                                      │                               │
│      ├── SSH into VPS                       ├── git push to main            │
│      ├── git pull                           │                               │
│      ├── docker compose build               ▼                               │
│      ├── docker compose up -d          GitHub Actions                       │
│      └── hope it works 🤞                   │                               │
│                                             ├── ✅ Run tests                │
│                                             ├── 🔨 Build Docker images     │
│                                             ├── 📦 Push to ACR             │
│                                             ├── 🚀 Deploy to Azure         │
│                                             └── 🏥 Verify health check     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Pipeline Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        GITHUB ACTIONS CI/CD PIPELINE                        │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  TRIGGER: Push to main  │  Pull Request  │  Manual dispatch        │    │
│  └────────────────────────────────┬────────────────────────────────────┘    │
│                                   │                                         │
│                                   ▼                                         │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  STAGE 1: TEST                                                      │    │
│  │                                                                     │    │
│  │  ┌─────────────────────┐  ┌─────────────────────┐                  │    │
│  │  │  Job: test-api      │  │  Job: test-web      │  (in parallel)   │    │
│  │  │                     │  │                     │                  │    │
│  │  │  npm ci             │  │  npm ci             │                  │    │
│  │  │  npx prisma generate│  │  npm run lint       │                  │    │
│  │  │  npm run lint       │  │  npm run test       │                  │    │
│  │  │  npm run test       │  │  (vitest)           │                  │    │
│  │  │  (jest)             │  │                     │                  │    │
│  │  └─────────────────────┘  └─────────────────────┘                  │    │
│  └────────────────────────────────┬────────────────────────────────────┘    │
│                                   │ ✅ All tests pass                       │
│                                   ▼                                         │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  STAGE 2: BUILD & PUSH                                              │    │
│  │                                                                     │    │
│  │  ┌─────────────────────┐  ┌─────────────────────┐  ┌───────────┐  │    │
│  │  │  Build: api         │  │  Build: web         │  │  Build:   │  │    │
│  │  │                     │  │                     │  │  sandbox  │  │    │
│  │  │  docker build       │  │  docker build       │  │           │  │    │
│  │  │  --target production│  │  --target production│  │  docker   │  │    │
│  │  │  -t acr/api:sha     │  │  -t acr/web:sha     │  │  build   │  │    │
│  │  │  -t acr/api:latest  │  │  -t acr/web:latest  │  │           │  │    │
│  │  └─────────┬───────────┘  └─────────┬───────────┘  └─────┬─────┘  │    │
│  │            └────────────┬───────────┘─────────────────────┘        │    │
│  │                         ▼                                          │    │
│  │              ┌──────────────────────────┐                          │    │
│  │              │  Push all 3 images to    │                          │    │
│  │              │  Azure Container Registry│                          │    │
│  │              │  (ontologymaster.        │                          │    │
│  │              │   azurecr.io)            │                          │    │
│  │              └─────────┬────────────────┘                          │    │
│  └────────────────────────┼───────────────────────────────────────────┘    │
│                           │                                                 │
│                           ▼                                                 │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  STAGE 3: DEPLOY  (varies by option)                                │    │
│  │                                                                     │    │
│  │  Option A (VM):                                                     │    │
│  │  ┌──────────────────────────────────────────────┐                  │    │
│  │  │  SSH → docker compose pull → up -d → health  │                  │    │
│  │  └──────────────────────────────────────────────┘                  │    │
│  │                                                                     │    │
│  │  Option B (Container Apps):                                         │    │
│  │  ┌──────────────────────────────────────────────┐                  │    │
│  │  │  az containerapp update --image acr/api:$SHA │                  │    │
│  │  │  → New revision (zero-downtime)              │                  │    │
│  │  └──────────────────────────────────────────────┘                  │    │
│  │                                                                     │    │
│  │  Option C (AKS):                                                    │    │
│  │  ┌──────────────────────────────────────────────┐                  │    │
│  │  │  kubectl set image deployment/api :$SHA      │                  │    │
│  │  │  → Rolling update (maxUnavailable: 0)        │                  │    │
│  │  └──────────────────────────────────────────────┘                  │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │  STAGE 4: VERIFY                                                    │    │
│  │                                                                     │    │
│  │  • Hit /api/health/ready — expect 200                              │    │
│  │  • Hit / — expect 200 (frontend loads)                             │    │
│  │  • (Optional) Run smoke tests                                      │    │
│  │  • Notify Slack / Teams on success or failure                      │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Example Workflow File

> This is what the actual `.github/workflows/deploy.yml` would look like.

```yaml
name: Build & Deploy

on:
  push:
    branches: [main]
  workflow_dispatch:              # Manual trigger button in GitHub UI

env:
  REGISTRY: ontologymaster.azurecr.io

jobs:
  # ── Stage 1: Test (parallel) ───────────────────────────
  test-api:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd apps/api && npm ci
      - run: cd apps/api && npx prisma generate
      - run: cd apps/api && npm run lint
      - run: cd apps/api && npm test

  test-web:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: cd apps/web && npm ci
      - run: cd apps/web && npm run lint
      - run: cd apps/web && npm test

  # ── Stage 2: Build & Push ──────────────────────────────
  build:
    needs: [test-api, test-web]       # Only if tests pass
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: azure/login@v2
        with:
          creds: ${{ secrets.AZURE_CREDENTIALS }}

      - uses: azure/docker-login@v2
        with:
          login-server: ${{ env.REGISTRY }}
          username: ${{ secrets.ACR_USERNAME }}
          password: ${{ secrets.ACR_PASSWORD }}

      - name: Build & push all images
        run: |
          # API
          docker build apps/api --target production \
            -t $REGISTRY/api:${{ github.sha }} \
            -t $REGISTRY/api:latest
          docker push $REGISTRY/api --all-tags

          # Web
          docker build apps/web --target production \
            -t $REGISTRY/web:${{ github.sha }} \
            -t $REGISTRY/web:latest
          docker push $REGISTRY/web --all-tags

          # Sandbox
          docker build infra/sandbox \
            -t $REGISTRY/sandbox:${{ github.sha }} \
            -t $REGISTRY/sandbox:latest
          docker push $REGISTRY/sandbox --all-tags

  # ── Stage 3: Deploy (Container Apps) ───────────────────
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production           # Requires approval gate
    steps:
      - uses: azure/login@v2
        with:
          creds: ${{ secrets.AZURE_CREDENTIALS }}

      - name: Deploy containers
        run: |
          az containerapp update \
            --name ontology-api \
            --resource-group ontology-master-rg \
            --image $REGISTRY/api:${{ github.sha }}

          az containerapp update \
            --name ontology-web \
            --resource-group ontology-master-rg \
            --image $REGISTRY/web:${{ github.sha }}

      - name: Verify deployment
        run: |
          sleep 30
          curl -sf https://app.example.com/api/health/ready
          curl -sf https://app.example.com/
          echo "✅ Deployment verified"
```

### Branch Strategy & Protection

```
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│   feature/xyz ──► Pull Request ──► main ──► Production           │
│                        │                      │                  │
│                   ┌────┴────┐           ┌─────┴─────┐            │
│                   │  CI     │           │  CD       │            │
│                   │         │           │           │            │
│                   │ • Lint  │           │ • Build   │            │
│                   │ • Test  │           │ • Push    │            │
│                   │ • Check │           │ • Deploy  │            │
│                   │         │           │ • Verify  │            │
│                   └─────────┘           └───────────┘            │
│                                                                  │
│   PR checks gate merge.  Main branch auto-deploys.              │
│   Production environment requires manual approval.               │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

---

# Slide 6 — Infrastructure as Code

## Why IaC? — The Case for Reproducibility

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                                                                             │
│   WITHOUT IaC                              WITH IaC                        │
│                                                                             │
│   😰 Click through Azure Portal           🤖 Run one command               │
│   📸 Screenshot the settings              📝 Version-controlled            │
│   🤷 Hope someone remembers               🔄 Reproducible exactly          │
│   💥 "Works on my subscription"           👀 Review in pull request        │
│   🔥 Disaster recovery: start over        ⚡ Disaster recovery: re-run     │
│   😶 Drift happens silently               🔍 Drift detected & fixed        │
│   📋 No audit trail                       📜 Full git history              │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Two Options: Terraform vs. Bicep

| Aspect | Terraform | Bicep |
|--------|-----------|-------|
| **Provider** | HashiCorp (open source) | Microsoft (native to Azure) |
| **Multi-cloud** | ✅ AWS, Azure, GCP | ❌ Azure only |
| **State management** | Remote backend (Azure Blob) | Azure Resource Manager (stateless) |
| **Learning curve** | Medium (HCL syntax) | Low (if you know Azure) |
| **Community** | Massive, multi-cloud | Growing, Azure-focused |
| **Our recommendation** | ✅ **If multi-cloud is a possibility** | ✅ If Azure-only forever |

## What Gets Codified

Every Azure resource from our architecture diagrams becomes a module:

```
infra/terraform/
│
├── main.tf                              # Root — wires modules together
├── variables.tf                         # Input variables
├── outputs.tf                           # Connection strings, URLs
├── terraform.tfvars.example             # Template for values
│
├── modules/
│   ├── networking/                      # VNet, subnets, NSG, private endpoints
│   ├── database/                        # PostgreSQL Flexible Server
│   ├── container-apps/                  # Environment + 4 container apps
│   │   ├── api.tf                       #   API container app
│   │   ├── web.tf                       #   Web container app
│   │   ├── neo4j.tf                     #   Neo4j container app
│   │   └── sandbox.tf                   #   Sandbox container app
│   ├── storage/                         # Blob Storage account + container
│   ├── keyvault/                        # Key Vault + secret definitions
│   ├── registry/                        # Azure Container Registry
│   ├── frontdoor/                       # Front Door + WAF + custom domain
│   ├── openai/                          # Azure OpenAI + model deployments
│   └── monitoring/                      # Log Analytics + App Insights
│
└── environments/
    ├── dev.tfvars                        # Dev environment values
    ├── staging.tfvars                    # Staging values
    └── prod.tfvars                       # Production values
```

## Terraform Example — Container App for the API

```hcl
# modules/container-apps/api.tf

resource "azurerm_container_app" "api" {
  name                         = "ontology-api"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = var.resource_group_name
  revision_mode                = "Single"

  template {
    min_replicas = 1
    max_replicas = 4

    container {
      name   = "api"
      image  = "${var.acr_login_server}/api:latest"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name        = "POSTGRES_PASSWORD"
        secret_name = "db-password"          # From Key Vault
      }
      env {
        name  = "NEO4J_HOST"
        value = azurerm_container_app.neo4j.name
      }
      env {
        name  = "SANDBOX_URL"
        value = "http://${azurerm_container_app.sandbox.name}:8000"
      }
      env {
        name  = "STORAGE_PROVIDER"
        value = "azure"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 3000
    transport        = "http"

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  secret {
    name                = "db-password"
    key_vault_secret_id = var.db_password_secret_id
    identity            = "system"
  }

  identity {
    type = "SystemAssigned"
  }
}
```

## The Full Automation Picture — IaC + CI/CD Together

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         COMPLETE AUTOMATION PIPELINE                         │
│                                                                              │
│                                                                              │
│   INFRASTRUCTURE PIPELINE (runs when infra/ files change)                   │
│   ──────────────────────────────────────────────────────                     │
│                                                                              │
│   ┌────────────┐    ┌─────────────┐    ┌──────────────────────────────────┐  │
│   │ Developer  │    │  GitHub     │    │  Terraform                      │  │
│   │ edits      │───►│  Actions    │───►│                                 │  │
│   │ .tf files  │    │             │    │  Creates / updates:             │  │
│   │            │    │  PR: plan   │    │  • VNet + subnets              │  │
│   │            │    │  main: apply│    │  • PostgreSQL                  │  │
│   │            │    │             │    │  • Key Vault + secrets          │  │
│   └────────────┘    └─────────────┘    │  • Container Apps Environment  │  │
│                                        │  • ACR, Front Door, Blob       │  │
│                                        │  • Azure OpenAI, Monitoring    │  │
│                                        └──────────────────────────────────┘  │
│                                                                              │
│                                                                              │
│   APPLICATION PIPELINE (runs on every code push)                            │
│   ──────────────────────────────────────────────                            │
│                                                                              │
│   ┌────────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│   │ git push   │─►│  Test    │─►│  Build   │─►│  Push    │─►│  Deploy  │  │
│   │ to main    │  │  (lint,  │  │  Docker  │  │  to ACR  │  │  update  │  │
│   │            │  │  jest,   │  │  images  │  │          │  │  revision │  │
│   │            │  │  vitest) │  │          │  │          │  │  (zero   │  │
│   │            │  │          │  │          │  │          │  │  downtime)│  │
│   └────────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘  │
│                                                                              │
│                                                                              │
│   KEY INSIGHT:                                                               │
│   ─────────────                                                              │
│   • Infra changes are RARE and require manual approval + plan review        │
│   • App deploys are FREQUENT and automated on merge to main                 │
│   • Two separate workflows, two separate concerns                           │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### GitHub Actions for Terraform

```yaml
# .github/workflows/infra.yml
name: Infrastructure

on:
  push:
    branches: [main]
    paths: ['infra/terraform/**']       # Only when infra files change
  pull_request:
    paths: ['infra/terraform/**']

jobs:
  plan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: hashicorp/setup-terraform@v3
      - uses: azure/login@v2
        with:
          creds: ${{ secrets.AZURE_CREDENTIALS }}

      - name: Terraform Init
        working-directory: infra/terraform
        run: terraform init -backend-config="environments/prod.backend.hcl"

      - name: Terraform Plan
        working-directory: infra/terraform
        run: terraform plan -var-file="environments/prod.tfvars" -out=plan.tfplan

      # Post the plan as a comment on the PR for review
      - name: Comment plan on PR
        if: github.event_name == 'pull_request'
        uses: borchero/terraform-plan-comment@v2
        with:
          planfile: infra/terraform/plan.tfplan

  apply:
    needs: plan
    if: github.ref == 'refs/heads/main'   # Only on merge to main
    runs-on: ubuntu-latest
    environment: production                # ⚠️ Requires manual approval
    steps:
      - uses: actions/checkout@v4
      - uses: hashicorp/setup-terraform@v3
      - uses: azure/login@v2
        with:
          creds: ${{ secrets.AZURE_CREDENTIALS }}

      - name: Terraform Apply
        working-directory: infra/terraform
        run: |
          terraform init -backend-config="environments/prod.backend.hcl"
          terraform apply -var-file="environments/prod.tfvars" -auto-approve
```

---

# Slide 7 — Cost Comparison & Recommendation

## Monthly Cost Breakdown (USD, East US, Pay-As-You-Go)

```
 $800 ┤
      │                                              ┌──────────┐
 $700 ┤                                              │  Option C │
      │                                              │   AKS     │
 $600 ┤                                              │  ~$615    │
      │                                              │           │
 $500 ┤                                              │           │
      │                                              │           │
 $400 ┤                         ┌──────────┐         │           │
      │                         │ Option B  │         │           │
 $300 ┤                         │ Container │         │           │
      │                         │ Apps ⭐    │         │           │
      │                         │ ~$330     │         │           │
 $200 ┤                         │           │         │           │
      │  ┌──────────┐          │           │         │           │
      │  │ Option A  │          │           │         │           │
 $100 ┤  │ VM+Docker │          │           │         │           │
      │  │ ~$120     │          │           │         │           │
      │  │           │          │           │         │           │
   $0 ┤  └──────────┘          └──────────┘         └──────────┘
      └─────────────────────────────────────────────────────────
```

| Line Item | Option A | Option B | Option C |
|-----------|----------|----------|----------|
| **Compute** | VM ~$60 | Container Apps ~$155 | AKS nodes ~$140 |
| **Database** | PG B1ms ~$25 | PG D2s_v3 ~$130 | PG D4s_v3 ~$260 |
| **Gateway / TLS** | Free (Certbot) | Front Door ~$35 | App Gateway ~$180 |
| **Storage** | Blob ~$1 | Blob ~$2 | Blob + Disk ~$14 |
| **Registry** | N/A | ACR Basic ~$5 | ACR Standard ~$20 |
| **Key Vault** | N/A | ~$1 | ~$1 |
| **Total** | **~$120** | **~$330** | **~$615** |

> 💡 Reserved instances and savings plans cut costs by **30-60%**.

## Recommendation Decision Tree

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                                                                              │
│   🏁  START HERE                                                             │
│   │                                                                          │
│   ▼                                                                          │
│   ┌─────────────────────────────────────┐                                    │
│   │  Is this a POC, demo, or pilot?    │                                    │
│   │  Budget under $200/mo?             │                                    │
│   └───────┬─────────────────┬───────────┘                                    │
│           │ YES             │ NO                                             │
│           ▼                 ▼                                                │
│   ┌───────────────┐  ┌─────────────────────────────────────┐                │
│   │  Option A ✅  │  │  Do you need multi-region,          │                │
│   │  Azure VM     │  │  strict compliance, or              │                │
│   │  + Docker     │  │  run many apps in one cluster?      │                │
│   │  Compose      │  └───────┬─────────────────┬───────────┘                │
│   │               │          │ YES             │ NO                         │
│   │  Takes hours. │          ▼                 ▼                            │
│   │  Reuse all    │  ┌───────────────┐  ┌───────────────┐                  │
│   │  existing     │  │  Option C     │  │  Option B ⭐  │                  │
│   │  scripts.     │  │  AKS          │  │  Container    │                  │
│   └───────────────┘  │               │  │  Apps          │                  │
│                      │  Enterprise.  │  │               │                  │
│                      │  Needs K8s    │  │  Best balance │                  │
│                      │  expertise.   │  │  of cost,     │                  │
│                      │               │  │  features,    │                  │
│                      │               │  │  and ease.    │                  │
│                      └───────────────┘  └───────────────┘                  │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

# Slide 8 — Roadmap & Next Steps

## Phased Migration Plan

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                                                                              │
│  PHASE 1 (Week 1-2)         PHASE 2 (Week 3-4)        PHASE 3 (Month 2+)   │
│  🏃 Get Running             🤖 Add Automation          🚀 Production Ready  │
│                                                                              │
│  ┌────────────────┐         ┌────────────────┐         ┌────────────────┐   │
│  │ • Azure VM     │         │ • GitHub Actions│         │ • Container    │   │
│  │   + Docker     │         │   CI/CD pipeline│         │   Apps (Opt B) │   │
│  │                │         │                 │         │                │   │
│  │ • Azure PG     │    ──►  │ • ACR for image │    ──►  │ • Front Door   │   │
│  │ • Azure Blob   │         │   registry      │         │   + WAF        │   │
│  │ • Azure OpenAI │         │                 │         │                │   │
│  │                │         │ • Terraform     │         │ • Key Vault    │   │
│  │ • Same compose │         │   modules       │         │   secrets      │   │
│  │   + scripts    │         │                 │         │                │   │
│  │                │         │ • PR checks     │         │ • Auto-scaling │   │
│  │ 🎯 Validate   │         │   gate merges   │         │                │   │
│  │   app works    │         │                 │         │ • Monitoring + │   │
│  │   on Azure     │         │ 🎯 No more     │         │   alerting     │   │
│  │                │         │   manual deploy │         │                │   │
│  │                │         │                 │         │ 🎯 Production  │   │
│  │                │         │                 │         │   grade        │   │
│  └────────────────┘         └────────────────┘         └────────────────┘   │
│                                                                              │
│  Key: Docker images stay the SAME across all phases.                        │
│  We're only changing the platform underneath.                                │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Phase 1 — Get Running on Azure

- [ ] Provision Azure VM (Standard_B2ms, Ubuntu 22.04)
- [ ] Install Docker + Docker Compose on the VM
- [ ] Create Azure DB for PostgreSQL Flexible Server
- [ ] Create Azure Blob Storage account + container
- [ ] Create Azure OpenAI resource + deploy gpt-4o model
- [ ] Clone repo, copy `infra/deploy/` files, update `.env`
- [ ] Run install script → builds, migrates, seeds, starts
- [ ] Configure Nginx + Certbot for TLS
- [ ] Register Entra ID app for Microsoft OAuth
- [ ] ✅ Verify the app works end-to-end

## Phase 2 — Add Automation

- [ ] Create Azure Container Registry (ACR)
- [ ] Write GitHub Actions workflow: test → build → push → deploy
- [ ] Add approval gate for production deployments
- [ ] Write Terraform modules for all Azure resources
- [ ] Run `terraform plan` in PRs, `terraform apply` on merge
- [ ] Move secrets from `.env` to Azure Key Vault
- [ ] ✅ No more SSH-based manual deploys

## Phase 3 — Production Ready

- [ ] Migrate from VM to Container Apps (Option B)
- [ ] Configure Azure Front Door with custom domain + managed TLS
- [ ] Set up auto-scaling rules for API container
- [ ] Configure ingress idle timeout to 300s for SSE streaming
- [ ] Enable Azure Monitor + Application Insights
- [ ] Set up alerts (error rate, latency, container restarts)
- [ ] Test SSE streaming end-to-end through Front Door
- [ ] Run load test to validate scaling behavior
- [ ] ✅ Production grade deployment

---

# Thank You — Questions?

| Resource | Description |
|----------|-------------|
| [AZURE-INFRASTRUCTURE-REQUIREMENTS.md](AZURE-INFRASTRUCTURE-REQUIREMENTS.md) | Detailed SKUs, env vars, security groups, cost tables |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Full application architecture documentation |
| [../infra/deploy/DEPLOY.md](../infra/deploy/DEPLOY.md) | Current VPS deployment runbook |
| [AWS-INFRASTRUCTURE-REQUIREMENTS.md](AWS-INFRASTRUCTURE-REQUIREMENTS.md) | AWS deployment comparison |
