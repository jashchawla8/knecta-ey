# OGC Ontology Platform Functional Perspective

**Version:** 1.1  
**Date:** April 6, 2026  
**Purpose:** Product/functional reference for how the OGC Ontology Platform operates today and evolves toward its target-state vision.

---

## 1) Why the OGC Ontology Platform Exists

The OGC Ontology Platform is built to make enterprise data and enterprise knowledge askable, trustworthy, and reusable across interfaces.

At a functional level, this is not “just text-to-SQL.” It is an ontology-first intelligence platform where:

1. Data connections are securely onboarded and validated.
2. Semantic models are generated and standardized with an OSI-compatible layer.
3. Ontologies convert structure and meaning into a navigable graph context.
4. A proprietary multi-agent orchestration layer produces clear answers with evidence.
5. External agents and AI interfaces use the same capability through MCP.

The platform serves two primary groups:

- **Group A: Human users** (analysts, operators, domain experts, executives) who need clarity, confidence, and traceability when chatting with data.
- **Group B: AI agents/interfaces** (ChatGPT, Claude, Cursor, internal copilots, orchestration agents) that connect through MCP and programmatically leverage ontology context and orchestration.

---

## 2) North-Star Functional Outcomes

The OGC Ontology Platform is successful when users and AI clients can:

- Ask a business question in natural language.
- Receive an answer that is correct, explainable, and auditable.
- Understand exactly where the answer came from (datasets, joins, filters, time windows, and grain).
- Reuse ontologies, OSI YAML contracts, and context across interfaces.
- Operate in either full UI mode or MCP mode with consistent analytical quality.

---

## 3) Functional Journey (Current State + Target State)

## 3.1 Current State: Bottom-Up Ontology Creation

**Flow:** Connect data sources → Discover schema → Generate semantic model (OSI) → Build ontology graph → Ask questions.

Users should be able to:
- Create/test data connections.
- Generate semantic models from selected schemas/tables.
- Build ontology graphs from ready semantic models.
- Ask analytical questions and receive verified, traceable answers.

## 3.2 Target State: Top-Down + Bottom-Up Convergence

**Future flow:** Ingest business knowledge first (documents, emails, SOPs, PDFs, unstructured artifacts) → Create ontology with human-in-the-loop approvals → Map ontology concepts to connected data sources → Ask questions with business-context-first grounding.

Users should be able to:
- Seed ontology structure from unstructured knowledge.
- Review and approve proposed nodes, attributes, and edges before activation.
- Bind approved ontology elements to physical data assets from connections.
- Query with both business semantic context and live data evidence.

This convergence is the final platform feature direction: **knowledge-first ontology engineering plus data-grounded execution.**

---

## 4) Functional Pillars

## 4.1 Connections as the Secure Foundation

Connections are trust boundaries.

Functional expectations:
- Secure credential handling and auditability.
- Connection testing before model/ontology workflows.
- RBAC-controlled management and usage.
- Source onboarding without changing core user experience.

## 4.2 Semantic Models + OSI YAML as the Semantic Contract

Semantic models are the normalized contract above raw source schemas.

Functional expectations:
- Standardized field/type/expression definitions.
- OSI YAML export as portable contract.
- Stable query behavior from governed semantic definitions.

## 4.3 Ontologies as the Core Context Engine

Ontologies provide contextualization, not just mapping.

Functional expectations:
- Graph-based representation of concepts, relationships, and data meaning.
- Visual inspectability and governance of semantic structures.
- Reusable context for human chat, machine chat, and automation pipelines.

## 4.4 Embeddings as Retrieval Amplifier

Embeddings of descriptions and semantic artifacts improve contextual retrieval and relevance.

Functional expectations:
- Semantic similarity search across ontology/dataset descriptions.
- Better dataset and concept discovery for agent planning.
- Stronger grounding for query generation and explanation quality.

## 4.5 Proprietary Orchestration Layer as Trust Multiplier

The orchestration layer is the product differentiator for answer quality and visibility.

Functional expectations:
- Multi-agent role separation (Planner, Navigator, SQL Builder, Executor, Verifier, Explainer).
- Mandatory verification and revision loops.
- Explicit phase-level traceability of how answers are produced.

---

## 5) Chat Agent Functional Perspective (Current + Upcoming)

## 5.1 Current Chat Capability

The platform chat agent should:
- Decompose complex questions into executable steps.
- Navigate ontology context to identify required datasets and joins.
- Generate and execute constrained SQL.
- Verify outputs before final answer.
- Return narrative + charts + lineage.

