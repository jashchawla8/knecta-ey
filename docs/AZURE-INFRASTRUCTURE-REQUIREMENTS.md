# Knecta — Azure Infrastructure Requirements

> **Version:** 1.0  
> **Date:** April 2026  
> **Status:** Deployment planning for Azure environments

---

## Table of Contents

1. [Current Docker Architecture](#1-current-docker-architecture)
2. [Azure Service Mapping](#2-azure-service-mapping)
3. [Deployment Options](#3-deployment-options)
   - [Option A: Single VM with Docker Compose](#option-a-single-vm-with-docker-compose-simplest)
   - [Option B: Azure Container Apps](#option-b-azure-container-apps-recommended)
   - [Option C: Azure Kubernetes Service (AKS)](#option-c-azure-kubernetes-service-aks-enterprise)
4. [Comparison Matrix](#4-comparison-matrix)
5. [Shared Azure Services](#5-shared-azure-services-all-options)
6. [Networking & Security](#6-networking--security)
7. [Identity & Authentication](#7-identity--authentication)
8. [Secrets Management](#8-secrets-management)
9. [Environment Variables Reference](#9-environment-variables-reference)
10. [Resource Sizing & Cost Estimates](#10-resource-sizing--cost-estimates)
11. [Recommendation](#11-recommendation)

---

## 1. Current Docker Architecture

Knecta runs as **5 containers** orchestrated by Docker Compose, with an optional external PostgreSQL:

| Container | Base Image | Port | Purpose | Resource Limits |
|-----------|-----------|------|---------|-----------------|
| **nginx** | `nginx:alpine` | 80 (exposed as 8319 dev / 443 prod) | Reverse proxy, SSE routing, security headers | 128 MB |
| **api** | `node:20-slim` | 3000 | NestJS backend, LLM orchestration, data agent | 512 MB |
| **web** | `nginx:alpine` | 80 | React SPA static files | 128 MB |
| **neo4j** | `neo4j:5-community` | 7687 | Graph database (ontology, relationships) | 1 GB |
| **sandbox** | `python:3.11-slim` | 8000 | Isolated Python code execution (pandas, matplotlib) | 512 MB, 1 vCPU |

**Current VPS production layout** (single domain, same-origin):

```
Internet
   │
   ▼
VPS Nginx (host network, TLS termination)
   │
   ├──► 127.0.0.1:3100 → knecta-api (:3000)
   │       ├──► knecta-neo4j (:7687)     ← internal network
   │       ├──► knecta-sandbox (:8000)   ← internal network
   │       └──► Cloud PostgreSQL         ← external
   │
   └──► 127.0.0.1:3101 → knecta-web (:80)
```

**Key networking requirements:**
- SSE (Server-Sent Events) streaming with **5-minute timeouts** on agent routes
- Same-origin hosting (frontend and API share base URL, routed by path)
- MCP protocol endpoint (`/api/data-agent/mcp`) with long-lived connections
- Upload support up to 110 MB (`client_max_body_size`)

---

## 2. Azure Service Mapping

| Docker / Current | Azure Equivalent | Notes |
|-----------------|-----------------|-------|
| Docker Compose on VM | Azure VM / Container Apps / AKS | See 3 options below |
| PostgreSQL (cloud) | **Azure Database for PostgreSQL - Flexible Server** | Managed, HA, auto-backup |
| Neo4j 5 Community | **Neo4j on Azure VM** or **Neo4j AuraDB** | No native Azure graph DB with Cypher; run as container or use Aura |
| S3 (AWS) | **Azure Blob Storage** | Already supported in codebase (`@azure/storage-blob`) |
| Nginx reverse proxy | **Azure Application Gateway** / **Azure Front Door** / **Nginx container** | Depends on option |
| Let's Encrypt TLS | **Azure App Gateway TLS** / **Azure Front Door managed certs** | Auto-renewal |
| LLM Provider | **Azure OpenAI Service** | GPT-4o, embeddings — already supported |
| Secrets (.env file) | **Azure Key Vault** | Managed secrets with access policies |
| OpenTelemetry | **Azure Monitor + Application Insights** | OTLP compatible |

---

## 3. Deployment Options

---

### Option A: Single VM with Docker Compose (Simplest)

> **Best for:** POC, demos, small teams, cost-sensitive deployments  
> **Complexity:** Low  
> **This is what you're currently doing on the VPS — replicated on Azure.**

#### Architecture

```
Internet
   │
   ▼
Azure VM (Ubuntu 22.04 LTS)
   │
   ├── Docker Compose (same compose.yml as VPS)
   │   ├── knecta-api      (:3000)  → 127.0.0.1:3100
   │   ├── knecta-web       (:80)   → 127.0.0.1:3101
   │   ├── knecta-neo4j    (:7687)  → internal only
   │   ├── knecta-sandbox  (:8000)  → internal only
   │   └── (optional) nginx container
   │
   ├── Host Nginx (TLS termination)
   │   └── Let's Encrypt / Azure managed cert
   │
   └──► Azure Database for PostgreSQL (external)
```

#### Azure Resources

| Resource | Azure Service | Specification | Purpose |
|----------|--------------|---------------|---------|
| Compute | **Azure VM** (Standard_B2ms or Standard_D2s_v5) | 2 vCPU, 8 GB RAM, 64 GB SSD | Run all containers |
| Database | **Azure DB for PostgreSQL - Flexible** | Burstable B1ms (1 vCPU, 2 GB) | App database |
| Storage | **Azure Blob Storage** (Standard LRS) | Hot tier, 50 GB | File uploads |
| DNS | **Azure DNS** | 1 zone | Domain resolution |
| IP | **Static Public IP** | Standard SKU | VM public address |
| NSG | **Network Security Group** | Inbound 80, 443, 22 | Firewall rules |

#### Setup Steps

1. **Create Azure VM** — Ubuntu 22.04, Standard_B2ms
2. **Install Docker + Compose** — same as current VPS setup
3. **Create Azure DB for PostgreSQL** — allow VM's IP in firewall
4. **Create Azure Blob Storage** — generate SAS token or use managed identity
5. **Clone repo & deploy** — use existing `infra/deploy/` scripts (virtually unchanged)
6. **Configure TLS** — Certbot with Let's Encrypt (identical to VPS) or use Azure-managed cert with Application Gateway
7. **NSG rules** — open 443 (HTTPS), 80 (HTTP redirect), 22 (SSH from your IP only)

#### What Changes from Current VPS Deploy

| Aspect | VPS (Current) | Azure VM |
|--------|--------------|----------|
| PostgreSQL | Cloud-hosted (external) | Azure DB for PostgreSQL Flexible |
| S3 storage | AWS S3 | Azure Blob Storage (swap env vars) |
| TLS | Let's Encrypt / Certbot | Same, or Azure Application Gateway |
| Compose file | `infra/deploy/compose.yml` | **Same file, unchanged** |
| DNS | Manual A record | Azure DNS zone |
| Secrets | `.env` file on disk | `.env` file (or Key Vault + script) |

#### Pros & Cons

| ✅ Pros | ❌ Cons |
|---------|---------|
| Minimal changes from current setup | Single point of failure (one VM) |
| Lowest cost (~$100-150/mo) | Manual scaling (resize VM) |
| Full control, familiar workflow | Manual OS patching & Docker updates |
| Existing deploy scripts work as-is | No auto-healing if container crashes (only `restart: unless-stopped`) |
| Fastest to set up (hours) | No built-in HA or load balancing |

---

### Option B: Azure Container Apps (Recommended)

> **Best for:** Production workloads, auto-scaling, managed infrastructure  
> **Complexity:** Medium  
> **Serverless containers — no VMs to manage, built-in scaling and TLS.**

#### Architecture

```
Internet
   │
   ▼
Azure Front Door (CDN + WAF + TLS)
   │
   ├── /api/*  ──► Container App: knecta-api
   │                  ├── Revision scaling (0-4 replicas)
   │                  ├──► Azure DB for PostgreSQL
   │                  ├──► Container App: knecta-neo4j (internal)
   │                  ├──► Container App: knecta-sandbox (internal)
   │                  └──► Azure OpenAI / LLM endpoint
   │
   └── /*      ──► Container App: knecta-web (static frontend)
                     └── Revision scaling (0-2 replicas)
```

#### Azure Resources

| Resource | Azure Service | Specification | Purpose |
|----------|--------------|---------------|---------|
| Container runtime | **Azure Container Apps Environment** | Consumption plan | Hosts all container apps |
| API | **Container App: knecta-api** | 0.5 vCPU, 1 Gi (scales 1→4) | NestJS backend |
| Web | **Container App: knecta-web** | 0.25 vCPU, 0.5 Gi (scales 0→2) | React frontend |
| Neo4j | **Container App: knecta-neo4j** | 1 vCPU, 2 Gi (scale 1, no ingress) | Graph database |
| Sandbox | **Container App: knecta-sandbox** | 1 vCPU, 1 Gi (scale 1, no ingress) | Python code exec |
| Database | **Azure DB for PostgreSQL - Flexible** | General Purpose D2s_v3 (2 vCPU, 8 GB) | App database |
| Storage | **Azure Blob Storage** (Standard LRS) | Hot tier, 100 GB | File uploads |
| Registry | **Azure Container Registry** (Basic) | — | Store Docker images |
| Secrets | **Azure Key Vault** | Standard | Secrets management |
| DNS/CDN | **Azure Front Door** (Standard) | — | TLS, WAF, routing |
| Monitoring | **Azure Monitor + App Insights** | — | Logs, traces, metrics |

#### Container Apps Configuration

**knecta-api:**
```yaml
properties:
  configuration:
    ingress:
      external: true          # or internal if behind Front Door
      targetPort: 3000
      transport: http
      stickySessions:
        affinity: none
    secrets:
      - name: db-connection
        keyVaultUrl: https://knecta-kv.vault.azure.net/secrets/DATABASE-URL
    registries:
      - server: knecta.azurecr.io
  template:
    containers:
      - name: api
        image: knecta.azurecr.io/knecta-api:latest
        resources:
          cpu: 0.5
          memory: 1Gi
        env:
          - name: NODE_ENV
            value: production
          - name: POSTGRES_HOST
            secretRef: db-host
          # ... (all env vars from .env)
    scale:
      minReplicas: 1
      maxReplicas: 4
      rules:
        - name: http-scaling
          http:
            metadata:
              concurrentRequests: "50"
```

**knecta-neo4j** (internal only, no external ingress):
```yaml
properties:
  configuration:
    ingress:
      external: false
      targetPort: 7687
      transport: tcp
  template:
    containers:
      - name: neo4j
        image: neo4j:5-community
        resources:
          cpu: 1.0
          memory: 2Gi
        volumeMounts:
          - volumeName: neo4j-data
            mountPath: /data
    volumes:
      - name: neo4j-data
        storageType: AzureFile
        storageName: neo4jshare
    scale:
      minReplicas: 1
      maxReplicas: 1
```

#### SSE / Long-Connection Handling

Azure Container Apps supports SSE natively, but needs configuration:

| Setting | Value | Why |
|---------|-------|-----|
| **Ingress idle timeout** | 300 seconds | Agent execution can take 5 min |
| **Transport** | HTTP/1.1 | SSE requires HTTP/1.1 (not HTTP/2) |
| **Session affinity** | None (stateless) | JWT-based auth, no server state |

> ⚠️ Azure Front Door default idle timeout is 60s. Override to 300s for SSE routes, or route SSE traffic directly to the Container App ingress URL (bypassing Front Door for those endpoints).

#### Neo4j Persistence

Container Apps supports persistent volumes via **Azure Files**:
- Create an Azure Files share for Neo4j data
- Mount as a volume in the Neo4j container app
- Data persists across container restarts/revisions

#### CI/CD Pipeline

```
GitHub Push → GitHub Actions → Build Images → Push to ACR → Update Container App Revision
```

#### Pros & Cons

| ✅ Pros | ❌ Cons |
|---------|---------|
| No VM management (serverless containers) | More Azure-specific config to learn |
| Auto-scaling (scale to zero for web) | Neo4j as Container App needs Azure Files (slower than local disk) |
| Built-in TLS, custom domains | SSE timeout requires careful config |
| Integrated logging (Log Analytics) | Container Apps Consumption plan has vCPU/memory caps |
| Pay-per-use (consumption plan) | Slightly higher cost than VM at steady load |
| Easy rollback (revision management) | TCP ingress for Neo4j is preview feature |
| Managed identity for Key Vault/Blob | — |

---

### Option C: Azure Kubernetes Service (AKS) (Enterprise)

> **Best for:** Large-scale enterprise, multi-tenant, strict compliance, team already knows K8s  
> **Complexity:** High  
> **Full Kubernetes — maximum control and scalability.**

#### Architecture

```
Internet
   │
   ▼
Azure Application Gateway (Ingress Controller + WAF + TLS)
   │
   ▼
AKS Cluster (2-3 nodes)
   │
   ├── Namespace: knecta
   │   ├── Deployment: api (2 replicas)
   │   │     └──► Service: api-svc (:3000)
   │   ├── Deployment: web (2 replicas)
   │   │     └──► Service: web-svc (:80)
   │   ├── StatefulSet: neo4j (1 replica)
   │   │     └──► Service: neo4j-svc (:7687)
   │   │     └──► PersistentVolumeClaim (Azure Disk)
   │   ├── Deployment: sandbox (1-2 replicas)
   │   │     └──► Service: sandbox-svc (:8000)
   │   └── Ingress (path-based routing)
   │         ├── /api/* → api-svc
   │         └── /*     → web-svc
   │
   ├──► Azure DB for PostgreSQL
   ├──► Azure Blob Storage
   ├──► Azure Key Vault (CSI driver)
   └──► Azure OpenAI
```

#### Azure Resources

| Resource | Azure Service | Specification | Purpose |
|----------|--------------|---------------|---------|
| Cluster | **AKS** | Standard_D2s_v5 × 2-3 nodes | Container orchestration |
| API | **Deployment** | 2 replicas, 500m CPU, 512Mi | NestJS backend |
| Web | **Deployment** | 2 replicas, 250m CPU, 128Mi | React frontend |
| Neo4j | **StatefulSet** | 1 replica, 1 CPU, 2Gi, PVC | Graph database |
| Sandbox | **Deployment** | 1 replica, 1 CPU, 512Mi | Python code exec |
| Ingress | **App Gateway Ingress Controller (AGIC)** or **Nginx Ingress** | — | TLS, path routing |
| Database | **Azure DB for PostgreSQL - Flexible** | General Purpose D4s_v3 | App database |
| Storage | **Azure Blob Storage** + **Azure Disk** (for Neo4j PVC) | — | Files + graph data |
| Registry | **Azure Container Registry** (Standard) | — | Docker images |
| Secrets | **Azure Key Vault** + CSI Secret Store Driver | — | Secrets as mounted volumes |
| Monitoring | **Azure Monitor for Containers** + **App Insights** | — | Full observability |

#### Kubernetes Manifests (Key Excerpts)

**api-deployment.yaml:**
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: knecta-api
  namespace: knecta
spec:
  replicas: 2
  selector:
    matchLabels:
      app: knecta-api
  template:
    spec:
      containers:
        - name: api
          image: knecta.azurecr.io/knecta-api:latest
          ports:
            - containerPort: 3000
          resources:
            requests:
              cpu: 250m
              memory: 256Mi
            limits:
              cpu: 500m
              memory: 512Mi
          envFrom:
            - secretRef:
                name: knecta-secrets
          readinessProbe:
            httpGet:
              path: /api/health/ready
              port: 3000
            initialDelaySeconds: 15
          livenessProbe:
            httpGet:
              path: /api/health/live
              port: 3000
            initialDelaySeconds: 30
```

**Ingress (Nginx Ingress Controller):**
```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: knecta-ingress
  namespace: knecta
  annotations:
    nginx.ingress.kubernetes.io/proxy-read-timeout: "300"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "300"
    nginx.ingress.kubernetes.io/proxy-buffering: "off"
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  tls:
    - hosts:
        - knecta.example.com
      secretName: knecta-tls
  rules:
    - host: knecta.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api-svc
                port:
                  number: 3000
          - path: /
            pathType: Prefix
            backend:
              service:
                name: web-svc
                port:
                  number: 80
```

#### Pros & Cons

| ✅ Pros | ❌ Cons |
|---------|---------|
| Full control over networking, scaling, scheduling | Highest complexity, requires K8s expertise |
| Auto-healing, rolling updates, HPA | Highest cost (~$300-600/mo before DB) |
| Multi-replica HA for all services | Over-engineered for current team/scale |
| Enterprise compliance (pod security, network policies) | Operational burden (cluster upgrades, node pools) |
| Easy to add more services/microservices | — |
| First-class secret management (CSI driver) | — |
| Best observability story (Prometheus, Grafana, Loki) | — |

---

## 4. Comparison Matrix

| Criteria | Option A: VM + Docker | Option B: Container Apps | Option C: AKS |
|----------|----------------------|------------------------|----------------|
| **Complexity** | 🟢 Low | 🟡 Medium | 🔴 High |
| **Setup time** | 🟢 Hours | 🟡 1-2 days | 🔴 2-5 days |
| **Monthly cost** | 🟢 ~$120-200 | 🟡 ~$200-400 | 🔴 ~$400-700 |
| **Auto-scaling** | ❌ Manual resize | ✅ Per-container | ✅ HPA + cluster autoscaler |
| **High availability** | ❌ Single VM | 🟡 Per-container (no Neo4j HA) | ✅ Multi-replica |
| **TLS management** | 🟡 Certbot manual | ✅ Managed certs | ✅ cert-manager |
| **Zero-downtime deploy** | ❌ Brief downtime | ✅ Revision swaps | ✅ Rolling updates |
| **SSE support** | ✅ Full control | 🟡 Needs timeout config | ✅ Ingress annotations |
| **Neo4j persistence** | ✅ Docker volume | 🟡 Azure Files (slower) | ✅ Azure Disk PVC |
| **Secrets management** | 🟡 .env file | ✅ Key Vault native | ✅ Key Vault CSI |
| **Monitoring** | 🟡 Manual (SSH + logs) | ✅ Built-in Log Analytics | ✅ Full stack (Prometheus) |
| **CI/CD** | 🟡 SSH + script | ✅ ACR + revision | ✅ ACR + Helm/Flux |
| **Change from current** | 🟢 Almost none | 🟡 New Azure config | 🔴 K8s manifests |
| **Team K8s knowledge needed** | ❌ No | ❌ No | ✅ Yes |

---

## 5. Shared Azure Services (All Options)

Regardless of deployment option, you'll use these managed services:

### 5.1 Azure Database for PostgreSQL — Flexible Server

| Parameter | POC | Production |
|-----------|-----|------------|
| **SKU** | Burstable B1ms (1 vCPU, 2 GB) | General Purpose D2s_v3 (2 vCPU, 8 GB) |
| **Storage** | 32 GB (auto-grow) | 64-256 GB (auto-grow) |
| **Version** | PostgreSQL 15 | PostgreSQL 15 |
| **HA** | Disabled | Zone-redundant |
| **Backup** | 7 days | 35 days |
| **SSL** | Required | Required |
| **Private access** | VNet integration or public + firewall | VNet integration (private endpoint) |

### 5.2 Azure Blob Storage

| Parameter | Value |
|-----------|-------|
| **Account type** | StorageV2 (general purpose v2) |
| **Replication** | LRS (POC) / ZRS (production) |
| **Access tier** | Hot |
| **Container** | `knecta-files` |
| **Public access** | Disabled (pre-signed URLs via API) |
| **Max upload** | 10 GB (multipart) |

The codebase already supports Azure Blob via `@azure/storage-blob`. Environment variables:

```
STORAGE_PROVIDER=azure
AZURE_STORAGE_CONNECTION_STRING=DefaultEndpointsProtocol=https;AccountName=...
AZURE_STORAGE_CONTAINER=knecta-files
```

### 5.3 Azure OpenAI Service

| Parameter | Value |
|-----------|-------|
| **Resource** | Azure OpenAI (same region as compute) |
| **Models deployed** | `gpt-4o` (chat), `text-embedding-ada-002` (embeddings) |
| **API version** | `2024-02-01` or later |
| **Authentication** | API key or managed identity |
| **Network** | Private endpoint (recommended) or public |

Already supported — set these env vars:
```
LLM_DEFAULT_PROVIDER=azure
AZURE_OPENAI_API_KEY=...
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com
AZURE_OPENAI_DEPLOYMENT=gpt-4o
AZURE_OPENAI_API_VERSION=2024-02-01
```

### 5.4 Azure Key Vault

| Parameter | Value |
|-----------|-------|
| **SKU** | Standard |
| **Access** | RBAC (recommended) or access policies |
| **Secrets** | ~12-15 secrets (see Section 9) |
| **Rotation** | Manual (or automated for DB passwords) |

### 5.5 Azure Container Registry (Options B & C)

| Parameter | POC | Production |
|-----------|-----|------------|
| **SKU** | Basic | Standard |
| **Images** | `knecta-api`, `knecta-web`, `knecta-sandbox` | Same |
| **Geo-replication** | No | Optional |

---

## 6. Networking & Security

### Network Architecture (Options B & C)

```
┌─────────────────────────────────────────────────────────────────┐
│                     Azure VNet (10.0.0.0/16)                    │
│                                                                 │
│  ┌──────────────────────┐    ┌───────────────────────────────┐  │
│  │  Subnet: containers  │    │  Subnet: data                 │  │
│  │  10.0.1.0/24         │    │  10.0.2.0/24                  │  │
│  │                      │    │                               │  │
│  │  Container Apps /    │    │  PostgreSQL (private endpoint)│  │
│  │  AKS Node Pool       │───►│  Blob Storage (private EP)   │  │
│  │                      │    │                               │  │
│  └──────────────────────┘    └───────────────────────────────┘  │
│           │                                                     │
│           ▼                                                     │
│  ┌──────────────────────┐                                       │
│  │  Subnet: appgw       │                                       │
│  │  10.0.3.0/24         │                                       │
│  │  Application Gateway │                                       │
│  │  / Front Door origin │                                       │
│  └──────────────────────┘                                       │
│           │                                                     │
└───────────┼─────────────────────────────────────────────────────┘
            ▼
        Internet
```

### NSG Rules (Option A — VM)

| Direction | Port | Source | Purpose |
|-----------|------|--------|---------|
| Inbound | 443 | `0.0.0.0/0` | HTTPS |
| Inbound | 80 | `0.0.0.0/0` | HTTP → redirect |
| Inbound | 22 | Your IP only | SSH management |
| Outbound | 443 | Any | LLM APIs, Blob, ACR |
| Outbound | 5432 | PostgreSQL subnet | Database |

---

## 7. Identity & Authentication

### Azure AD / Entra ID (Recommended for Azure)

Knecta already supports Microsoft OAuth — this is the natural fit for Azure deployments:

1. **Register an App** in Entra ID
2. **Redirect URI:** `https://<domain>/api/auth/microsoft/callback`
3. **API Permissions:** `openid`, `profile`, `email`
4. **Provide:**
   - `MICROSOFT_CLIENT_ID`
   - `MICROSOFT_CLIENT_SECRET`
   - `MICROSOFT_TENANT_ID`
   - `MICROSOFT_CALLBACK_URL=https://<domain>/api/auth/microsoft/callback`

### Managed Identity (Options B & C)

Use **system-assigned managed identity** on the Container App / AKS pod to avoid storing credentials for:
- Azure Blob Storage access
- Azure Key Vault secret reads
- Azure OpenAI API calls (if supported)
- Azure Container Registry image pulls

---

## 8. Secrets Management

### Required Secrets

| Secret | Description | How to Generate |
|--------|------------|-----------------|
| `POSTGRES_PASSWORD` | Database password | `openssl rand -base64 24` |
| `JWT_SECRET` | JWT signing key | `openssl rand -base64 32` |
| `COOKIE_SECRET` | Cookie signing key | `openssl rand -base64 32` |
| `ENCRYPTION_KEY` | AES-256-GCM key for credential encryption | `openssl rand -base64 32` |
| `NEO4J_PASSWORD` | Neo4j graph DB password | `openssl rand -base64 24` |
| `MICROSOFT_CLIENT_SECRET` | Entra ID OAuth secret | Azure Portal |
| `AZURE_OPENAI_API_KEY` | LLM API key | Azure Portal |
| `AZURE_STORAGE_CONNECTION_STRING` | Blob access (if not using managed identity) | Azure Portal |

### Storage by Option

| Option | Where Secrets Live |
|--------|-------------------|
| **A (VM)** | `.env` file on disk (current approach) |
| **B (Container Apps)** | Azure Key Vault → Container App secrets |
| **C (AKS)** | Azure Key Vault → CSI Secret Store Driver → K8s secrets |

---

## 9. Environment Variables Reference

Complete list for the API service (same across all options):

| Variable | Required | Default | Description |
|----------|---------|---------|-------------|
| `NODE_ENV` | Yes | `production` | Runtime environment |
| `PORT` | No | `3000` | API listen port |
| `APP_URL` | Yes | — | Public URL (e.g., `https://knecta.contoso.com`) |
| **Database** | | | |
| `POSTGRES_HOST` | Yes | — | Azure PostgreSQL hostname |
| `POSTGRES_PORT` | No | `5432` | Database port |
| `POSTGRES_USER` | Yes | — | Database username |
| `POSTGRES_PASSWORD` | Yes | — | Database password |
| `POSTGRES_DB` | No | `appdb` | Database name |
| `POSTGRES_SSL` | Yes | `true` | Must be `true` for Azure |
| **Graph Database** | | | |
| `NEO4J_HOST` | Yes | `neo4j` | Neo4j container hostname |
| `NEO4J_PORT` | No | `7687` | Bolt protocol port |
| `NEO4J_USER` | No | `neo4j` | Neo4j username |
| `NEO4J_PASSWORD` | Yes | — | Neo4j password |
| **Authentication** | | | |
| `JWT_SECRET` | Yes | — | JWT signing key |
| `JWT_ACCESS_TTL_MINUTES` | No | `15` | Access token lifetime |
| `JWT_REFRESH_TTL_DAYS` | No | `14` | Refresh token lifetime |
| `COOKIE_SECRET` | Yes | — | Cookie signing key |
| **OAuth — Microsoft** | | | |
| `MICROSOFT_CLIENT_ID` | Yes | — | Entra ID app client ID |
| `MICROSOFT_CLIENT_SECRET` | Yes | — | Entra ID app secret |
| `MICROSOFT_TENANT_ID` | No | `common` | Entra ID tenant |
| `MICROSOFT_CALLBACK_URL` | Yes | — | `https://<domain>/api/auth/microsoft/callback` |
| **LLM** | | | |
| `LLM_DEFAULT_PROVIDER` | Yes | — | `azure` (recommended for Azure) |
| `AZURE_OPENAI_API_KEY` | Yes | — | Azure OpenAI API key |
| `AZURE_OPENAI_ENDPOINT` | Yes | — | Azure OpenAI endpoint URL |
| `AZURE_OPENAI_DEPLOYMENT` | Yes | — | Deployment name (e.g., `gpt-4o`) |
| `AZURE_OPENAI_API_VERSION` | Yes | — | API version (e.g., `2024-02-01`) |
| **Storage** | | | |
| `STORAGE_PROVIDER` | Yes | — | `azure` |
| `AZURE_STORAGE_CONNECTION_STRING` | Yes | — | Azure Blob connection string |
| `AZURE_STORAGE_CONTAINER` | No | `knecta-files` | Blob container name |
| **Security** | | | |
| `ENCRYPTION_KEY` | Yes | — | AES-256-GCM key (base64) |
| `INITIAL_ADMIN_EMAIL` | Yes | — | First admin user email |
| **Sandbox** | | | |
| `SANDBOX_URL` | No | `http://sandbox:8000` | Python sandbox URL |
| **Observability** | | | |
| `OTEL_ENABLED` | No | `false` | Enable OpenTelemetry |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | No | — | App Insights connection |

---

## 10. Resource Sizing & Cost Estimates

### Option A: Single VM (USD/month, East US, pay-as-you-go)

| Resource | SKU | Est. Cost |
|----------|-----|-----------|
| VM | Standard_B2ms (2 vCPU, 8 GB) | ~$60 |
| Managed Disk | 64 GB Premium SSD | ~$10 |
| PostgreSQL Flexible | Burstable B1ms + 32 GB | ~$25 |
| Blob Storage | 50 GB Hot LRS | ~$1 |
| Static Public IP | Standard | ~$4 |
| Azure DNS | 1 zone | ~$1 |
| **Total** | | **~$100/mo** |

Production VM upgrade: Standard_D2s_v5 (2 vCPU, 8 GB) → ~$70/mo for compute.

### Option B: Container Apps (USD/month, East US)

| Resource | SKU | Est. Cost |
|----------|-----|-----------|
| Container Apps (api) | 0.5 vCPU, 1 Gi, always-on | ~$35 |
| Container Apps (web) | 0.25 vCPU, 0.5 Gi | ~$15 |
| Container Apps (neo4j) | 1 vCPU, 2 Gi, always-on | ~$70 |
| Container Apps (sandbox) | 1 vCPU, 1 Gi | ~$35 |
| PostgreSQL Flexible | GP D2s_v3 + 64 GB | ~$130 |
| Azure Front Door | Standard | ~$35 |
| Blob Storage | 100 GB Hot LRS | ~$2 |
| ACR | Basic | ~$5 |
| Key Vault | Standard | ~$1 |
| **Total** | | **~$330/mo** |

### Option C: AKS (USD/month, East US)

| Resource | SKU | Est. Cost |
|----------|-----|-----------|
| AKS (2× D2s_v5 nodes) | 2 vCPU, 8 GB each | ~$140 |
| PostgreSQL Flexible | GP D4s_v3 + 128 GB | ~$260 |
| App Gateway (AGIC) | Standard_v2 | ~$180 |
| Blob Storage | 100 GB Hot ZRS | ~$4 |
| ACR | Standard | ~$20 |
| Key Vault | Standard | ~$1 |
| Azure Disk (Neo4j PVC) | 64 GB Premium SSD | ~$10 |
| **Total** | | **~$615/mo** |

> All prices approximate. Reserved instances / savings plans reduce costs 30-60%.

---

## 11. Recommendation

| Scenario | Recommended Option |
|----------|-------------------|
| **POC / demo / small team / cost-sensitive** | **Option A** — VM with Docker Compose |
| **Production for a single customer / startup** | **Option B** — Azure Container Apps |
| **Enterprise / multi-tenant / compliance-heavy** | **Option C** — AKS |
| **"Just get it running on Azure quickly"** | **Option A** — literally reuse VPS deploy scripts |

### For Most Teams: Start with Option A, Graduate to Option B

1. **Phase 1:** Deploy on Azure VM using existing `infra/deploy/` scripts — swap PostgreSQL and storage env vars to Azure services. Takes hours, not days.
2. **Phase 2:** When you need auto-scaling, zero-downtime deploys, or managed TLS — migrate to Container Apps. The Docker images are identical; you're just changing the orchestrator.
3. **Phase 3:** If enterprise requirements demand it (multi-region, strict network policies, dedicated compute) — move to AKS.

The application containers and images are the same across all three options. The only thing that changes is *where* and *how* they run.
