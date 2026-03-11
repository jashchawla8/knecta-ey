# Knecta — Architecture Diagram Prompt

> Paste this into a diagramming tool (Eraser.io, Mermaid, etc.) to generate a high-level architecture diagram.

---

## What to draw

Knecta lets users ask questions about their data in plain English. An AI agent uses a knowledge graph to find the right tables, write SQL, run it, verify the results, and explain the answer.

---

## Boxes (keep it to these 8)

1. **Users** — Web browser or AI clients (Claude, ChatGPT, Cursor)
2. **Reverse Proxy** — Routes traffic to frontend or backend
3. **Web App** — React frontend
4. **API Server** — Backend (auth, connections, agent orchestration)
5. **Data Agent** — 6-phase AI pipeline: Plan → Navigate → Build SQL → Execute → Verify → Explain
6. **App Database** — Stores users, chats, semantic models
7. **Knowledge Graph** — Ontology of datasets and relationships (used for join-path discovery)
8. **User's Databases** — External databases the user has connected (the data source being queried)

Also show on the side:
- **LLM Provider** — External AI model (powers the agent)
- **Python Sandbox** — Isolated container for result verification & charts

---

## Connections

- Users → Reverse Proxy → Web App (UI)
- Users → Reverse Proxy → API Server (API calls)
- API Server → App Database
- API Server → Knowledge Graph
- Data Agent (inside API Server) → LLM Provider
- Data Agent → User's Databases (runs SQL)
- Data Agent → Python Sandbox (verification)

---

## Style

- Top-to-bottom flow
- ~10 boxes, no more
- Blue = Knecta components, Green = data stores, Orange = external systems
