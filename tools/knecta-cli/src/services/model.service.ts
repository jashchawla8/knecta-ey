import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { HumanMessage } from '@langchain/core/messages';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import * as yaml from 'js-yaml';
import type { ConnectionConfig } from '../types/index.js';
import {
  listColumns,
  listForeignKeys,
  getSampleData,
  getColumnStats,
  type ColumnInfo,
  type ForeignKeyInfo,
  type ColumnStatsResult,
} from './discovery.service.js';

// ── OSI Types (mirrored from API for decoupling) ────────────────────────────

interface OSIDialectExpression {
  dialect: string;
  expression: string;
}

interface OSIExpression {
  dialects: OSIDialectExpression[];
}

interface OSIAIContext {
  instructions?: string;
  synonyms?: string[];
  [key: string]: unknown;
}

interface OSIDimension {
  is_time: boolean;
}

interface OSIField {
  name: string;
  expression: OSIExpression;
  dimension?: OSIDimension;
  label?: string;
  description?: string;
  ai_context?: string | OSIAIContext;
}

interface OSIDataset {
  name: string;
  source: string;
  label?: string;
  primary_key?: string[];
  description?: string;
  ai_context?: string | OSIAIContext;
  fields?: OSIField[];
}

interface OSIRelationship {
  name: string;
  from: string;
  to: string;
  from_columns: string[];
  to_columns: string[];
  ai_context?: string | OSIAIContext;
}

interface OSIMetric {
  name: string;
  expression: OSIExpression;
  description?: string;
  ai_context?: string | OSIAIContext;
}

interface OSISemanticModel {
  semantic_model: Array<{
    name: string;
    description?: string;
    ai_context?: string | OSIAIContext;
    datasets: OSIDataset[];
    relationships?: OSIRelationship[];
    metrics?: OSIMetric[];
  }>;
}

// ── Progress callback ────────────────────────────────────────────────────────

export type ProgressCallback = (event: {
  phase: string;
  step: string;
  detail?: string;
  table?: string;
  tableIndex?: number;
  totalTables?: number;
  tokens?: { prompt: number; completion: number; total: number };
}) => void;

// ── Options ──────────────────────────────────────────────────────────────────

export interface GenerateModelOptions {
  connection: ConnectionConfig;
  database: string;
  schemas: string[];
  tables: string[];
  llm: BaseChatModel;
  modelName?: string;
  instructions?: string;
  outputPath: string;
  format: 'yaml' | 'json';
  onProgress: ProgressCallback;
}

// ── JSON extraction ──────────────────────────────────────────────────────────

