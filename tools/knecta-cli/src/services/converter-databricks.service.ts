import * as yaml from 'js-yaml';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { SourceMapping } from './source-remap.service.js';

interface DBXJoin {
  name: string;
  source: string;
  'on': string;
  joins?: DBXJoin[];
}

interface DBXDimension {
  name: string;
  expr: string;
  comment?: string;
}

interface DBXMeasure {
  name: string;
  expr: string;
  comment?: string;
}

export interface DatabricksConvertResult {
  filePath: string;
  primarySource: string;
  joinCount: number;
  dimensionCount: number;
  measureCount: number;
}

/**
 * Convert an OSI semantic model into a single Databricks Metric View YAML
 * with joins linking all datasets together.
 *
 * @param primaryDataset  The dataset name the user selected as the primary (fact) table
 * @param sourceMappings  Remapped source paths for every dataset
 */
export function convertToDatabricksMetricView(
  model: Record<string, unknown>,
  outputPath: string,
  primaryDataset: string,
  sourceMappings: SourceMapping[],
): DatabricksConvertResult {
  const modelDef = getModelDef(model);
  const datasets = (modelDef.datasets || []) as Array<Record<string, unknown>>;
  const relationships = (modelDef.relationships || []) as Array<Record<string, unknown>>;
  const osiMetrics = (modelDef.metrics || []) as Array<Record<string, unknown>>;
  const modelDesc = modelDef.description as string | undefined;

  const sourceMap = new Map(sourceMappings.map((m) => [m.datasetName, m.remappedSource]));
  const dsMap = new Map(datasets.map((ds) => [ds.name as string, ds]));

  const primaryDs = dsMap.get(primaryDataset);
  if (!primaryDs) throw new Error(`Primary dataset "${primaryDataset}" not found`);
  const primarySource = sourceMap.get(primaryDataset) || (primaryDs.source as string);

  const joinTree = buildJoinTree(primaryDataset, datasets, relationships, sourceMap);

  const dimensions: DBXDimension[] = [];
  const measures: DBXMeasure[] = [];

  for (const ds of datasets) {
    const dsName = ds.name as string;
    const fields = (ds.fields || []) as Array<Record<string, unknown>>;
    const alias = dsName === primaryDataset ? 'source' : dsName;

    for (const field of fields) {
      const fieldName = field.name as string;
      const rawExpr = extractExpression(field) || fieldName;
      const label = humanLabel(field.label as string | undefined, fieldName);
      const desc = field.description as string | undefined;

      const qualifiedExpr = `${alias}.${rawExpr}`;
      dimensions.push({
        name: datasets.length > 1 ? `${dsLabel(ds)} - ${label}` : label,
        expr: qualifiedExpr,
        ...(desc ? { comment: desc } : {}),
      });
    }
  }

  for (const metric of osiMetrics) {
    const mName = metric.name as string;
    const mExpr = extractMetricExpression(metric);
    const mDesc = metric.description as string | undefined;
    if (!mExpr) continue;

    const remappedExpr = remapMetricExpression(mExpr, datasets, primaryDataset);
    measures.push({
      name: humanLabel(metric.label as string | undefined, mName),
      expr: remappedExpr,
      ...(mDesc ? { comment: mDesc } : {}),
    });
  }

  if (measures.length === 0) {
    measures.push({ name: 'Row count', expr: 'COUNT(*)', comment: 'Total number of records' });
  }

  const metricView: Record<string, unknown> = {
    version: '1.1',
    source: primarySource,
    ...(modelDesc ? { comment: modelDesc } : {}),
  };

  if (joinTree.length > 0) {
    metricView.joins = joinTree;
  }

  metricView.dimensions = dimensions;
  metricView.measures = measures;

  const dir = dirname(outputPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const yamlStr = yaml.dump(metricView, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    quotingType: '"',
  });

  writeFileSync(outputPath, yamlStr, 'utf-8');

  return {
    filePath: outputPath,
    primarySource,
    joinCount: joinTree.length,
    dimensionCount: dimensions.length,
    measureCount: measures.length,
  };
}

// ── Join Tree Builder ────────────────────────────────────────────────────────

