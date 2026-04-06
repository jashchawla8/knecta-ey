# Knecta — Platform Features Guide

**Version:** 1.0 &nbsp;|&nbsp; **Last Updated:** March 2026

> **Knecta** (pronounced *"connect-a"*) is an open platform that connects your databases and turns them into an askable knowledge layer. Ask questions in plain English, get trusted answers backed by traceable SQL and full data lineage.

---

## Table of Contents

1. [Platform Overview](#1-platform-overview)
2. [Database Connections](#2-database-connections)
3. [Cloud Storage Connections](#3-cloud-storage-connections)
4. [Data Import](#4-data-import)
5. [Semantic Models](#5-semantic-models)
6. [Ontology (Knowledge Graph)](#6-ontology-knowledge-graph)
7. [External Ontology Import](#7-external-ontology-import)
8. [Data Agent (Conversational Analytics)](#8-data-agent-conversational-analytics)
9. [Interactive Charts](#9-interactive-charts)
10. [MCP Server (Model Context Protocol)](#10-mcp-server-model-context-protocol)
11. [LLM Provider Management](#11-llm-provider-management)
12. [Authentication & Security](#12-authentication--security)
13. [Role-Based Access Control (RBAC)](#13-role-based-access-control-rbac)
14. [Settings & Configuration](#14-settings--configuration)
15. [Notification System](#15-notification-system)
16. [Observability & Audit](#16-observability--audit)

---

## 1. Platform Overview

Knecta follows an ontology-based pipeline that guarantees structurally correct queries before they ever touch your database.

```
┌────────────┐     ┌──────────────┐     ┌───────────┐     ┌───────────┐
│            │     │              │     │           │     │           │
│  CONNECT   │────▶│  UNDERSTAND  │────▶│   MODEL   │────▶│    ASK    │
│            │     │              │     │           │     │           │
│ Databases  │     │ AI discovers │     │ Graph     │     │ Natural   │
│ Cloud      │     │ schema,      │     │ ontology  │     │ language  │
│ Files      │     │ relationships│     │ in Neo4j  │     │ questions │
└────────────┘     └──────────────┘     └───────────┘     └───────────┘
```

### End-to-End Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              NGINX REVERSE PROXY                            │
│                        Security Headers · TLS · Routing                     │
├──────────────────────────────────┬──────────────────────────────────────────┤
│       /* → React Frontend        │         /api/* → NestJS Backend          │
│                                  │                                          │
│  ┌────────────────────────────┐  │  ┌────────────────────────────────────┐  │
│  │     REACT + MATERIAL UI    │  │  │      NESTJS + FASTIFY + TS        │  │
│  │                            │  │  │                                    │  │
│  │  • Chat Interface          │  │  │  • REST API + SSE Streaming       │  │
│  │  • Graph Visualization     │  │  │  • LangGraph AI Agents            │  │
│  │  • MUI X Charts            │  │  │  • Prisma ORM                     │  │
│  │  • Settings Pages          │  │  │  • OAuth 2.0 / JWT Auth           │  │
│  └────────────────────────────┘  │  │  • OpenTelemetry Instrumentation  │  │
│                                  │  └──────────┬──────────┬─────────────┘  │
│                                  │             │          │                 │
│                                  │     ┌───────▼──┐  ┌───▼──────────┐     │
│                                  │     │PostgreSQL│  │    Neo4j     │     │
│                                  │     │ (Prisma) │  │ (Graph + Vec)│     │
│                                  │     └──────────┘  └──────────────┘     │
│                                  │                                         │
│                                  │     ┌──────────────────────────────┐    │
│                                  │     │   Python Sandbox (Docker)    │    │
│                                  │     │   Verification · Analysis    │    │
│                                  │     └──────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### What It Enables

| Capability | Description |
|---|---|
| **Zero-SQL Analytics** | Business users ask questions in English, get SQL-backed answers |
| **No Hallucinated Joins** | The ontology graph constrains the AI to real columns and relationships |
| **Mandatory Verification** | Every answer passes Python validation checks before reaching the user |
| **Full Data Lineage** | Every answer traces back to specific datasets, joins, filters, and time windows |
| **Multi-Database** | PostgreSQL, MySQL, SQL Server, Databricks, Snowflake, S3, Azure Blob |
| **Enterprise Security** | OAuth 2.0, RBAC, AES-256-GCM encryption, audit logging |

---

## 2. Database Connections

Database Connections let users securely connect Knecta to their existing databases. All credentials are encrypted at rest with AES-256-GCM.

```
┌────────────────────────────────────────────────────────────────┐
│                        User Interface                          │
│  Connections Page → Create / Edit / Test / Delete              │
└─────────────────────────┬──────────────────────────────────────┘
                          │ REST API
                          ▼
┌────────────────────────────────────────────────────────────────┐
│                      Backend Service                           │
│                                                                │
│   ConnectionsController → ConnectionsService                   │
│          │                        │                            │
│          │   ┌────────────────────┴────────────────────┐       │
│          │   │       AES-256-GCM Encryption            │       │
│          │   │   Credentials encrypted before storage  │       │
│          │   │   Decrypted only at query time          │       │
│          │   └─────────────────────────────────────────┘       │
│          │                                                     │
│          ▼                                                     │
│   ┌──────────────────────────────────────────────────┐        │
│   │              Database Drivers                     │        │
│   │                                                   │        │
│   │  ┌─────────┐ ┌───────┐ ┌───────────┐            │        │
│   │  │Postgres │ │ MySQL │ │SQL Server │            │        │
│   │  │ :5432   │ │ :3306 │ │  :1433    │            │        │
│   │  └─────────┘ └───────┘ └───────────┘            │        │
│   │                                                   │        │
│   │  ┌────────────┐  ┌────────────┐                  │        │
│   │  │ Databricks │  │ Snowflake  │                  │        │
│   │  │   :443     │  │   :443     │                  │        │
│   │  └────────────┘  └────────────┘                  │        │
│   └──────────────────────────────────────────────────┘        │
└────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Five database types** — PostgreSQL, MySQL, SQL Server, Databricks, Snowflake
- **Test before saving** — Validate credentials and connectivity inline without persisting
- **Encrypted storage** — AES-256-GCM encryption for all passwords, tokens, and keys
- **Shared system resource** — All authorized users see the same connection pool (no per-user silos)
- **Type-specific config** — JSONB `options` field stores Databricks HTTP path, Snowflake warehouse, etc.
- **Audit trail** — Every create, update, and delete is logged to the `audit_events` table

---

## 3. Cloud Storage Connections

Cloud Storage Connections extend the database connection system to treat **Parquet files in S3 or Azure Blob** as queryable tables using DuckDB as an in-process SQL engine.

```
┌────────────────────────────────────────────────────────────────────┐
│                         User Interface                             │
│  Same ConnectionsPage — type selector includes S3 / Azure Blob    │
└──────────────────────────┬─────────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│                        Backend Layer                               │
│                                                                    │
│  ConnectionsController → ConnectionsService → Driver Factory       │
│          │                                          │              │
│          ▼                                          ▼              │
│  ┌───────────────────┐               ┌───────────────────────┐    │
│  │  Listing ops      │               │  Query ops            │    │
│  │  (cloud SDKs)     │               │  (DuckDB in-process)  │    │
│  │                   │               │                       │    │
│  │  • List buckets   │               │  • Column schemas     │    │
│  │  • List folders   │               │  • Sample data        │    │
│  │  • List files     │               │  • Statistics         │    │
│  └────────┬──────────┘               │  • Full SQL queries   │    │
│           │                          └──────────┬────────────┘    │
│           ▼                                     ▼                 │
│  ┌──────────────┐  ┌────────────┐   ┌──────────────────────┐     │
│  │   AWS S3     │  │Azure Blob  │   │  Parquet Files       │     │
│  │   buckets    │  │containers  │   │  (read-only via      │     │
│  └──────────────┘  └────────────┘   │   DuckDB httpfs)     │     │
│                                      └──────────────────────┘     │
└────────────────────────────────────────────────────────────────────┘

Hierarchy Mapping:
  Traditional DB:  Database   → Schema        → Table          → Column
  S3:              Bucket     → Folder Prefix  → Parquet File   → Arrow Field
  Azure Blob:      Container  → Folder Prefix  → Parquet File   → Arrow Field
```

### What It Enables

- **Data Lake analytics** — Query Parquet files in S3/Azure as if they were database tables
- **Hive-style partitions** — Folders of Parquet files are auto-detected as single partitioned tables
- **Zero ETL** — No need to import data into a warehouse; DuckDB reads directly from cloud storage
- **Semantic Model + Data Agent compatible** — Cloud storage tables flow through the same modeling and query pipeline as traditional databases
- **Ephemeral DuckDB sessions** — No persistent DuckDB process; each query opens and closes cleanly

---

## 4. Data Import

Data Import provides a deterministic, no-LLM pipeline for uploading CSV and Excel files and converting them to queryable Parquet datasets.

```
┌───────────────────────────────────────────────────────────────────┐
│                    4-Step Wizard (Frontend)                        │
│                                                                   │
│  ┌──────────┐  ┌─────────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ Step 1   │  │  Step 2     │  │ Step 3   │  │  Step 4      │  │
│  │          │  │             │  │          │  │              │  │
│  │ Upload   │─▶│ Configure   │─▶│ Preview  │─▶│ Run & Stream │  │
│  │ File     │  │ Parsing     │  │ Data     │  │ Progress     │  │
│  │          │  │ (delimiter, │  │ (live    │  │ (SSE)        │  │
│  │ CSV/XLSX │  │  headers,   │  │  table)  │  │              │  │
│  │          │  │  sheets)    │  │          │  │              │  │
│  └──────────┘  └─────────────┘  └──────────┘  └──────────────┘  │
└──────────────────────────────┬────────────────────────────────────┘
                               │
                               ▼
┌───────────────────────────────────────────────────────────────────┐
│               4-Phase Deterministic Pipeline                      │
│                                                                   │
│  ┌──────────┐  ┌────────────┐  ┌───────────┐  ┌──────────────┐  │
│  │ Phase 1  │  │  Phase 2   │  │  Phase 3  │  │   Phase 4    │  │
│  │          │  │            │  │           │  │              │  │
│  │ PARSING  │─▶│ CONVERTING │─▶│ UPLOADING │─▶│ CONNECTING   │  │
│  │          │  │            │  │           │  │              │  │
│  │ CSV/XLSX │  │ DuckDB →   │  │ Parquet → │  │ Auto-create  │  │
│  │ → rows   │  │ Parquet    │  │ S3 bucket │  │ DataConnection│  │
│  └──────────┘  └────────────┘  └───────────┘  └──────────────┘  │
└───────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Self-service ingestion** — Business users upload CSV/Excel files without engineering help
- **User-controlled parsing** — Delimiter, header row, sheet selection, and cell ranges are all user-configured (no AI guessing)
- **Live preview** — See the parsed data as a table before committing to the import
- **Multi-sheet Excel** — Each selected worksheet becomes its own Parquet file and queryable table
- **Instant queryability** — A Data Connection is automatically created, making the imported data immediately available to the Data Agent
- **Auto-detection defaults** — Delimiter, encoding, and header row are auto-detected on upload; users only adjust exceptions
- **500 MB per file** — Supports large file uploads

---

## 5. Semantic Models

Semantic Models are AI-generated data dictionaries that capture not just schema structure, but **meaning and relationships**. They follow the Open Semantic Interface (OSI) specification.

```
┌────────────────────────────────────────────────────────────────────┐
│              4-Step Wizard (Frontend)                               │
│                                                                    │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌────────────────┐ │
│  │  Step 1   │  │  Step 2   │  │  Step 3   │  │    Step 4      │ │
│  │  Select   │─▶│  Select   │─▶│  Select   │─▶│  Generate      │ │
│  │Connection │  │ Database  │  │  Tables   │  │  with AI       │ │
│  └───────────┘  └───────────┘  └───────────┘  └───────┬────────┘ │
└───────────────────────────────────────────────────────┼──────────┘
                                                        │
                      ┌─────────────────────────────────┘
                      ▼
┌────────────────────────────────────────────────────────────────────┐
│             LangGraph AI Agent (6-Node Pipeline)                   │
│                                                                    │
│  ┌──────────────┐   ┌──────────────┐   ┌────────────────────┐    │
│  │  Introspect  │──▶│  Discover    │──▶│  Generate OSI      │    │
│  │  Schema      │   │ Relationships│   │  YAML per Table    │    │
│  │              │   │              │   │                    │    │
│  │ • Tables     │   │ • FK-based   │   │ • Column semantics │    │
│  │ • Columns    │   │ • Name-based │   │ • Data types       │    │
│  │ • Data types │   │ • Value-based│   │ • Expressions      │    │
│  │ • PKs / FKs  │   │ • M:N detect │   │ • Business context │    │
│  └──────────────┘   └──────────────┘   └────────────────────┘    │
│                                                                    │
│  Real-Time SSE streaming → log-style progress view                 │
│  Dynamic OSI Spec fetched from GitHub (1hr cache)                  │
└────────────────────────────────────────────────────────────────────┘
                      │
                      ▼
┌────────────────────────────────────────────────────────────────────┐
│             5-Tab Detail Viewer (Frontend)                         │
│                                                                    │
│  ┌──────────┬──────────┬───────────────┬─────────┬──────┐        │
│  │ Overview │ Datasets │ Relationships │ Metrics │ YAML │        │
│  └──────────┴──────────┴───────────────┴─────────┴──────┘        │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Automated schema discovery** — AI introspects tables, columns, PKs, FKs, and sample data
- **Three-tier relationship discovery** — (1) Explicit FK constraints, (2) naming heuristic analysis, (3) value overlap via SQL queries
- **Junction table detection** — Automatically identifies many-to-many relationships
- **OSI-compliant output** — Follows the Open Semantic Interface standard for interoperability
- **Real-time progress** — SSE streaming shows per-table status as the agent works
- **Multi-provider LLM** — Use OpenAI, Anthropic, or Azure OpenAI for generation
- **YAML export** — Models can be exported and shared in standard YAML format

---

## 6. Ontology (Knowledge Graph)

The Ontology transforms semantic models into an interactive **Neo4j graph** — a visual knowledge map of how your data connects.

```
┌────────────────────────────────────────────────────────────────────┐
│                    Semantic Model (JSON/YAML)                      │
│                                                                    │
│  datasets: [orders, customers, products, ...]                      │
│  relationships: [orders→customers, orders→products, ...]           │
└──────────────────────────┬─────────────────────────────────────────┘
                           │  Graph Transformation
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│                     Neo4j Knowledge Graph                          │
│                                                                    │
│              ┌──────────┐                                          │
│              │ customers│                                          │
│              └────┬─────┘                                          │
│                   │ RELATES_TO                                     │
│                   │ (customer_id = customer_id)                    │
│                   ▼                                                │
│  ┌──────────┐   ┌──────────┐   ┌──────────┐                      │
│  │ products │──▶│  orders  │◀──│ payments │                      │
│  └──────────┘   └──────────┘   └──────────┘                      │
│    RELATES_TO     │               RELATES_TO                      │
│                   │                                                │
│                   ▼                                                │
│              ┌──────────┐                                          │
│              │shipments │                                          │
│              └──────────┘                                          │
│                                                                    │
│  Each node contains:                                               │
│  • Dataset name · Column definitions · OSI YAML                   │
│  • Vector embedding (for similarity search)                       │
│  Each edge contains:                                               │
│  • Join conditions · Relationship type                             │
└────────────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│               Interactive Graph Viewer (Frontend)                  │
│                                                                    │
│  ┌──────────────────────────────┬─────────────────────────────┐   │
│  │                              │   Node Inspector            │   │
│  │   react-force-graph-2d      │                              │   │
│  │                              │   Selected: "orders"        │   │
│  │   ● customers               │   Fields: 12                │   │
│  │     \                       │   ─────────────────          │   │
│  │      ● orders ─── ● prods   │   order_id: INTEGER (PK)    │   │
│  │     /                       │   customer_id: INTEGER (FK)  │   │
│  │   ● shipments               │   total: DECIMAL             │   │
│  │                              │   ...                       │   │
│  │   Click to inspect nodes    │   YAML Definition ▼         │   │
│  └──────────────────────────────┴─────────────────────────────┘   │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Visual data lineage** — See exactly how datasets connect through interactive graph navigation
- **No hallucinated joins** — The Data Agent can only use relationships that exist in the ontology graph
- **Node inspection** — Click any node to see its columns, data types, and full YAML definition
- **Relationship exploration** — Navigate foreign key and inferred relationships visually
- **Namespace isolation** — Multi-tenancy via `ontologyId` on all Neo4j nodes
- **Vector embeddings** — Each dataset node includes embeddings for semantic similarity search

---

## 7. External Ontology Import

Import an existing knowledge graph from an **external Neo4j** instance (e.g., a UDO/XOM graph) and connect it to Knecta's Data Agent pipeline.

```
┌──────────────────────┐    ┌──────────────────────┐    ┌──────────────────────┐
│  External Neo4j      │───▶│  Knecta Internal     │───▶│  Data Agent          │
│  (UDO / XOM graph)   │    │  Neo4j + Postgres    │    │  (LangGraph)         │
│                      │    │                      │    │                      │
│  Entities with       │    │  Dataset nodes with  │    │  Planner → Navigator │
│  semantic_yaml       │    │  embeddings +        │    │  → SQL Builder       │
│  Relationships with  │    │  RELATES_TO edges    │    │  → Executor          │
│  join conditions     │    │  SemanticModel row   │    │  → Verifier          │
└──────────────────────┘    └──────────────────────┘    └──────────────────────┘
         │                           │                           │
    bolt://host:7689           bolt://localhost:7687        connectionId
    (external, read-only)      (internal, read-write)      (target DB)

Three Databases Involved:
┌─────────────────────┬──────────────────────────────┬────────────┐
│  External Neo4j     │  Internal Neo4j              │  Target DB │
│  Source ontology     │  Knecta's graph store        │  User data │
│  Temporary read-only│  Persistent read-write       │  Persistent│
│  User-provided creds│  Configured in env           │  Encrypted │
└─────────────────────┴──────────────────────────────┴────────────┘
```

### What It Enables

- **Bring-your-own ontology** — Import knowledge graphs from external graph databases
- **Pre-built semantic layer** — Skip the Semantic Model generation step if you already have one
- **Cross-system integration** — Link external ontologies to internal database connections
- **Preserve existing investment** — Reuse ontologies built in other tools (UDO, XOM, etc.)

---

## 8. Data Agent (Conversational Analytics)

The Data Agent is a ChatGPT-style interface where users ask questions in plain English and receive SQL-backed answers with verification and full data lineage.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        User Question                                   │
│   "Why is Houston underperforming compared to other regions?"          │
└───────────────────────────────┬────────────────────────────────────────┘
                                │
                                ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   6-Phase Agent Pipeline                               │
│                                                                        │
│  ┌──────────┐   ┌───────────┐   ┌─────────────┐   ┌──────────────┐  │
│  │          │   │           │   │             │   │              │  │
│  │ PLANNER  │──▶│ NAVIGATOR │──▶│ SQL BUILDER │──▶│   EXECUTOR   │  │
│  │          │   │           │   │             │   │              │  │
│  │Decompose │   │Search     │   │Generate SQL │   │Pilot 10 rows │  │
│  │question  │   │ontology   │   │using only   │   │then full     │  │
│  │into sub- │   │graph for  │   │ontology-    │   │query against │  │
│  │tasks     │   │datasets & │   │validated    │   │source DB     │  │
│  │          │   │join paths │   │columns      │   │              │  │
│  └──────────┘   └───────────┘   └─────────────┘   └──────┬───────┘  │
│       │              │                                     │         │
│       │ Can ask      │ Uses vector                         ▼         │
│       │ clarifying   │ similarity +             ┌──────────────────┐ │
│       │ questions    │ graph traversal          │                  │ │
│       │              │                          │    VERIFIER      │ │
│       │              │                          │                  │ │
│       │              │                          │ Python sandbox   │ │
│       │              │                          │ checks:          │ │
│       │              │                          │ • Grain correct  │ │
│       │              │                          │ • No join blow-up│ │
│       │              │                          │ • NULL ratios    │ │
│       │              │                          │ • Reasonableness │ │
│       │              │                          │                  │ │
│       │              │                          │ ≤3 revision      │ │
│       │              │                          │ cycles on fail   │ │
│       │              │                          └────────┬─────────┘ │
│       │              │                                   │           │
│       │              │                                   ▼           │
│       │              │                          ┌──────────────────┐ │
│       │              │                          │                  │ │
│       │              │                          │   EXPLAINER      │ │
│       │              │                          │                  │ │
│       │              │                          │ Natural language │ │
│       │              │                          │ answer + charts  │ │
│       │              │                          │ + data lineage   │ │
│       │              │                          └──────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

### Phase Details

| Phase | What It Does | Why It Matters |
|---|---|---|
| **Planner** | Decomposes complex questions into ordered sub-tasks. Asks clarifying questions when ambiguous. | Saves compute by resolving ambiguity before expensive pipeline phases |
| **Navigator** | Discovers datasets via vector search + graph traversal. Finds join paths between tables. | Acts as the sole gatekeeper — if the ontology can't answer it, the pipeline stops |
| **SQL Builder** | Generates SQL using only ontology-validated columns and joins. Validates every reference. | Eliminates hallucinated column names, incorrect joins, and fantasy tables |
| **Executor** | Runs pilot query (10 rows) first, then full query against source database. | Catches SQL errors cheaply before running expensive full queries |
| **Verifier** | Generates and runs Python checks in a Docker sandbox. Loops back up to 3× on failure. | Catches grain issues, duplicate joins, incorrect aggregations — silent errors in other tools |
| **Explainer** | Synthesizes natural-language answer with charts and full data lineage. | Provides trustworthy, auditable answers that trace back to exact datasets and filters |

### What It Enables

- **Complex multi-step analysis** — "Why is Houston underperforming?" decomposes into variance analysis sub-tasks
- **Clarifying questions** — The agent asks for clarification instead of guessing, saving compute
- **User preferences / memory** — Persistent per-user preferences (global and ontology-scoped) tailored over time
- **Real-time streaming** — SSE shows phase-by-phase progress as the agent works
- **Chat history** — Persistent conversation threads with full context
- **Python sandbox** — Isolated Docker environment for statistical analysis and data transformations
- **30s query timeout** — Safety constraint to prevent runaway queries
- **Read-only** — No data modification capabilities (safety constraint)

---

## 9. Interactive Charts

The Data Agent produces interactive, theme-aware charts instead of static images. When the LLM detects a question benefits from visualization, it outputs a structured `ChartSpec` rendered by MUI X Charts.

```
┌────────────────────────────────────────────────────────────────────────┐
│   "Compare revenue by region for Q4 2025"                              │
└───────────────────────────────┬────────────────────────────────────────┘
                                │
     ┌──────────────────────────┴────────────────────────────┐
     │                                                       │
     ▼                                                       ▼
┌──────────────────────────┐                ┌──────────────────────────┐
│   Before (old approach)  │                │   After (ChartSpec)       │
│                          │                │                          │
│  LLM → Python matplotlib │                │  LLM → Structured JSON   │
│  code → sandbox → base64 │                │  ChartSpec → SSE stream  │
│  PNG → <img> tag         │                │  → MUI X Charts render   │
│                          │                │                          │
│  ❌ 50-200 KB payload     │                │  ✅ 1-5 KB payload       │
│  ❌ Static image          │                │  ✅ Interactive (hover,   │
│  ❌ No dark mode          │                │     tooltips, zoom)      │
│  ❌ Can fail (code bugs)  │                │  ✅ Theme-aware          │
│  ❌ Not responsive        │                │  ✅ Responsive layout    │
└──────────────────────────┘                └──────────────────────────┘

Supported Chart Types:
┌──────────┬──────────┬──────────┬──────────┐
│   BAR    │   LINE   │   PIE    │ SCATTER  │
│          │          │          │          │
│  ████    │    /\    │   ╭─╮   │  · ·  ·  │
│  ████    │   /  \   │  │   │  │ ·  · ·   │
│  ██      │  /    \  │  │   │  │  · ·     │
│          │ /      \ │   ╰─╯   │    · ·   │
│          │          │          │          │
│Rankings  │ Trends   │ Parts   │ Correlate│
│Compare   │ Time     │ Compos. │ Relation │
└──────────┴──────────┴──────────┴──────────┘
```

### What It Enables

- **Intelligent detection** — Planner identifies when charts add value (comparisons, trends, proportions)
- **4 chart types** — Bar, Line, Pie, Scatter via MUI X Charts
- **Theme-aware** — Automatically matches MUI light/dark theme
- **Interactive** — Hover tooltips, data point labels, responsive sizing
- **Tiny payloads** — Structured JSON (1-5 KB) instead of base64 images (50-200 KB)
- **Coexists with sandbox** — Non-chart analysis still uses the Python sandbox for statistical work

---

## 10. MCP Server (Model Context Protocol)

The MCP Server exposes Knecta's Data Agent to **external AI clients** (ChatGPT, Claude Desktop, Cursor, etc.) via the standardized Model Context Protocol.

```
┌────────────────────────────────────────────────────────────────────┐
│               External AI Clients                                  │
│                                                                    │
│  ┌──────────┐  ┌───────────────┐  ┌──────────┐  ┌─────────────┐ │
│  │ ChatGPT  │  │Claude Desktop │  │  Cursor  │  │ Custom App  │ │
│  └─────┬────┘  └──────┬────────┘  └────┬─────┘  └──────┬──────┘ │
└────────┼───────────────┼───────────────┼────────────────┼────────┘
         │               │               │                │
         └───────────────┴───────┬───────┴────────────────┘
                                 │
                      MCP Protocol (Streamable HTTP)
                      OAuth 2.1 + PKCE S256
                                 │
                                 ▼
┌────────────────────────────────────────────────────────────────────┐
│                    Knecta MCP Server                               │
│                                                                    │
│  OAuth 2.1 Authorization Server                                   │
│  ┌────────────────────────────────────────────────────────────┐   │
│  │  /api/oauth/authorize   ← Authorization endpoint           │   │
│  │  /api/oauth/token       ← Token endpoint                   │   │
│  │  /.well-known/*         ← Discovery documents              │   │
│  └────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  MCP Resources                                                     │
│  ┌────────────────────────────────────────────────────────────┐   │
│  │  knecta://ontologies              ← List all ontologies    │   │
│  │  knecta://ontologies/{id}         ← Ontology details       │   │
│  │  knecta://ontologies/{id}/datasets/{name} ← Dataset schema │   │
│  └────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  MCP Tools                                                         │
│  ┌────────────────────────────────────────────────────────────┐   │
│  │  ask_question(ontologyId, question)                        │   │
│  │       │                                                    │   │
│  │       └──▶ Same 6-phase Data Agent pipeline               │   │
│  │           (Planner → Navigator → SQL Builder →            │   │
│  │            Executor → Verifier → Explainer)               │   │
│  └────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  Session isolation: per-client MCP server instances                │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Use your preferred AI** — Query your data from ChatGPT, Claude Desktop, Cursor, or any MCP client
- **No custom integrations** — Standardized protocol means one implementation covers all clients
- **OAuth 2.1 security** — RFC 8252 compliant with PKCE S256 — no shared API keys
- **Browse & discover** — MCP Resources let clients explore ontologies and dataset schemas
- **Clarification support** — Agent can request clarifying questions from the external client
- **Same pipeline** — Identical 6-phase agent architecture as the web UI — same verification, same lineage

---

## 11. LLM Provider Management

Admins configure one or more LLM providers through the UI without redeploying. A two-layer architecture separates credentials from per-agent runtime tuning.

```
┌────────────────────────────────────────────────────────────────────┐
│                    Admin Settings UI                                │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  LLM Providers (Layer 1 — credentials)                      │  │
│  │                                                              │  │
│  │  ┌──────────┐  ┌───────────┐  ┌─────────────────┐          │  │
│  │  │ OpenAI   │  │ Anthropic │  │  Azure OpenAI   │          │  │
│  │  │ ✅ Active │  │ ⬜ Backup  │  │  ⭐ Default      │          │  │
│  │  └──────────┘  └───────────┘  └─────────────────┘          │  │
│  │                                                              │  │
│  │  ┌──────────────┐  ┌────────────┐                           │  │
│  │  │  Snowflake   │  │ Databricks │                           │  │
│  │  │   Cortex     │  │            │                           │  │
│  │  └──────────────┘  └────────────┘                           │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  Agent Configs (Layer 2 — tuning, per agent per provider)   │  │
│  │                                                              │  │
│  │   Data Agent:    temperature: 0.1  model: gpt-4o            │  │
│  │   Semantic Model: temperature: 0.2  model: gpt-4o-mini      │  │
│  └──────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌────────────────────────────────────────────────────────────────────┐
│                    Resolution Path                                 │
│                                                                    │
│  Agent calls getChatModel(provider?, config?)                      │
│        │                                                           │
│        ├── Resolve alias (e.g., 'azure' → 'azure_openai')         │
│        │                                                           │
│        ├── Layer 1: DB lookup → decrypt → cache (60s TTL)          │
│        │   Hit? Use DB credentials + agentConfig model/temp        │
│        │                                                           │
│        └── Layer 2: Env var fallback (legacy)                      │
│            OPENAI_API_KEY / ANTHROPIC_API_KEY / AZURE_*            │
│                                                                    │
│  Model Resolution Order:                                           │
│    1. agentConfig.model  (per-agent override)                      │
│    2. provider.defaultModel  (DB-stored model)                     │
│    3. DEFAULT_MODELS[type]  (hardcoded fallback)                   │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **5 provider types** — OpenAI, Anthropic, Azure OpenAI, Snowflake Cortex, Databricks
- **No redeploy to switch** — Add, remove, or change providers through the admin UI
- **One record per type** — Simple model (update existing, don't create duplicates)
- **Encrypted credentials** — AES-256-GCM, decrypted only at call time
- **Per-agent tuning** — Different temperature, model, and reasoning level for Data Agent vs. Semantic Model agent
- **Env var fallback** — Legacy env vars work for OpenAI, Anthropic, Azure when no DB record exists
- **In-memory cache** — 60-second TTL avoids repeated DB decryption; invalidated on any mutation
- **Test connection** — Verify a provider works before setting it as default

---

## 12. Authentication & Security

Knecta uses OAuth 2.0 / OpenID Connect for authentication — no passwords are stored. Supports Google and Microsoft Entra ID (Azure AD).

```
┌────────────────────────────────────────────────────────────────────────┐
│                      Authentication Flows                              │
│                                                                        │
│  ┌─────────────────────┐            ┌─────────────────────┐           │
│  │  Google OAuth 2.0   │            │ Microsoft Entra ID  │           │
│  │                     │            │  (Azure AD / OIDC)  │           │
│  │  Sign in with       │            │  Sign in with       │           │
│  │  Google  ▶          │            │  Microsoft  ▶       │           │
│  └──────────┬──────────┘            └──────────┬──────────┘           │
│             │                                  │                      │
│             └──────────────┬───────────────────┘                      │
│                            ▼                                          │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │                   Auth Service                                  │  │
│  │                                                                 │  │
│  │  1. Check email allowlist (pre-authorized users only)           │  │
│  │  2. Find or create user (identity linking across providers)     │  │
│  │  3. Assign default role (Contributor)                           │  │
│  │  4. Bootstrap admin (INITIAL_ADMIN_EMAIL, first-time only)      │  │
│  │  5. Generate JWT access token (15min) + refresh token (7d)      │  │
│  │  6. Store SHA256-hashed refresh token in DB                     │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│                                                                        │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │                Device Authorization (RFC 8628)                   │  │
│  │                                                                 │  │
│  │  For CLI tools, IoT devices, and input-constrained clients      │  │
│  │                                                                 │  │
│  │  $ knecta login                                                 │  │
│  │  Please visit: https://knecta.example.com/device                │  │
│  │  Enter code: ABCD-1234                                          │  │
│  │  Waiting for authorization...                                   │  │
│  │  ✓ Authorized successfully!                                     │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│                                                                        │
│  Security Controls:                                                    │
│  ┌─────────────┐ ┌──────────────────┐ ┌──────────────────────────┐   │
│  │ Email       │ │ JWT + HttpOnly   │ │ AES-256-GCM Encryption   │   │
│  │ Allowlist   │ │ Refresh Cookie   │ │ (all stored credentials) │   │
│  │ (pre-auth)  │ │ + Token Rotation │ │                          │   │
│  └─────────────┘ └──────────────────┘ └──────────────────────────┘   │
└────────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **No passwords** — OAuth 2.0 with Google and Microsoft (OIDC)
- **Email allowlist** — Only pre-authorized email addresses can access the platform
- **Identity linking** — Same-email users across Google and Microsoft are linked (no duplicates)
- **Multi-tenant Azure AD** — Support single-tenant, any-org, or any-Microsoft-account
- **JWT with rotation** — 15-minute access tokens + 7-day refresh tokens with automatic rotation
- **Device auth flow** — RFC 8628 for CLI tools and IoT devices
- **Admin bootstrap** — `INITIAL_ADMIN_EMAIL` grants admin to the first matching login
- **Conditional activation** — Microsoft auth only appears when configured (no env vars = no button)

---

## 13. Role-Based Access Control (RBAC)

Three roles with granular permissions control access across every feature.

```
┌────────────────────────────────────────────────────────────────────┐
│                         RBAC Hierarchy                             │
│                                                                    │
│  ┌───────────────────────────────────────────────────────────┐    │
│  │                        ADMIN                               │    │
│  │                                                            │    │
│  │  Full access to all features                               │    │
│  │  + Manage users, allowlist, system settings                │    │
│  │  + Configure LLM providers                                 │    │
│  │  + View audit logs                                         │    │
│  │                                                            │    │
│  │  ┌────────────────────────────────────────────────────┐   │    │
│  │  │                   CONTRIBUTOR                       │   │    │
│  │  │                                                     │   │    │
│  │  │  Create and manage connections, models, ontologies  │   │    │
│  │  │  Use Data Agent · Import data · Export YAML         │   │    │
│  │  │                                                     │   │    │
│  │  │  ┌────────────────────────────────────────────┐    │   │    │
│  │  │  │                 VIEWER                      │    │   │    │
│  │  │  │                                             │    │   │    │
│  │  │  │  Read-only access to connections, models,   │    │   │    │
│  │  │  │  ontologies · Use Data Agent (read queries) │    │   │    │
│  │  │  │                                             │    │   │    │
│  │  │  └─────────────────────────────────────────────┘    │   │    │
│  │  └─────────────────────────────────────────────────────┘   │    │
│  └────────────────────────────────────────────────────────────┘    │
└────────────────────────────────────────────────────────────────────┘

Permission Matrix:
┌──────────────────────┬────────┬─────────────┬────────┐
│ Feature              │ Admin  │ Contributor │ Viewer │
├──────────────────────┼────────┼─────────────┼────────┤
│ Connections (CRUD)   │   ✅   │      ✅      │   👁   │
│ Semantic Models      │   ✅   │      ✅      │   👁   │
│ Ontologies           │   ✅   │      ✅      │   👁   │
│ Data Agent           │   ✅   │      ✅      │   ✅   │
│ Data Import          │   ✅   │      ✅      │   ❌   │
│ LLM Providers        │   ✅   │      ❌      │   ❌   │
│ System Settings      │   ✅   │      ❌      │   ❌   │
│ User Management      │   ✅   │      ❌      │   ❌   │
│ Allowlist            │   ✅   │      ❌      │   ❌   │
│ Audit Logs           │   ✅   │      ❌      │   ❌   │
│ User Settings        │   ✅   │      ✅      │   ✅   │
└──────────────────────┴────────┴─────────────┴────────┘
  ✅ = Full access   👁 = Read-only   ❌ = No access
```

---

## 14. Settings & Configuration

A flexible JSONB-based settings framework for both user-level preferences and system-level configuration.

```
┌──────────────────────────────────────────────────────────────────────┐
│                    Settings Architecture                             │
│                                                                      │
│  ┌────────────────────────────┐  ┌────────────────────────────────┐ │
│  │      User Settings         │  │       System Settings          │ │
│  │      (per user)            │  │       (global, admin only)     │ │
│  │                            │  │                                │ │
│  │  ┌─────────────────────┐  │  │  ┌──────────────────────────┐ │ │
│  │  │ Theme               │  │  │  │ Feature Flags            │ │ │
│  │  │  • light / dark     │  │  │  │  • enableDataImport      │ │ │
│  │  └─────────────────────┘  │  │  │  • enableCloudStorage    │ │ │
│  │  ┌─────────────────────┐  │  │  └──────────────────────────┘ │ │
│  │  │ Profile             │  │  │  ┌──────────────────────────┐ │ │
│  │  │  • displayName      │  │  │  │ UI Overrides             │ │ │
│  │  │  • profileImageUrl  │  │  │  │  • appName               │ │ │
│  │  └─────────────────────┘  │  │  │  • logoUrl               │ │ │
│  │  ┌─────────────────────┐  │  │  └──────────────────────────┘ │ │
│  │  │ Default LLM         │  │  │  ┌──────────────────────────┐ │ │
│  │  │  • provider          │  │  │  │ Agent Configs            │ │ │
│  │  └─────────────────────┘  │  │  │  • dataAgent: temp, model│ │ │
│  │                            │  │  │  • semanticModel: ...    │ │ │
│  │  Stored as JSONB           │  │  └──────────────────────────┘ │ │
│  │  Version-based concurrency │  │                                │ │
│  │  Auto-syncs display_name   │  │  Stored as JSONB               │ │
│  └────────────────────────────┘  │  Audit-logged on every change  │ │
│                                  │  Version-based concurrency     │ │
│                                  └────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **User preferences** — Theme (light/dark), profile picture, default LLM provider
- **System configuration** — Feature flags, UI branding, agent tuning — all without redeployment
- **Optimistic concurrency** — Version-based conflict detection prevents lost updates (409 on conflict)
- **Deep partial updates** — PATCH endpoints support nested object merging (change one field, not the whole object)
- **Audit trail** — Every system settings change is logged with before/after values
- **Schema evolution** — JSONB storage means new settings can be added without database migrations
- **Display name sync** — Changing `profile.displayName` in settings automatically updates the `users` table

---

## 15. Notification System

A unified, extensible notification framework for long-running tasks with browser notifications and pluggable channels.

```
┌────────────────────────────────────────────────────────────────────┐
│                   Notification Flow                                │
│                                                                    │
│   Long-Running Task (e.g. Semantic Model generation)               │
│        │                                                           │
│        │  SSE event: 'run_complete' or 'run_error'                │
│        │                                                           │
│        ▼                                                           │
│   ┌──────────────────────────────────────────────────────────┐    │
│   │  NotificationService (channel registry + dispatch)        │    │
│   │                                                           │    │
│   │  Dispatches to all registered channels                    │    │
│   │  Channel failures isolated (never blocks app)             │    │
│   └──────────────┬───────────────────────┬────────────────────┘    │
│                  │                       │                         │
│                  ▼                       ▼                         │
│   ┌──────────────────────┐  ┌────────────────────────────┐        │
│   │  Browser Channel     │  │  Future Channels           │        │
│   │                      │  │                            │        │
│   │  document.hidden?    │  │  📧 Email (stub)           │        │
│   │  Yes → OS notification│  │  📱 SMS   (stub)           │        │
│   │  No  → skip (user    │  │  💬 Slack  (planned)       │        │
│   │        already sees)  │  │                            │        │
│   │                      │  │  Each channel implements:  │        │
│   │  Click → focus tab   │  │  isAvailable()             │        │
│   │  + navigate to task  │  │  requestPermission()       │        │
│   └──────────────────────┘  │  send(notification)        │        │
│                              └────────────────────────────┘        │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Browser notifications** — Native OS notifications when your tab is in the background
- **Extensible channels** — Pluggable architecture (browser today, email/Slack/SMS tomorrow)
- **Error isolation** — A failing channel never breaks the main application flow
- **Per-user preferences** — Opt-in/opt-out per notification channel
- **Admin configuration** — System-wide channel enablement
- **Context-aware** — Only fires when the tab is hidden (no annoying duplicates)

---

## 16. Observability & Audit

Enterprise-grade observability with OpenTelemetry and comprehensive audit logging.

```
┌────────────────────────────────────────────────────────────────────┐
│                    Observability Stack                              │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                 OpenTelemetry SDK                             │  │
│  │                                                              │  │
│  │  ┌───────────┐   ┌──────────┐   ┌────────────────────────┐  │  │
│  │  │  Traces   │   │ Metrics  │   │  Structured Logs       │  │  │
│  │  │           │   │          │   │                        │  │  │
│  │  │ Req spans │   │ Counters │   │ JSON format            │  │  │
│  │  │ DB spans  │   │ Gauges   │   │ Correlation IDs        │  │  │
│  │  │ LLM spans │   │ Histos   │   │ Request context        │  │  │
│  │  └─────┬─────┘   └────┬─────┘   └──────────┬─────────────┘  │  │
│  │        └──────────────┼──────────────────────┘               │  │
│  │                       │                                      │  │
│  │                       ▼                                      │  │
│  │            OTel Collector → Uptrace / Grafana / etc.         │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                   Audit Logging                              │  │
│  │                                                              │  │
│  │  Every security-relevant action → audit_events table         │  │
│  │                                                              │  │
│  │  • User logins / logouts                                     │  │
│  │  • Connection create / update / delete                       │  │
│  │  • Allowlist add / remove                                    │  │
│  │  • Role changes                                              │  │
│  │  • System settings modifications                             │  │
│  │  • LLM provider configuration changes                       │  │
│  │                                                              │  │
│  │  Fields: action, actor, target, metadata, timestamp          │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                Token Usage Tracking                           │  │
│  │                                                              │  │
│  │  Per-chat token accounting for LLM cost visibility           │  │
│  │  • Input tokens · Output tokens · Total tokens               │  │
│  │  • Per-phase breakdown                                       │  │
│  │  • Per-provider tracking                                     │  │
│  └──────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────┘
```

### What It Enables

- **Distributed tracing** — End-to-end request traces across API, database, and LLM calls
- **Metrics collection** — Counters, gauges, and histograms for system health monitoring
- **Structured logging** — JSON-formatted logs with correlation IDs for easy filtering
- **Audit compliance** — Every security-relevant action recorded with actor, action, and metadata
- **LLM cost visibility** — Token usage tracking per chat, per phase, per provider
- **Infrastructure agnostic** — OTel Collector can export to Uptrace, Grafana, Datadog, or any OTLP backend

---

## Tech Stack Summary

| Layer | Technology |
|---|---|
| **Frontend** | React 18, TypeScript, Material UI 5, MUI X Charts, react-force-graph-2d |
| **Backend** | NestJS, Fastify, TypeScript, LangGraph, LangChain |
| **Database** | PostgreSQL 15 (Prisma ORM) |
| **Graph DB** | Neo4j 5 (graph storage + vector search) |
| **In-Process SQL** | DuckDB (cloud storage queries) |
| **AI / Agent** | LangGraph StateGraph, OpenAI / Anthropic / Azure OpenAI |
| **Auth** | Passport (Google OAuth, Azure AD OIDC), JWT |
| **Sandbox** | Docker-isolated Python (pandas, matplotlib, scipy) |
| **Infrastructure** | Docker Compose, Nginx, OpenTelemetry, S3 |
| **Protocol** | MCP (Model Context Protocol), OAuth 2.1, RFC 8628 |

---

*Built with ❤️ by the Knecta team.*
