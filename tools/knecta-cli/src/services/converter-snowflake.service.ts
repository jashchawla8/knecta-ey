import * as yaml from 'js-yaml';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { SourceMapping } from './source-remap.service.js';
import {
  type ConversionReport,
  createReport,
  addWarning,
  validateRelationshipColumns,
  detectFactFields,
} from './conversion-report.js';

interface SFDimension {
  name: string;
  synonyms?: string[];
  description?: string;
  expr: string;
  data_type?: string;
  unique?: boolean;
}

interface SFTimeDimension {
  name: string;
  synonyms?: string[];
  description?: string;
  expr: string;
  data_type?: string;
}

interface SFFact {
  name: string;
  synonyms?: string[];
  description?: string;
  expr: string;
  data_type?: string;
}

interface SFMetric {
  name: string;
  synonyms?: string[];
  description?: string;
  expr: string;
}

interface SFTable {
  name: string;
  description?: string;
  base_table: { database: string; schema: string; table: string };
  dimensions: SFDimension[];
  time_dimensions: SFTimeDimension[];
  facts: SFFact[];
  metrics: SFMetric[];
}

interface SFRelationship {
  name: string;
  left_table: string;
  right_table: string;
  relationship_columns: Array<{ left_column: string; right_column: string }>;
}

export interface SnowflakeConvertResult {
  filePath: string;
  tableCount: number;
  relationshipCount: number;
  metricCount: number;
  report: ConversionReport;
}