function buildJoinTree(
  rootDataset: string,
  datasets: Array<Record<string, unknown>>,
  relationships: Array<Record<string, unknown>>,
  sourceMap: Map<string, string>,
): DBXJoin[] {
  const dsNames = new Set(datasets.map((d) => d.name as string));
  const visited = new Set<string>([rootDataset]);
  const joins: DBXJoin[] = [];

  const adjList = new Map<string, Array<{ target: string; rel: Record<string, unknown> }>>();
  for (const name of dsNames) {
    adjList.set(name, []);
  }

  for (const rel of relationships) {
    const from = rel.from as string;
    const to = rel.to as string;
    if (dsNames.has(from) && dsNames.has(to)) {
      adjList.get(from)!.push({ target: to, rel });
      adjList.get(to)!.push({ target: from, rel });
    }
  }

  const queue: Array<{ dataset: string; alias: string; parentJoins: DBXJoin[] }> = [
    { dataset: rootDataset, alias: 'source', parentJoins: joins },
  ];

  while (queue.length > 0) {
    const { dataset, alias, parentJoins } = queue.shift()!;
    const neighbors = adjList.get(dataset) || [];

    for (const { target, rel } of neighbors) {
      if (visited.has(target)) continue;
      visited.add(target);

      const joinNode = buildJoinNode(alias, dataset, target, rel, sourceMap);
      parentJoins.push(joinNode);

      queue.push({ dataset: target, alias: target, parentJoins: joinNode.joins! });
    }
  }

  for (const j of joins) cleanEmptyJoins(j);

  return joins;
}

function buildJoinNode(
  parentAlias: string,
  parentDs: string,
  targetDs: string,
  rel: Record<string, unknown>,
  sourceMap: Map<string, string>,
): DBXJoin {
  const from = rel.from as string;
  const to = rel.to as string;
  const fromCols = (rel.from_columns || []) as string[];
  const toCols = (rel.to_columns || []) as string[];

  const targetSource = sourceMap.get(targetDs) || targetDs;

  let onClause: string;
  if (from === parentDs && to === targetDs) {
    const conditions = fromCols.map(
      (fc, i) => `${parentAlias}.${fc} = ${targetDs}.${toCols[i] || fc}`,
    );
    onClause = conditions.join(' AND ');
  } else {
    const conditions = toCols.map(
      (tc, i) => `${parentAlias}.${tc} = ${targetDs}.${fromCols[i] || tc}`,
    );
    onClause = conditions.join(' AND ');
  }

  return {
    name: targetDs,
    source: targetSource,
    'on': onClause,
    joins: [],
  };
}

function cleanEmptyJoins(join: DBXJoin): void {
  if (join.joins && join.joins.length === 0) {
    delete join.joins;
  } else if (join.joins) {
    for (const j of join.joins) cleanEmptyJoins(j);
  }
}

// ── Metric Expression Remapper ───────────────────────────────────────────────

function remapMetricExpression(
  expr: string,
  datasets: Array<Record<string, unknown>>,
  primaryDataset: string,
): string {
  let result = expr;

  for (const ds of datasets) {
    const dsName = ds.name as string;
    const source = ds.source as string;
    const srcParts = source.split('.');
    const schemaTable = srcParts.length >= 2
      ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}`
      : '';

    const alias = dsName === primaryDataset ? 'source' : dsName;

    if (schemaTable) {
      result = result.replace(
        new RegExp(escapeRegex(schemaTable) + '\\.', 'g'),
        `${alias}.`,
      );
    }
    result = result.replace(
      new RegExp('(?<![.\\w])' + escapeRegex(dsName) + '\\.', 'g'),
      `${alias}.`,
    );
  }

  return result;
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
  const dialects = (raw as Record<string, unknown>).dialects as
    | Array<Record<string, unknown>>
    | undefined;
  if (!dialects?.length) return undefined;
  return dialects[0].expression as string;
}

function extractMetricExpression(metric: Record<string, unknown>): string | undefined {
  const raw = metric.expression;
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw !== 'object') return undefined;
  const dialects = (raw as Record<string, unknown>).dialects as
    | Array<Record<string, unknown>>
    | undefined;
  if (!dialects?.length) return undefined;
  return dialects[0].expression as string;
}

function humanLabel(label: string | undefined, fallback: string): string {
  if (label) return label;
  return fallback.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function dsLabel(ds: Record<string, unknown>): string {
  return (ds.label as string) || humanLabel(undefined, ds.name as string);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