function extractJson(content: string): Record<string, unknown> | null {
  let cleaned = content.trim();
  const codeBlockMatch = cleaned.match(/^```\w*\s*\n?([\s\S]*?)\n?\s*```$/);
  if (codeBlockMatch) {
    cleaned = codeBlockMatch[1].trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractTokenUsage(response: unknown): {
  prompt: number;
  completion: number;
  total: number;
} {
  const r = response as Record<string, unknown>;
  if (r.usage_metadata) {
    const u = r.usage_metadata as Record<string, number>;
    return {
      prompt: u.input_tokens || 0,
      completion: u.output_tokens || 0,
      total: u.total_tokens || 0,
    };
  }
  const meta = r.response_metadata as Record<string, unknown> | undefined;
  if (meta?.tokenUsage) {
    const tu = meta.tokenUsage as Record<string, number>;
    return {
      prompt: tu.promptTokens || 0,
      completion: tu.completionTokens || 0,
      total: tu.totalTokens || 0,
    };
  }
  return { prompt: 0, completion: 0, total: 0 };
}

// ── Prompt builders (same logic as API) ──────────────────────────────────────

function buildDatasetPrompt(params: {
  tableName: string;
  databaseName: string;
  columns: ColumnInfo[];
  sampleData: { columns: string[]; rows: unknown[][] };
  foreignKeys: ForeignKeyInfo[];
  columnStats: Record<string, ColumnStatsResult>;
  modelName: string;
  instructions?: string;
}): string {
  return `You are generating an OSI (Open Semantic Interchange) dataset definition for a single database table.

## Table: ${params.tableName}
Database: ${params.databaseName}
Model: ${params.modelName}

## Column Metadata
${JSON.stringify(params.columns, null, 2)}

## Sample Data (${params.sampleData.rows.length} rows)
Columns: ${params.sampleData.columns.join(', ')}
${JSON.stringify(params.sampleData.rows, null, 2)}

## Foreign Keys (involving this table)
${params.foreignKeys.length > 0 ? JSON.stringify(params.foreignKeys, null, 2) : 'None found'}

## Column Statistics
${Object.keys(params.columnStats).length > 0 ? JSON.stringify(params.columnStats, null, 2) : 'None collected'}

${params.instructions ? `## Business Context\n${params.instructions}\n` : ''}
## Your Task

Generate a JSON object for this table as an OSI dataset definition.

### Dataset Requirements:
- **name**: Use the table name (without schema prefix)
- **label**: Human-readable display label
- **source**: "${params.databaseName}.${params.tableName}"
- **primary_key**: Array of primary key column names
- **description**: A meaningful business description
- **ai_context**: Object with:
  - **synonyms**: At least 5 business-friendly alternative names
  - **instructions**: Brief note about the table's business purpose

### Field Requirements (one per column):
- **name**: Column name
- **expression**: { "dialects": [{ "dialect": "ANSI_SQL", "expression": "<column_name>" }] }
- **dimension**: { "is_time": true } for date/timestamp columns ONLY
- **label**: Human-readable label
- **description**: Meaningful business description
- **ai_context**: Object with **synonyms** (at least 3)

### Metrics Requirements:
- SUM/AVG for numeric amounts, COUNT DISTINCT for identifiers, COUNT with filters for status columns
- Metric expressions MUST use fully qualified column names: \`${params.tableName}.column_name\`
- Only generate metrics that make business sense

Output ONLY a valid JSON object:
{
  "dataset": { <OSI dataset definition> },
  "metrics": [ <array of OSI metric definitions> ]
}

Do not include any text before or after the JSON. Do not wrap in markdown code blocks.`;
}

function buildRelationshipsPrompt(params: {
  modelName: string;
  databaseName: string;
  datasetSummaries: Array<{
    name: string;
    source: string;
    primaryKey: string[];
    columns: string[];
  }>;
  foreignKeys: ForeignKeyInfo[];
  instructions?: string;
}): string {
  const fkSection =
    params.foreignKeys.length > 0
      ? params.foreignKeys
          .map(
            (fk, i) =>
              `${i + 1}. ${fk.fromTable}.${fk.fromColumns.join(',')} → ${fk.toTable}.${fk.toColumns.join(',')} (constraint: ${fk.constraintName})`,
          )
          .join('\n')
      : 'No foreign key constraints found.';

  return `You are finalizing an OSI semantic model by generating relationships and model-level metadata.

## Model: ${params.modelName}
Database: ${params.databaseName}

## Datasets in the model
${JSON.stringify(params.datasetSummaries, null, 2)}

## Foreign Key Constraints
${fkSection}

${params.instructions ? `## Business Context\n${params.instructions}\n` : ''}
## Your Task

### 1. relationships (Array)
For each foreign key above, create a relationship. Also infer any additional relationships from naming patterns (e.g., columns named *_id matching table names). For each:
- **name**: Descriptive name (e.g., "order_customer")
- **from**: Dataset name containing the FK column
- **to**: Dataset name being referenced
- **from_columns**: FK column names
- **to_columns**: Referenced column names
- **ai_context**: Include source info and confidence

### 2. model_metrics (Array)
- Cross-table aggregate metrics that make business sense
- Expressions MUST use fully qualified column names
- If none make sense, return empty array

### 3. model_ai_context (Object)
- **instructions**: Brief description of the semantic model
- **synonyms**: At least 5 domain-related terms

Output ONLY a valid JSON object:
{
  "relationships": [...],
  "model_metrics": [...],
  "model_ai_context": { "instructions": "...", "synonyms": [...] }
}

Do not include any text before or after the JSON.`;
}

// ── Column selection for stats ───────────────────────────────────────────────

function selectStatsColumns(
  columns: ColumnInfo[],
  foreignKeys: ForeignKeyInfo[],
  tableName: string,
): string[] {
  const selected = new Set<string>();
  for (const col of columns) {
    if (col.isPrimaryKey) selected.add(col.name);
  }
  for (const fk of foreignKeys) {
    if (fk.fromTable === tableName)
      fk.fromColumns.forEach((c) => selected.add(c));
    if (fk.toTable === tableName)
      fk.toColumns.forEach((c) => selected.add(c));
  }
  const skipTypes = new Set([
    'text', 'bytea', 'json', 'jsonb', 'xml', 'blob', 'clob',
  ]);
  const remaining = columns
    .filter((c) => !selected.has(c.name) && !skipTypes.has(c.dataType.toLowerCase()))
    .slice(0, 5);
  for (const col of remaining) selected.add(col.name);
  return Array.from(selected).slice(0, 10);
}

// ── Main generation pipeline ─────────────────────────────────────────────────

export async function generateSemanticModel(
  opts: GenerateModelOptions,
): Promise<{ model: OSISemanticModel; tokensUsed: { prompt: number; completion: number; total: number } }> {
  const {
    connection,
    database,
    tables,
    llm,
    modelName: name,
    instructions,
    outputPath,
    format,
    onProgress,
  } = opts;

  const modelName = name || `Model for ${database}`;
  const datasets: OSIDataset[] = [];
  const allMetrics: OSIMetric[][] = [];
  const tokensUsed = { prompt: 0, completion: 0, total: 0 };
  const failedTables: string[] = [];

  // Phase 1: Pre-fetch foreign keys per schema
  onProgress({ phase: '1/4', step: 'Fetching foreign keys...' });
  const allForeignKeys: ForeignKeyInfo[] = [];
  const schemas = new Set(tables.map((t) => t.split('.')[0]));
  for (const schema of schemas) {
    try {
      const fks = await listForeignKeys(
        { ...connection, databaseName: database },
        database,
        schema,
      );
      allForeignKeys.push(...fks);
    } catch {
      /* schema may not support FK discovery */
    }
  }

  // Phase 2: Discover + generate datasets per table
  for (let i = 0; i < tables.length; i++) {
    const tableFQN = tables[i];
    const [schema, table] = tableFQN.split('.');

    onProgress({
      phase: '2/4',
      step: 'Discovering & generating datasets',
      table: tableFQN,
      tableIndex: i + 1,
      totalTables: tables.length,
    });

    try {
      const connWithDb = { ...connection, databaseName: database };

      const columns = await listColumns(connWithDb, database, schema, table);
      const sampleData = await getSampleData(connWithDb, database, schema, table, 5);

      const tableFKs = allForeignKeys.filter(
        (fk) => fk.fromTable === table || fk.toTable === table,
      );

      const statsColumns = selectStatsColumns(columns, tableFKs, table);
      const columnStats: Record<string, ColumnStatsResult> = {};
      for (const colName of statsColumns) {
        try {
          columnStats[colName] = await getColumnStats(
            connWithDb, database, schema, table, colName,
          );
        } catch {
          /* skip failed stats */
        }
      }

      const prompt = buildDatasetPrompt({
        tableName: tableFQN,
        databaseName: database,
        columns,
        sampleData,
        foreignKeys: tableFKs,
        columnStats,
        modelName,
        instructions,
      });

      const response = await llm.invoke([new HumanMessage(prompt)]);
      const tableTokens = extractTokenUsage(response);
      tokensUsed.prompt += tableTokens.prompt;
      tokensUsed.completion += tableTokens.completion;
      tokensUsed.total += tableTokens.total;

      const content =
        typeof response.content === 'string'
          ? response.content
          : JSON.stringify(response.content);
      const parsed = extractJson(content);

      if (!parsed?.dataset) {
        throw new Error('LLM response missing "dataset" field');
      }

      datasets.push(parsed.dataset as unknown as OSIDataset);
      allMetrics.push((parsed.metrics || []) as unknown as OSIMetric[]);

      onProgress({
        phase: '2/4',
        step: 'Table complete',
        detail: `${(parsed.dataset as { name?: string }).name || table}`,
        table: tableFQN,
        tableIndex: i + 1,
        totalTables: tables.length,
        tokens: { ...tokensUsed },
      });
    } catch (err) {
      failedTables.push(tableFQN);
      onProgress({
        phase: '2/4',
        step: 'Table failed',
        detail: err instanceof Error ? err.message : 'Unknown error',
        table: tableFQN,
        tableIndex: i + 1,
        totalTables: tables.length,
      });
    }
  }

  if (datasets.length === 0) {
    throw new Error('No tables were successfully processed');
  }

  // Phase 3: Generate relationships
  onProgress({ phase: '3/4', step: 'Generating relationships...' });

  let relationships: OSIRelationship[] = [];
  let modelMetrics: OSIMetric[] = [];
  let modelAiContext: OSIAIContext = {
    instructions: `Semantic model for ${database}`,
    synonyms: [],
  };

  try {
    const datasetSummaries = datasets.map((ds) => ({
      name: ds.name,
      source: ds.source,
      primaryKey: ds.primary_key || [],
      columns: (ds.fields || []).map((f) => f.name),
    }));

    const relPrompt = buildRelationshipsPrompt({
      modelName,
      databaseName: database,
      datasetSummaries,
      foreignKeys: allForeignKeys,
      instructions,
    });

    const relResponse = await llm.invoke([new HumanMessage(relPrompt)]);
    const relTokens = extractTokenUsage(relResponse);
    tokensUsed.prompt += relTokens.prompt;
    tokensUsed.completion += relTokens.completion;
    tokensUsed.total += relTokens.total;

    const relContent =
      typeof relResponse.content === 'string'
        ? relResponse.content
        : JSON.stringify(relResponse.content);
    const relParsed = extractJson(relContent);

    if (relParsed) {
      relationships = (relParsed.relationships || []) as unknown as OSIRelationship[];
      modelMetrics = (relParsed.model_metrics || []) as unknown as OSIMetric[];
      if (relParsed.model_ai_context) {
        modelAiContext = relParsed.model_ai_context as unknown as OSIAIContext;
      }
    }
  } catch {
    onProgress({
      phase: '3/4',
      step: 'Relationship generation failed, continuing with FK-based relationships',
    });
    relationships = allForeignKeys.map((fk) => ({
      name: fk.constraintName || `${fk.fromTable}_${fk.toTable}`,
      from: fk.fromTable,
      to: fk.toTable,
      from_columns: fk.fromColumns,
      to_columns: fk.toColumns,
    }));
  }

  // Phase 4: Assemble and write
  onProgress({ phase: '4/4', step: 'Assembling model...' });

  const flatMetrics = [...allMetrics.flat(), ...modelMetrics];
  const semanticModel: OSISemanticModel = {
    semantic_model: [
      {
        name: modelName,
        description: `Semantic model for ${database}`,
        ai_context: modelAiContext,
        datasets,
        relationships,
        metrics: flatMetrics,
      },
    ],
  };

  const dir = dirname(outputPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const output =
    format === 'yaml'
      ? yaml.dump(semanticModel, {
          indent: 2,
          lineWidth: 120,
          noRefs: true,
          sortKeys: false,
        })
      : JSON.stringify(semanticModel, null, 2);

  writeFileSync(outputPath, output, 'utf-8');

  return { model: semanticModel, tokensUsed };
}
