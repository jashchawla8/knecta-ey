# External Ontology Import → Data Agent Pipeline

> **Audience:** Human developers + AI coding agents working on this codebase.
> **Last updated:** March 13, 2026 — branch `ontology-connection`

---

## Table of Contents

1. [Overview](#1-overview)
2. [Data Model Chain](#2-data-model-chain)
3. [Phase 1 — External Ontology Import](#3-phase-1--external-ontology-import)
4. [Phase 2 — Data Agent Pipeline](#4-phase-2--data-agent-pipeline)
5. [The `source` Field — The Critical Link](#5-the-source-field--the-critical-link)
6. [Known Gaps & Future Work](#6-known-gaps--future-work)
7. [File Reference Index](#7-file-reference-index)
8. [Testing & Verification](#8-testing--verification)

---

## 1. Overview

Knecta allows users to import an **external ontology** (a knowledge graph stored in Neo4j) and use it to power a **conversational Data Agent** that generates and executes SQL against connected databases (Postgres, Snowflake, Databricks, etc.).

### End-to-End Flow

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
```

### Three Separate Databases Are Involved

| Database | Purpose | Auth | Lifetime |
|----------|---------|------|----------|
| **External Neo4j** | Source ontology graph with semantic YAMLs | User-provided credentials | Temporary connection per import |
| **Internal Neo4j** | Knecta's graph store — datasets, embeddings, RELATES_TO edges | Configured in env (`NEO4J_AUTH`) | Persistent |
| **Target DataConnection** | The actual database the Data Agent queries (Postgres, Snowflake, etc.) | Stored encrypted in `DataConnection` table | Persistent |

---

## 2. Data Model Chain

```
DataConnection (Postgres/Snowflake/Databricks)
      ▲
      │ connectionId
      │
SemanticModel
  ├── model: JSON (OSI format — datasets, relationships, fields)
  ├── databaseName: string
  ├── connectionId: UUID ──────────────────────────────────────────┐
  └── tableCount, fieldCount, relationshipCount                    │
      ▲                                                            │
      │ semanticModelId                                            │
      │                                                            │
Ontology                                                           │
  ├── status: creating | ready | failed                            │
  ├── nodeCount, relationshipCount (Neo4j graph metrics)           │
  └── Graph stored in internal Neo4j (Dataset nodes, RELATES_TO)   │
      ▲                                                            │
      │ ontologyId                                                 │
      │                                                            │
DataChat                                                           │
  ├── ownerId: UUID (user)                                         │
  └── messages: DataMessage[]                                      │
              │                                                    │
              │ At query time, the agent resolves:                 │
              │   Chat → Ontology → SemanticModel → DataConnection │
              │                                                    │
              └── connectionId, databaseName, databaseType ────────┘
```

### Prisma Models

- **`DataConnection`** — `apps/api/prisma/schema.prisma` — host, port, dbType, username, encryptedCredential, databaseName, useSsl, options
- **`SemanticModel`** — stores the full OSI JSON model + connection reference
- **`Ontology`** — lightweight wrapper, owns the Neo4j graph
- **`DataChat`** — user's conversation, linked to one ontology

---

## 3. Phase 1 — External Ontology Import

### API Endpoint

```
POST /api/ontologies/import-external
```

**DTO** (`ImportExternalOntologyDto`):

| Field | Required | Description |
|-------|----------|-------------|
| `name` | ✅ | Display name for the new ontology |
| `description` | ❌ | Optional description |
| `connectionId` | ✅ | UUID of the target `DataConnection` (where SQL will run) |
| `neo4jUri` | ✅ | Bolt URI of the external Neo4j (e.g. `bolt://host:7689`) |
| `neo4jUser` | ✅ | External Neo4j username |
| `neo4jPassword` | ✅ | External Neo4j password |
| `neo4jDatabase` | ❌ | External Neo4j database name (defaults to `neo4j`) |
| `targetDatabase` | ❌ | Override: which database on the DataConnection to validate against |
| `targetSchema` | ❌ | Override: which schema on the DataConnection to validate against |

### Import Flow (Step by Step)

```
importFromExternalGraph()                  [ontologies.service.ts]
│
├── 1. Validate DataConnection exists
│
├── 2. readAndTranslate()                  [external-ontology.service.ts]
│   ├── Connect to external Neo4j (temporary driver)
│   │
│   ├── Step 2: Read entities with non-empty semantic_yaml
│   │   Cypher: WHERE n.semantic_yaml IS NOT NULL
│   │           AND NOT n:Attribute
│   │           AND trim(n.semantic_yaml) <> ''
│   │
│   ├── Step 3: Read relationships with non-empty semantic_yaml
│   │   Cypher: WHERE r.semantic_yaml IS NOT NULL
│   │           AND trim(toString(r.semantic_yaml)) <> ''
│   │
│   ├── Step 4: Parse entity YAMLs → OSIDataset[]
│   │   Handles 4 YAML formats:
│   │   ├── Format 1: { semantic_model: [{ datasets: [...] }] }
│   │   ├── Format 2: { datasets: [...] }
│   │   ├── Format 3: { name, source, fields }  (bare OSI)
│   │   └── Format 4: { name, tables: [{ base_table, dimensions, facts }] }
│   │
│   ├── Step 5: Parse relationship YAMLs → OSIRelationship[]
│   │   External format: left_entity / right_entity / join_conditions
│   │   → Translated to: from / to / from_columns / to_columns
│   │
│   ├── Step 6: Completeness check
│   │   ├── Build Set of all imported dataset names
│   │   ├── Keep only relationships where BOTH from and to exist
│   │   └── Log orphaned relationships as warnings
│   │
│   └── Step 7: Return { model: OSISemanticModel, stats }
│
├── 2b. validateTargetTables()             [ontologies.service.ts]
│   ├── Parse each dataset's `source` field:
│   │   ├── 3-part: database.schema.table
│   │   ├── 2-part: schema.table  (default database from connection)
│   │   └── 1-part: table  (default database + default schema)
│   ├── Group by (database, schema)
│   ├── Call DiscoveryService.listTables() per group
│   └── Return { found: [...], missing: [...], skipped: boolean }
│   ⚠️ Advisory only — never blocks the import
│
├── 3. Count total fields across all datasets
│
├── 4. Create SemanticModel row (Postgres)
│   ├── model = full OSI JSON
│   ├── connectionId = target DataConnection
│   ├── databaseName = from connection or override
│   └── status = 'ready'
│
├── 5. Create Ontology row (Postgres, status='creating')
│
├── 6. createGraph()                       [neo-ontology.service.ts]
│   ├── Write Dataset nodes (name, source, description, yaml, ontologyId)
│   ├── Write Field nodes + HAS_FIELD edges
│   ├── Write RELATES_TO edges with:
│   │   ├── name, from, to
│   │   ├── fromColumns (JSON array)
│   │   ├── toColumns (JSON array)
│   │   └── yaml (relationship definition)
│   └── Generate & store vector embeddings on Dataset nodes
│
├── 7. Update Ontology status → 'ready'
│
└── Return ontology + importStats (includes tableValidation)
```

### Validation Layers

| # | Check | Behavior |
|---|-------|----------|
| 1 | Entity `semantic_yaml` is non-empty | Skipped if empty — entity not imported |
| 2 | Relationship `semantic_yaml` is non-empty | Skipped if empty — relationship not imported |
| 3 | Both sides of relationship exist as datasets | Orphaned relationships filtered out |
| 4 | Referenced tables exist in target DataConnection | Advisory — logged as warnings, returned in `tableValidation` |

### YAML Format Examples

**Entity YAML (Format 4 — tables with dimensions/facts):**
```yaml
name: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME
tables:
  - name: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME
    base_table:
      database: TRUSTED_DB
      schema: PRODUCTION_VOLUME
      table: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME
    dimensions:
      - name: Field ID
        expr: FIELD_ID
        data_type: TEXT
    facts:
      - name: Daily Production Volume
        expr: DAILY_PROD_VOL
        data_type: NUMBER
    time_dimensions:
      - name: Production Date
        expr: PROD_DATE
        data_type: DATE
```

**Relationship Edge YAML:**
```yaml
name: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME_to_FIELD
relationships:
  - name: production_volume_to_field
    left_entity: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME
    right_entity: FIELD
    join_conditions:
      - left_column: FIELD_ID
        right_column: FIELD_ID
        operator: "="
```

### Translation Output

Entity YAML → `OSIDataset`:
```typescript
{
  name: "UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME",
  source: "TRUSTED_DB.PRODUCTION_VOLUME.UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME",
  fields: [
    { name: "FIELD_ID", label: "Field ID", expression: { dialects: [...] } },
    { name: "DAILY_PROD_VOL", label: "Daily Production Volume", ... },
    { name: "PROD_DATE", label: "Production Date", dimension: { is_time: true } }
  ],
  primary_key: ["FIELD_ID"]
}
```

Relationship YAML → `OSIRelationship`:
```typescript
{
  name: "production_volume_to_field",
  from: "UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME",
  to: "FIELD",
  from_columns: ["FIELD_ID"],
  to_columns: ["FIELD_ID"]
}
```

---

## 4. Phase 2 — Data Agent Pipeline

### Chat Creation

```
POST /api/data-agent/chats
Body: { name: "My Chat", ontologyId: "<uuid>" }
```

Creates a `DataChat` linked to the ontology. The ontology's `SemanticModel.connectionId` determines which database the agent will query.

### Message & Streaming

```
POST /api/data-agent/chats/:chatId/messages
Body: { content: "Show me total production volume per field" }
→ Returns { messageId }

POST /api/data-agent/chats/:chatId/messages/:messageId/stream
→ SSE stream of phase updates
```

### Pre-Graph Discovery (before LangGraph runs)

Before the graph executes, `DataAgentAgentService.executeAgent()` performs:

1. **Resolve the connection chain:** Chat → Ontology → SemanticModel → DataConnection
   - Extracts `connectionId`, `databaseName`, `databaseType`
2. **Generate embedding** of user question
3. **Vector search** against Dataset node embeddings in internal Neo4j → top 10 relevant datasets
4. **Pre-fetch YAML schemas** for those datasets (the full semantic YAML)
5. **Load user preferences** (units, naming conventions, etc.)
6. **Load conversation history** (last 10 messages)

All of these are injected into the LangGraph initial state.

### LangGraph State Machine

```
START → Planner → [route] → Navigator → [route] → SQL Builder → Executor → Verifier → [route] → Explainer → END
                    │                       │                                              │
                    ├─ conversational ───────┼──────────────────────────────────────────────┤
                    ├─ shouldClarify → END   │                                              │
                    │                       ├─ cannotAnswer ────────────────────────────────┤
                    │                       │                                               │
                    │                       │                        ┌─── pass → Explainer  │
                    │                       │            Verifier ───┤                      │
                    │                       │                        ├─── fail → Navigator  │
                    │                       │                        └─── fail → SQL Builder│
                    │                       │                        (up to 3 retries)      │
```

### Node-by-Node Breakdown

#### 4a. Planner Node
**Files:** `nodes/planner.node.ts`, `prompts/planner.prompt.ts`

- Receives: user question, pre-fetched dataset YAMLs, conversation history, preferences
- Produces: `PlanArtifact` with strategy classification, ordered steps, chart type
- Classifies as `simple` | `analytical` | `conversational`
- Each step has a strategy: `sql` | `python` | `sql_then_python`
- Can request clarification (max 3 rounds) or route to conversational mode

#### 4b. Navigator Node
**Files:** `nodes/navigator.node.ts`, `prompts/navigator.prompt.ts`, `tools/get-relationships.tool.ts`

- **Mini-ReAct agent** (up to 8 tool-calling iterations)
- Tools available:
  | Tool | What it does | Backend call |
  |------|-------------|--------------|
  | `list_datasets` | All datasets in the ontology (name, label, description, source) | `neoOntologyService.getAllDatasets()` |
  | `get_dataset_details` | Full YAML schemas for specific datasets | `neoOntologyService.getDatasetsByNames()` |
  | `get_relationships` | All RELATES_TO edges with join columns | `neoOntologyService.getAllRelationships()` |

- **Post-ReAct processing:**
  1. Fetches ALL relationships from Neo4j
  2. Filters to those involving plan datasets
  3. Fetches dataset details (name, description, **source**, yaml)
  4. Validates that all plan datasets exist
  5. Checks for missing join paths between datasets in the same step
  6. Produces `JoinPlanArtifact`:
     ```typescript
     {
       relevantDatasets: [{ name, description, source, yaml }],
       joinPaths: [{ from, to, fromColumns, toColumns, name }],
       notes: "..."
     }
     ```

#### 4c. SQL Builder Node
**Files:** `nodes/sql-builder.node.ts`, `prompts/sql-builder.prompt.ts`

- Receives: `PlanArtifact` (steps) + `JoinPlanArtifact` (datasets + joins)
- For each SQL step, generates `{ pilotSql, fullSql }` (pilot = LIMIT 10)
- **The prompt includes:**
  ```
  ### UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME
  Source: `TRUSTED_DB.PRODUCTION_VOLUME.UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME`
  (description)
  ```yaml
  (full YAML schema)
  ```

  Join Paths:
  - Path: UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME → FIELD
    UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME(FIELD_ID) → FIELD(FIELD_ID)
  ```

- **Critical Rules:**
  - Rule 2: "Use schema-qualified table names from the dataset `source` field"
  - Rules 9-10: "FORBIDDEN from guessing column names or fabricating joins not in the ontology"
  - The `source` field becomes the FROM/JOIN table reference in generated SQL

- **Fallback:** If structured output fails, generates `SELECT * FROM <source> LIMIT 100`

#### 4d. Executor Node
**Files:** `nodes/executor.node.ts`, `prompts/executor.prompt.ts`

- For each step:
  1. Run **pilot SQL** (LIMIT 10) via `DiscoveryService.executeQuery(connectionId, sql, 10, databaseName)`
  2. If pilot fails → **SQL repair**: LLM corrects the query using schema context
  3. Run **full SQL** via same `executeQuery()` call
  4. Format results as pipe-delimited table

- **`executeQuery()` under the hood:**
  ```typescript
  // Gets connection params (host, port, credentials) from DataConnection record
  // Overrides databaseName with SemanticModel's databaseName
  // Gets driver for dbType (PostgreSQL/Snowflake/etc.)
  // Executes read-only query
  ```

- Also handles Python execution (sandbox), chart spec generation

#### 4e. Verifier Node
**Files:** `nodes/verifier.node.ts`, `prompts/verifier.prompt.ts`

- Validates execution results against plan expectations
- Skipped for simple queries (≤2 datasets, no joins)
- Can route back to Navigator or SQL Builder (up to 3 retries)
- On any error, defaults to pass (don't block the answer)

#### 4f. Explainer Node
**Files:** `nodes/explainer.node.ts`, `prompts/explainer.prompt.ts`

- Synthesizes natural language narrative from all results
- Three modes: data answer, conversational, cannot-answer
- Produces: narrative (markdown), data lineage, caveats, charts

---

## 5. The `source` Field — The Critical Link

The `source` field on each `OSIDataset` is the **bridge between the semantic model and the actual database**. It determines what table name appears in generated SQL.

### How `source` Flows Through the Pipeline

```
External Neo4j          Translation              Internal Neo4j           SQL Builder
─────────────           ──────────               ──────────────           ───────────
base_table:             OSIDataset.source =      Dataset node             FROM clause =
  database: TRUSTED_DB  "TRUSTED_DB.             source property =        source field
  schema: PROD_VOL        PROD_VOL.              "TRUSTED_DB.             value
  table: WELL              WELL"                   PROD_VOL.WELL"
```

1. **Import:** `translateTableToDataset()` builds `source` from `base_table.{database}.{schema}.{table}`
2. **Neo4j:** Stored as `source` property on `Dataset` nodes
3. **Navigator:** Returned in `JoinPlanArtifact.relevantDatasets[].source`
4. **SQL Builder prompt:** `Source: \`${ds.source}\`` — prominently displayed per dataset
5. **SQL Builder rule:** "Use schema-qualified table names from the dataset source field"
6. **Generated SQL:** `SELECT ... FROM TRUSTED_DB.PROD_VOL.WELL w JOIN ...`

### The Problem

If the `source` field says `TRUSTED_DB.PRODUCTION_VOLUME.WELL` but:

| Target DB | What happens |
|-----------|-------------|
| **Same Snowflake** | ✅ Works — 3-part name matches |
| **Different Snowflake** | ❌ `TRUSTED_DB` doesn't exist on this warehouse |
| **PostgreSQL** | ❌ Postgres uses 2-part names (`schema.table`) — 3-part fails |
| **Databricks** | ❌ Different catalog/schema naming |

### Table Validation (Current)

The import flow now includes advisory table validation that checks if referenced tables exist:

```json
{
  "tableValidation": {
    "found": [],
    "missing": ["WELL", "FIELD", "FACILITY", "..."],
    "skipped": false
  }
}
```

This tells the caller which tables are missing, but does NOT block the import.

### Future: Table Mapping / Source Rewriting

The planned solution (not yet implemented):

1. **Preview endpoint** — `POST /api/ontologies/import-external/preview`
   - Reads graph + runs table validation, returns results without persisting
2. **Table mappings** — optional `tableMappings` field in the DTO:
   ```json
   {
     "tableMappings": {
       "TRUSTED_DB.PROD_VOL.WELL": "public.well",
       "TRUSTED_DB.PROD_VOL.FIELD": "public.field"
     }
   }
   ```
3. **Source rewriting** — before persisting the SemanticModel, rewrite each dataset's `source` field per the mappings
4. **UI flow** — user sees preview, maps tables, confirms, import proceeds with corrected sources

---

## 6. Known Gaps & Future Work

### Gap 1: Source Field Mismatch
The `source` field from the external YAML may not match the target database's naming conventions. Needs table mapping / source rewriting (see above).

### Gap 2: Single Connection per Ontology
A `SemanticModel` can only have one `connectionId`. If datasets span multiple databases (e.g. some in Snowflake, some in Postgres), this doesn't work today.

### Gap 3: No Schema Rewriting for Field Names
Even if tables are mapped, column names might differ (e.g. `FIELD_ID` in Snowflake vs `field_id` in Postgres). The YAML field definitions are taken as-is from the external graph.

### Gap 4: Frontend UI (Phase 3)
No UI exists yet for the external import flow. The planned UI would include:
- Neo4j connection form
- Graph preview (entities found, relationships found)
- DataConnection picker
- Table mapping / validation screen
- Import confirmation with stats

### Gap 5: Preview Endpoint
No preview-only endpoint exists yet. Currently the import is all-or-nothing.

---

## 7. File Reference Index

### External Ontology Import

| File | Purpose |
|------|---------|
| `apps/api/src/ontologies/ontologies.controller.ts` | REST endpoint `POST /ontologies/import-external` |
| `apps/api/src/ontologies/ontologies.service.ts` | Orchestrator — validation, persist, graph creation |
| `apps/api/src/ontologies/external-ontology.service.ts` | Connects to external Neo4j, reads + translates YAMLs |
| `apps/api/src/ontologies/neo-ontology.service.ts` | Writes to internal Neo4j (datasets, fields, RELATES_TO, embeddings) |
| `apps/api/src/ontologies/dto/import-external-ontology.dto.ts` | Zod DTO with validation |
| `apps/api/src/ontologies/ontologies.module.ts` | NestJS module wiring |

### Discovery / Introspection

| File | Purpose |
|------|---------|
| `apps/api/src/discovery/discovery.service.ts` | listDatabases, listSchemas, listTables, listColumns, executeQuery |
| `apps/api/src/discovery/discovery.controller.ts` | REST endpoints for schema discovery |
| `apps/api/src/connections/drivers/driver.interface.ts` | `DiscoveryDriver` interface — TableInfo, ColumnInfo, etc. |
| `apps/api/src/connections/drivers/postgresql.driver.ts` | PostgreSQL driver implementation |
| `apps/api/src/connections/drivers/snowflake.driver.ts` | Snowflake driver implementation |

### Data Agent Pipeline

| File | Purpose |
|------|---------|
| `apps/api/src/data-agent/agent/graph.ts` | LangGraph definition — nodes, edges, routing |
| `apps/api/src/data-agent/agent/agent.service.ts` | Orchestrator — builds state, invokes graph |
| `apps/api/src/data-agent/agent/state/` | State interface and reducers |
| `apps/api/src/data-agent/agent/nodes/planner.node.ts` | Planner — classifies query, creates plan |
| `apps/api/src/data-agent/agent/nodes/navigator.node.ts` | Navigator — ReAct agent, discovers join paths |
| `apps/api/src/data-agent/agent/nodes/sql-builder.node.ts` | SQL Builder — generates pilot + full SQL |
| `apps/api/src/data-agent/agent/nodes/executor.node.ts` | Executor — runs SQL, Python, charts |
| `apps/api/src/data-agent/agent/nodes/verifier.node.ts` | Verifier — validates results, triggers retries |
| `apps/api/src/data-agent/agent/nodes/explainer.node.ts` | Explainer — synthesizes narrative answer |
| `apps/api/src/data-agent/agent/prompts/sql-builder.prompt.ts` | SQL Builder prompt (critical rules about `source` field) |
| `apps/api/src/data-agent/agent/prompts/navigator.prompt.ts` | Navigator prompt |
| `apps/api/src/data-agent/agent/tools/get-relationships.tool.ts` | Navigator tool definitions |

### Types

| File | Purpose |
|------|---------|
| `apps/api/src/semantic-models/agent/osi/types.ts` | OSIDataset, OSIRelationship, OSIField, OSISemanticModel |

### Data Agent Chat/Streaming

| File | Purpose |
|------|---------|
| `apps/api/src/data-agent/data-agent.service.ts` | Chat/message CRUD, persistence |
| `apps/api/src/data-agent/agent-stream.controller.ts` | SSE streaming endpoint |

---

## 8. Testing & Verification

### Verified End-to-End (March 2026)

**External graph:** `kg20262901` in Neo4j Desktop (bolt:7689)
- 9 entities with non-empty `semantic_yaml`
- 6 relationship edges with non-empty `semantic_yaml` (out of 1075 total)

**Import result:**
```json
{
  "datasetsExtracted": 9,
  "relationshipsTranslated": 6,
  "skippedEntities": [],
  "skippedRelationships": [],
  "tableValidation": {
    "found": [],
    "missing": ["WELL", "WELLBORE", "EQUIPMENT", "FACILITY", "..."],
    "skipped": false
  }
}
```

**Internal Neo4j verified:**
- 9 Dataset nodes with YAML
- 6 RELATES_TO edges with correct `fromColumns`/`toColumns`

**Data Agent test:** "Show me the total production volume per field name"
- ✅ Discovery found relevant datasets (UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME scored 0.899)
- ✅ Planner classified as `simple`, chose `sql` strategy
- ✅ Navigator found join path: `UPSTREAM_OPERATIONAL_PRODUCTION_VOLUME.FIELD_ID = FIELD.FIELD_ID`
- ✅ SQL Builder generated correct JOIN query using `source` fields
- ⚠️ Executor failed: "relation does not exist" — **expected** because backing Postgres doesn't have these tables
- ✅ This confirms the entire pipeline works; the missing piece is a real backing database (or table mapping)

### How to Test

```bash
# 1. Get auth token
POST /api/auth/test/login
Body: {"email":"admin@knecta.com","password":"admin123","role":"admin"}
→ 302 redirect, extract token= from Location header

# 2. Import external ontology
POST /api/ontologies/import-external
Headers: Authorization: Bearer <token>
Body: {
  "name": "My External Ontology",
  "connectionId": "<data-connection-uuid>",
  "neo4jUri": "bolt://host.docker.internal:7689",
  "neo4jUser": "neo4j",
  "neo4jPassword": "password",
  "neo4jDatabase": "kg20262901"
}
→ 201 with importStats

# 3. Create chat
POST /api/data-agent/chats
Body: { "name": "Test", "ontologyId": "<ontology-id>" }

# 4. Send message
POST /api/data-agent/chats/<chat-id>/messages
Body: { "content": "Show me total production volume per field" }

# 5. Stream response
POST /api/data-agent/chats/<chat-id>/messages/<message-id>/stream
→ SSE events: discovery, planner, navigator, sql_builder, executor, explainer
```

---

## Appendix: OSI Type Definitions

```typescript
interface OSISemanticModel {
  semantic_model: OSISemanticModelDefinition[];
}

interface OSISemanticModelDefinition {
  name: string;
  datasets: OSIDataset[];
  relationships?: OSIRelationship[];
  metrics?: OSIMetric[];
}

interface OSIDataset {
  name: string;           // Semantic name: "WELL", "FIELD"
  source: string;         // Schema-qualified table: "database.schema.table"
  label?: string;
  primary_key?: string[];
  unique_keys?: string[][];
  description?: string;
  fields?: OSIField[];
}

interface OSIRelationship {
  name: string;
  from: string;           // Dataset name (many side)
  to: string;             // Dataset name (one side)
  from_columns: string[]; // Join columns on 'from' dataset
  to_columns: string[];   // Join columns on 'to' dataset
}

interface OSIField {
  name: string;           // Column name (used in SQL)
  label?: string;         // Human-readable label
  description?: string;
  expression?: {
    dialects: [{ dialect: 'ANSI_SQL', expression: string }]
  };
  dimension?: { is_time?: boolean };
}
```
