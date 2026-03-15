import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// ─── Shared Neo4j connection fields ────────────────────────────────
const neo4jConnectionFields = {
  /** External Neo4j bolt URI (e.g. bolt://localhost:7687) */
  neo4jUri: z.string().min(1).max(500),

  /** External Neo4j username */
  neo4jUser: z.string().min(1).max(255),

  /** External Neo4j password */
  neo4jPassword: z.string().min(1).max(500),

  /** Optional Neo4j database name (defaults to 'neo4j') */
  neo4jDatabase: z.string().max(255).optional(),
};

// ─── Preview DTO ───────────────────────────────────────────────────
export const previewExternalOntologySchema = z.object({
  ...neo4jConnectionFields,

  /** Optional DataConnection ID — if provided, runs table validation */
  connectionId: z.string().uuid().optional(),

  /** Database name on the target DataConnection to validate tables against */
  targetDatabase: z.string().max(255).optional(),

  /** Schema name on the target DataConnection to validate tables against */
  targetSchema: z.string().max(255).optional(),
});

export class PreviewExternalOntologyDto extends createZodDto(previewExternalOntologySchema) {}

// ─── Import DTO ────────────────────────────────────────────────────
export const importExternalOntologySchema = z.object({
  /** Name for the new ontology */
  name: z.string().min(1).max(255),

  /** Optional description */
  description: z.string().max(1000).optional(),

  /** Existing DataConnection ID that this ontology will query against (e.g. Snowflake, Databricks) */
  connectionId: z.string().uuid(),

  ...neo4jConnectionFields,

  /** Database name on the target DataConnection to validate tables against (defaults to connection's databaseName) */
  targetDatabase: z.string().max(255).optional(),

  /** Schema name on the target DataConnection to validate tables against (defaults to 'public' / 'PUBLIC') */
  targetSchema: z.string().max(255).optional(),

  /**
   * Optional table mappings to rewrite dataset `source` fields before
   * persisting.  Keys are the original source values from the external
   * YAML; values are the desired source references in the target DB.
   *
   * Example:
   * ```json
   * { "TRUSTED_DB.PROD_VOL.WELL": "public.well" }
   * ```
   */
  tableMappings: z.record(z.string(), z.string()).optional(),
});

export class ImportExternalOntologyDto extends createZodDto(importExternalOntologySchema) {}
