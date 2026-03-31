import * as yaml from 'js-yaml';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { SourceMapping } from './source-remap.service.js';
import {
  type ConversionReport,
  createReport,
  addWarning,
  validateRelationshipColumns,
  findOrphanedDatasets,
  findUnresolvedMetricRefs,
} from './conversion-report.js';

interface DBXJoin {
  name: string;
  source: string;
  'on': string;
  joins?: DBXJoin[];
}

interface DBXDimension { name: string; expr: string; comment?: string }
interface DBXMeasure { name: string; expr: string; comment?: string }

export interface DatabricksConvertResult {
  filePath: string;
  primarySource: string;
  joinCount: number;
  dimensionCount: number;
  measureCount: number;
  report: ConversionReport;
}

export function convertToDatabricksMetricView(
  model: Record<string, unknown>,
  outputPath: string,
  primaryDataset: string,
  sourceMappings: SourceMapping[],
  excludeOrphans: boolean = true,
): DatabricksConvertResult {
  const report = createReport();
  const modelDef = getModelDef(model);
  const allDatasets = (modelDef.datasets || []) as Array<Record<string, unknown>>;
  const relationships = (modelDef.relationships || []) as Array<Record<string, unknown>>;
  const osiMetrics = (modelDef.metrics || []) as Array<Record<string, unknown>>;
  const modelDesc = modelDef.description as string | undefined;

  const sourceMap = new Map(sourceMappings.map((m) => [m.datasetName, m.remappedSource]));
  const dsMap = new Map(allDatasets.map((ds) => [ds.name as string, ds]));

  const primaryDs = dsMap.get(primaryDataset);
  if (!primaryDs) throw new Error(`Primary dataset "${primaryDataset}" not found`);
  const primarySource = sourceMap.get(primaryDataset) || (primaryDs.source as string);

  // ── Validate relationships ───────────────────────────────────────────────
  validateRelationshipColumns(relationships, allDatasets, report);

  // ── Detect orphaned datasets ─────────────────────────────────────────────
  const orphans = findOrphanedDatasets(primaryDataset, allDatasets, relationships);
  for (const name of orphans) {
    addWarning(report, 'warning', 'ORPHAN_DATASET',
      `Dataset "${name}" is not reachable from primary table "${primaryDataset}" via any relationship`,
      excludeOrphans
        ? `Excluded from metric view. Its dimensions and measures will not appear.`
        : `Included anyway, but join conditions are missing — queries may fail.`);
    report.skipped.datasets.push(name);
  }

  const reachableNames = new Set(
    allDatasets.map((d) => d.name as string).filter((n) => !orphans.includes(n) || !excludeOrphans),
  );
  const datasets = allDatasets.filter((d) => reachableNames.has(d.name as string));
  for (const ds of datasets) report.included.datasets.push(ds.name as string);

  // ── Build join tree ──────────────────────────────────────────────────────
  const joinTree = buildJoinTree(primaryDataset, datasets, relationships, sourceMap);

  // ── Build dimensions (with dedup) ────────────────────────────────────────
  const dimensions: DBXDimension[] = [];
  const dimNameCount = new Map<string, number>();

  for (const ds of datasets) {
    const dsName = ds.name as string;
    const fields = (ds.fields || []) as Array<Record<string, unknown>>;
    const alias = dsName === primaryDataset ? 'source' : dsName;

    if (fields.length === 0) {
      addWarning(report, 'warning', 'EMPTY_FIELDS',
        `Dataset "${dsName}" has no fields`,
        `No dimensions will be generated for this table.`);
    }

    for (const field of fields) {
      const fieldName = field.name as string;
      const rawExpr = extractExpression(field) || fieldName;
      const label = humanLabel(field.label as string | undefined, fieldName);
      const desc = field.description as string | undefined;

      const baseName = datasets.length > 1 ? `${dsLabel(ds)} - ${label}` : label;

      const count = dimNameCount.get(baseName) || 0;
      dimNameCount.set(baseName, count + 1);
      const finalName = count > 0 ? `${baseName} (${dsName})` : baseName;

      if (count > 0) {
        addWarning(report, 'info', 'DUP_DIMENSION_NAME',
          `Duplicate dimension name "${baseName}" from dataset "${dsName}"`,
          `Renamed to "${finalName}" to avoid conflict.`);
      }

      dimensions.push({
        name: finalName,
        expr: `${alias}.${rawExpr}`,
        ...(desc ? { comment: desc } : {}),
      });
    }
  }

  // ── Build measures (with validation) ─────────────────────────────────────
  const measures: DBXMeasure[] = [];
  const knownAliases = new Set<string>(['source']);
  for (const ds of datasets) {
    if ((ds.name as string) !== primaryDataset) knownAliases.add(ds.name as string);
  }

  const measureNameCount = new Map<string, number>();
  let skippedMetrics = 0;

  for (const metric of osiMetrics) {
    const mName = metric.name as string;
    const mExpr = extractMetricExpression(metric);
    const mDesc = metric.description as string | undefined;

    if (!mExpr) {
      addWarning(report, 'warning', 'METRIC_NO_EXPR',
        `Metric "${mName}" has no expression — skipped`,
        `The OSI model did not include an expression for this metric.`);
      skippedMetrics++;
      continue;
    }

    const remappedExpr = remapMetricExpression(mExpr, allDatasets, primaryDataset);

    const unresolvedRefs = findUnresolvedMetricRefs(remappedExpr, knownAliases);
    if (unresolvedRefs.length > 0) {
      const refStr = unresolvedRefs.join(', ');
      const referencesOrphan = unresolvedRefs.some((r) =>
        orphans.some((o) => r.toLowerCase().includes(o.toLowerCase())),
      );

      if (referencesOrphan && excludeOrphans) {
        addWarning(report, 'warning', 'METRIC_ORPHAN_REF',
          `Metric "${mName}" references orphaned table(s) — skipped`,
          `Unresolved refs: ${refStr}. The referenced table is not joined.`);
        skippedMetrics++;
        continue;
      }

      addWarning(report, 'warning', 'METRIC_UNRESOLVED_REF',
        `Metric "${mName}" has unresolved table references: ${refStr}`,
        `Expression: ${remappedExpr.substring(0, 120)}...`);
    }

    const label = humanLabel(metric.label as string | undefined, mName);
    const count = measureNameCount.get(label) || 0;
    measureNameCount.set(label, count + 1);
    const finalName = count > 0 ? `${label} (${count + 1})` : label;

    measures.push({
      name: finalName,
      expr: remappedExpr,
      ...(mDesc ? { comment: mDesc } : {}),
    });
    report.included.metrics++;
  }

  report.skipped.metrics = skippedMetrics;

  if (measures.length === 0) {
    addWarning(report, 'info', 'NO_MEASURES',
      `No measures could be generated — adding default COUNT(*)`,
      `The model had no valid metric expressions after filtering.`);
    measures.push({ name: 'Row count', expr: 'COUNT(*)', comment: 'Total number of records' });
  }

  // ── Assemble YAML ────────────────────────────────────────────────────────
  const metricView: Record<string, unknown> = {
    version: '1.1',
    source: primarySource,
    ...(modelDesc ? { comment: modelDesc } : {}),
  };
  if (joinTree.length > 0) metricView.joins = joinTree;
  metricView.dimensions = dimensions;
  metricView.measures = measures;

  const dir = dirname(outputPath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  writeFileSync(outputPath, yaml.dump(metricView, {
    indent: 2, lineWidth: 120, noRefs: true, quotingType: '"',
  }), 'utf-8');

  return {
    filePath: outputPath,
    primarySource,
    joinCount: countJoins(joinTree),
    dimensionCount: dimensions.length,
    measureCount: measures.length,
    report,
  };
}

// ── Join Tree ────────────────────────────────────────────────────────────────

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
  for (const name of dsNames) adjList.set(name, []);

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
    for (const { target, rel } of adjList.get(dataset) || []) {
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
  parentAlias: string, parentDs: string, targetDs: string,
  rel: Record<string, unknown>, sourceMap: Map<string, string>,
): DBXJoin {
  const from = rel.from as string;
  const fromCols = (rel.from_columns || []) as string[];
  const toCols = (rel.to_columns || []) as string[];
  const targetSource = sourceMap.get(targetDs) || targetDs;

  let onClause: string;
  if (from === parentDs) {
    onClause = fromCols.map(
      (fc, i) => `${parentAlias}.${fc} = ${targetDs}.${toCols[i] || fc}`,
    ).join(' AND ');
  } else {
    onClause = toCols.map(
      (tc, i) => `${parentAlias}.${tc} = ${targetDs}.${fromCols[i] || tc}`,
    ).join(' AND ');
  }

  return { name: targetDs, source: targetSource, 'on': onClause, joins: [] };
}

function cleanEmptyJoins(join: DBXJoin): void {
  if (join.joins?.length === 0) delete join.joins;
  else join.joins?.forEach(cleanEmptyJoins);
}

function countJoins(joins: DBXJoin[]): number {
  return joins.reduce((n, j) => n + 1 + countJoins(j.joins || []), 0);
}

// ── Metric Remapper ──────────────────────────────────────────────────────────

function remapMetricExpression(
  expr: string, datasets: Array<Record<string, unknown>>, primaryDataset: string,
): string {
  let result = expr;
  for (const ds of datasets) {
    const dsName = ds.name as string;
    const source = ds.source as string;
    const srcParts = source.split('.');
    const schemaTable = srcParts.length >= 2
      ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}` : '';
    const alias = dsName === primaryDataset ? 'source' : dsName;

    if (schemaTable) {
      result = result.replace(new RegExp(escapeRegex(schemaTable) + '\\.', 'g'), `${alias}.`);
    }
    result = result.replace(
      new RegExp('(?<![.\\w])' + escapeRegex(dsName) + '\\.', 'g'), `${alias}.`,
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

function humanLabel(label: string | undefined, fallback: string): string {
  return label || fallback.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function dsLabel(ds: Record<string, unknown>): string {
  return (ds.label as string) || humanLabel(undefined, ds.name as string);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