## 5.2 Upcoming Capability: Multi-Ontology Inference

Planned feature: the chat agent infers and orchestrates across **multiple ontologies** in a single question path.

Functional expectations:
- Detect when one ontology is insufficient.
- Route sub-questions across multiple ontology scopes.
- Reconcile concept overlaps/conflicts with explicit confidence and caveats.
- Produce unified final response with per-ontology lineage segments.

This capability expands the platform from “single ontology conversational analytics” to “cross-ontology reasoning and synthesis.”

## 5.3 Best-Version Data Chat Definition

The best version of chat with data must be:
- **Accurate by construction** (ontology + OSI constraints)
- **Safe under ambiguity** (clarification-first behavior)
- **Transparent** (phase artifacts + lineage)
- **Verified** (quality gate before answer)
- **Actionable** (business narrative + machine-readable outputs)

---

## 6) Human-in-the-Loop Ontology Engineering (Future Core Feature)

This is a strategic feature direction and should be reflected as planned platform capability.

## 6.1 Knowledge-First Ontology Build

Input corpus may include:
- SOPs
- emails
- policy documents
- PDFs
- operational notes
- other unstructured business knowledge

Agentic extraction should propose:
- candidate ontology nodes (entities/concepts)
- candidate attributes/properties
- candidate edges/relationships

## 6.2 Human Approval Workflow

Before ontology publication, a human reviewer should:
- accept/reject/edit proposed nodes
- accept/reject/edit proposed attributes
- accept/reject/edit proposed edges
- approve ontology version promotion

## 6.3 Data Binding Phase

After ontology approval:
- map ontology concepts to connected source datasets/fields
- validate mapping quality and coverage
- activate for query-time orchestration

This makes ontology governance explicit and keeps business meaning under human control while still using AI acceleration.

---

## 7) Data-Source-Agnostic Functional Strategy

Long-term objective: one coherent ontology-driven experience regardless of source system.

How this is achieved:
- Source-specific adapters at connection/discovery layer
- Unified OSI semantic contract above sources
- Ontology graph abstraction for contextual navigation
- Orchestration layer consuming semantic abstractions, not vendor-specific quirks

Outcome:
- As connectors expand, user experience remains stable: define context, map data, ask confidently.

---

## 8) Operating Modes: Full Platform UI vs MCP Server

The OGC Ontology Platform is intentionally dual-mode.

## 8.1 Full Platform Mode (UI + Data Agent)

Provides end-to-end product experience:
- connections
- semantic modeling
- ontology management
- conversational analytics
- lineage/verification visibility

## 8.2 MCP Server Mode

Provides protocol-native capability for external AI systems:
- OAuth-secured machine access
- ontology/dataset resource discovery
- `ask_question` tool for orchestrated analytics
- structured outputs for downstream agent workflows

Result: the same ontology + orchestration power can be consumed either directly by users in UI or indirectly by any MCP-compliant assistant.

---

## 9) Functional Capabilities by Domain

## 9.1 Connections Domain

- Create/edit/delete/test data connections.
- Permission-gated connection lifecycle.
- Secure credential handling and storage.
- Connection health and readiness feedback.

## 9.2 Semantic Models Domain

- Guided generation from selected source scope.
- AI-assisted relationship and metric inference.
- OSI-compatible persistence and YAML export.
- Reusable semantic contract for orchestration.

## 9.3 Ontology Domain

- Generate ontology from ready semantic model (current).
- Build ontology from unstructured business knowledge with human approval (future).
- Visual graph exploration and node inspection.
- Ontology versioning/governance workflows.

## 9.4 Data Agent Domain

- Multi-phase analytical orchestration.
- Clarification and verification controls.
- Full lineage and answer traceability.
- Cross-ontology inference orchestration (future).

## 9.5 MCP Domain

- OAuth-based machine authorization with scopes.
- Resource discovery for ontologies and datasets.
- Tool-based querying through `ask_question`.
- Session isolation and structured response contracts.

---

## 10) Strategic Positioning Summary

The OGC Ontology Platform is an **ontology-first contextual intelligence platform** built on:

- ontologies as the contextualization backbone,
- OSI YAML semantic contracts,
- embeddings for relevance and retrieval,
- and a proprietary orchestration layer that provides full visibility into how answers are produced.

For humans, this means high-clarity and high-confidence data chat with traceability.
For AI systems, this means a secure MCP-accessible ontology and orchestration backbone that can power any chat model or agent interface.

That is the core functional identity and end-state direction of the OGC Ontology Platform.