export function convertToSnowflakeSemanticView(
  model: Record<string, unknown>,
  outputPath: string,
  sourceMappings: SourceMapping[],
): SnowflakeConvertResult {
  const report = createReport();
  const modelDef = getModelDef(model);
  const datasets = (modelDef.datasets || []) as Array<Record<string, unknown>>;
  const osiRelationships = (modelDef.relationships || []) as Array<Record<string, unknown>>;
  const osiMetrics = (modelDef.metrics || []) as Array<Record<string, unknown>>;
  const modelName = (modelDef.name as string) || 'semantic_view';
  const modelDesc = modelDef.description as string | undefined;

  const sourceMap = new Map(sourceMappings.map((m) => [m.datasetName, m.remappedSource]));

  // ── Validate relationships ───────────────────────────────────────────────
  validateRelationshipColumns(osiRelationships, datasets, report);

  // ── Detect fact fields from metric usage (replaces heuristic) ────────────
  const factFieldNames = detectFactFields(datasets, osiMetrics);

  // ── Attribute metrics to datasets ────────────────────────────────────────
  const datasetMetricsMap = new Map<string, Array<Record<string, unknown>>>();
  for (const ds of datasets) {
    datasetMetricsMap.set((ds.name as string).toLowerCase(), []);
  }

  let unattributedMetrics = 0;
  for (const m of osiMetrics) {
    const expr = extractMetricExpression(m);
    if (!expr) {
      addWarning(report, 'warning', 'METRIC_NO_EXPR',
        `Metric "${m.name}" has no expression — skipped`);
      report.skipped.metrics++;
      continue;
    }

    let attributed = false;
    for (const ds of datasets) {
      const dsName = (ds.name as string).toLowerCase();
      const source = ds.source as string;
      const srcParts = source.split('.');
      const schemaTable = srcParts.length >= 2
        ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}`.toLowerCase()
        : dsName;

      if (expr.toLowerCase().includes(`${dsName}.`) || expr.toLowerCase().includes(`${schemaTable}.`)) {
        datasetMetricsMap.get(dsName)?.push(m);
        attributed = true;
      }
    }

    if (!attributed) {
      addWarning(report, 'warning', 'METRIC_UNATTRIBUTED',
        `Metric "${m.name}" could not be attributed to any table — skipped`,
        `Expression: ${expr.substring(0, 100)}...`);
      report.skipped.metrics++;
      unattributedMetrics++;
    }
  }

  // ── Build tables ─────────────────────────────────────────────────────────
  const tables: SFTable[] = [];

  for (const ds of datasets) {
    const dsName = ds.name as string;
    const remappedSource = sourceMap.get(dsName) || (ds.source as string);
    const fields = (ds.fields || []) as Array<Record<string, unknown>>;
    const dsDesc = ds.description as string | undefined;
    const pk = (ds.primary_key as string[] | undefined) || [];

    if (fields.length === 0) {
      addWarning(report, 'warning', 'EMPTY_FIELDS',
        `Dataset "${dsName}" has no fields — table will have no columns`);
    }

    const srcParts = remappedSource.split('.');
    const database = srcParts.length >= 3 ? srcParts[srcParts.length - 3] : srcParts[0] || 'DEFAULT';
    const schemaName = srcParts.length >= 2 ? srcParts[srcParts.length - 2] : 'public';
    const tableName = srcParts[srcParts.length - 1];

    const dimensions: SFDimension[] = [];
    const timeDimensions: SFTimeDimension[] = [];
    const facts: SFFact[] = [];

    for (const field of fields) {
      const fieldName = field.name as string;
      const expr = extractExpression(field) || fieldName;
      const fieldDesc = field.description as string | undefined;
      const dim = field.dimension as Record<string, unknown> | undefined;
      const aiCtx = field.ai_context as Record<string, unknown> | string | undefined;
      const synonyms = extractSynonyms(aiCtx);

      if (dim?.is_time) {
        timeDimensions.push({
          name: fieldName,
          ...(synonyms.length > 0 ? { synonyms } : {}),
          ...(fieldDesc ? { description: fieldDesc } : {}),
          expr,
          data_type: 'DATE',
        });
      } else if (factFieldNames.has(fieldName) && !pk.includes(fieldName)) {
        facts.push({
          name: fieldName,
          ...(synonyms.length > 0 ? { synonyms } : {}),
          ...(fieldDesc ? { description: fieldDesc } : {}),
          expr,
          data_type: 'NUMBER',
        });
      } else {
        dimensions.push({
          name: fieldName,
          ...(synonyms.length > 0 ? { synonyms } : {}),
          ...(fieldDesc ? { description: fieldDesc } : {}),
          expr,
          ...(pk.includes(fieldName) ? { unique: true } : {}),
        });
      }
    }

    // Per-table metrics
    const tableMetrics: SFMetric[] = [];
    const dsMetrics = datasetMetricsMap.get(dsName.toLowerCase()) || [];
    for (const m of dsMetrics) {
      const mName = m.name as string;
      const mExpr = extractMetricExpression(m);
      const mDesc = m.description as string | undefined;
      const mAiCtx = m.ai_context as Record<string, unknown> | string | undefined;
      if (mExpr) {
        const localExpr = stripTablePrefix(mExpr, dsName, ds.source as string);
        tableMetrics.push({
          name: mName,
          ...(extractSynonyms(mAiCtx).length > 0 ? { synonyms: extractSynonyms(mAiCtx) } : {}),
          ...(mDesc ? { description: mDesc } : {}),
          expr: localExpr,
        });
        report.included.metrics++;
      }
    }

    if (tableMetrics.length === 0) {
      addWarning(report, 'info', 'DEFAULT_METRIC',
        `Dataset "${dsName}" had no metrics — added default COUNT(*)`);
      tableMetrics.push({
        name: `total_${dsName.toLowerCase()}`,
        description: `Total number of ${dsName} records`,
        expr: 'COUNT(*)',
      });
    }

    tables.push({
      name: dsName,
      ...(dsDesc ? { description: dsDesc } : {}),
      base_table: { database, schema: schemaName, table: tableName },
      dimensions,
      time_dimensions: timeDimensions,
      facts,
      metrics: tableMetrics,
    });

    report.included.datasets.push(dsName);
  }

  // ── Relationships (with validation) ──────────────────────────────────────
  const dsNameSet = new Set(datasets.map((d) => (d.name as string)));
  const relationships: SFRelationship[] = [];

  for (const rel of osiRelationships) {
    const from = rel.from as string;
    const to = rel.to as string;

    if (!dsNameSet.has(from) || !dsNameSet.has(to)) {
      addWarning(report, 'warning', 'REL_SKIP_MISSING_TABLE',
        `Relationship "${rel.name}" skipped: references unknown table "${!dsNameSet.has(from) ? from : to}"`);
      report.skipped.relationships.push(rel.name as string);
      continue;
    }

    const fromCols = (rel.from_columns || []) as string[];
    const toCols = (rel.to_columns || []) as string[];

    if (fromCols.length === 0 || toCols.length === 0) {
      addWarning(report, 'warning', 'REL_NO_COLUMNS',
        `Relationship "${rel.name}" has empty join columns — skipped`);
      report.skipped.relationships.push(rel.name as string);
      continue;
    }

    relationships.push({
      name: rel.name as string,
      left_table: from,
      right_table: to,
      relationship_columns: fromCols.map((col, i) => ({
        left_column: col,
        right_column: toCols[i] || col,
      })),
    });
    report.included.relationships.push(rel.name as string);
  }

  // ── Cross-table (derived) metrics ────────────────────────────────────────
  const crossTableMetrics = osiMetrics.filter((m) => {
    const expr = extractMetricExpression(m);
    if (!expr) return false;
    let matchCount = 0;
    for (const ds of datasets) {
      const dsName = (ds.name as string).toLowerCase();
      if (expr.toLowerCase().includes(`${dsName}.`)) matchCount++;
    }
    return matchCount >= 2;
  });

  const derivedMetrics: SFMetric[] = crossTableMetrics.map((m) => ({
    name: m.name as string,
    ...(m.description ? { description: m.description as string } : {}),
    expr: extractMetricExpression(m)!,
  }));

  if (derivedMetrics.length > 0) {
    addWarning(report, 'info', 'DERIVED_METRICS',
      `${derivedMetrics.length} cross-table metric(s) added as view-level derived metrics`,
      `These reference multiple tables and cannot be scoped to a single table.`);
  }

  // ── Assemble ─────────────────────────────────────────────────────────────
  const semanticView = {
    name: modelName.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    ...(modelDesc ? { description: modelDesc } : {}),
    tables,
    relationships,
    metrics: derivedMetrics,
  };

  const dir = dirname(outputPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  writeFileSync(outputPath, yaml.dump(semanticView, {
    indent: 2, lineWidth: 120, noRefs: true, quotingType: '"', forceQuotes: false,
  }), 'utf-8');

  const totalTableMetrics = tables.reduce((sum, t) => sum + t.metrics.length, 0);

  return {
    filePath: outputPath,
    tableCount: tables.length,
    relationshipCount: relationships.length,
    metricCount: totalTableMetrics + derivedMetrics.length,
    report,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function getModelDef(model: Record<string, unknown>): Record<string, unknown> {
  const sm = (model as { semantic_model?: Array<Record<string, unknown>> }).semantic_model;
  if (!sm?.length) throw new Error('Invalid OSI model: missing semantic_model');
  return sm[0];
}

function extractExpression(field: Record<string, unknown>): string | undefined {
  const raw = field.expression;
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw !== 'object') return undefined;
  const dialects = (raw as Record<string, unknown>).dialects as Array<Record<string, unknown>> | undefined;
  return dialects?.length ? (dialects[0].expression as string) : undefined;
}

function extractMetricExpression(metric: Record<string, unknown>): string | undefined {
  const raw = metric.expression ?? metric.calculation;
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw !== 'object') return undefined;
  const dialects = (raw as Record<string, unknown>).dialects as Array<Record<string, unknown>> | undefined;
  return dialects?.length ? (dialects[0].expression as string) : undefined;
}

function extractSynonyms(aiCtx: Record<string, unknown> | string | undefined): string[] {
  if (!aiCtx || typeof aiCtx === 'string') return [];
  const synonyms = aiCtx.synonyms;
  if (Array.isArray(synonyms)) return synonyms.filter((s) => typeof s === 'string');
  return [];
}

function stripTablePrefix(expr: string, datasetName: string, source: string): string {
  const srcParts = source.split('.');
  const schemaTable = srcParts.length >= 2
    ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}` : '';
  let result = expr;
  if (schemaTable) result = result.replace(new RegExp(escapeRegex(schemaTable) + '\\.', 'gi'), '');
  result = result.replace(new RegExp(escapeRegex(datasetName) + '\\.', 'gi'), '');
  return result;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
