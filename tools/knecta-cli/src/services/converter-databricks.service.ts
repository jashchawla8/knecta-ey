import * as yaml from 'js-yaml';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

interface DatabricksMetricView {
  version: string;
  source: string;
  comment?: string;
  dimensions: Array<{ name: string; expr: string; comment?: string }>;
  measures: Array<{ name: string; expr: string; comment?: string }>;
}

/**
 * Convert an OSI semantic model into Databricks Metric View YAML files.
 * Produces one metric view per dataset (table).
 */
export function convertToDatabricksMetricViews(
  model: Record<string, unknown>,
  outputDir: string,
): string[] {
  const modelDef = (model as { semantic_model: Array<Record<string, unknown>> })
    .semantic_model?.[0];
  if (!modelDef) throw new Error('Invalid OSI model');

  const datasets = (modelDef.datasets || []) as Array<Record<string, unknown>>;
  const metrics = (modelDef.metrics || []) as Array<Record<string, unknown>>;
  const createdFiles: string[] = [];

  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  for (const dataset of datasets) {
    const dsName = dataset.name as string;
    const source = dataset.source as string;
    const fields = (dataset.fields || []) as Array<Record<string, unknown>>;
    const description = dataset.description as string | undefined;

    const dimensions: DatabricksMetricView['dimensions'] = [];
    const measures: DatabricksMetricView['measures'] = [];

    for (const field of fields) {
      const fieldName = field.name as string;
      const expr = extractExpression(field);
      const dim = field.dimension as Record<string, unknown> | undefined;
      const fieldDesc = field.description as string | undefined;

      dimensions.push({
        name: humanLabel(field.label as string | undefined, fieldName),
        expr: expr || fieldName,
        ...(fieldDesc ? { comment: fieldDesc } : {}),
      });

      if (dim?.is_time) {
        dimensions.push({
          name: `${humanLabel(field.label as string | undefined, fieldName)} (Month)`,
          expr: `DATE_TRUNC('MONTH', ${expr || fieldName})`,
        });
      }
    }

    const datasetMetrics = metrics.filter((m) => {
      const mExpr = extractMetricExpression(m);
      return mExpr && mExpr.toLowerCase().includes(dsName.toLowerCase() + '.');
    });

    const perTableMetrics = findPerTableMetrics(metrics, dsName, source);

    for (const metric of perTableMetrics) {
      const mName = metric.name as string;
      const mExpr = extractMetricExpression(metric);
      const mDesc = metric.description as string | undefined;

      if (mExpr) {
        const localExpr = stripTablePrefix(mExpr, dsName, source);
        measures.push({
          name: humanLabel(undefined, mName),
          expr: localExpr,
          ...(mDesc ? { comment: mDesc } : {}),
        });
      }
    }

    if (measures.length === 0) {
      addDefaultMeasure(measures);
    }

    const metricView: DatabricksMetricView = {
      version: '1.1',
      source,
      ...(description ? { comment: description } : {}),
      dimensions,
      measures,
    };

    const yamlStr = yaml.dump(metricView, {
      indent: 2,
      lineWidth: 120,
      noRefs: true,
      quotingType: '"',
    });

    const filename = `${dsName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_metric_view.yaml`;
    const filePath = join(outputDir, filename);
    writeFileSync(filePath, yamlStr, 'utf-8');
    createdFiles.push(filePath);
  }

  return createdFiles;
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

function findPerTableMetrics(
  allMetrics: Array<Record<string, unknown>>,
  datasetName: string,
  source: string,
): Array<Record<string, unknown>> {
  const dsLower = datasetName.toLowerCase();
  const srcParts = source.split('.');
  const schemaTable = srcParts.length >= 2
    ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}`.toLowerCase()
    : dsLower;

  return allMetrics.filter((m) => {
    const expr = extractMetricExpression(m);
    if (!expr) return false;
    const exprLower = expr.toLowerCase();
    return (
      exprLower.includes(`${dsLower}.`) ||
      exprLower.includes(`${schemaTable}.`)
    );
  });
}

function stripTablePrefix(expr: string, datasetName: string, source: string): string {
  const srcParts = source.split('.');
  const schemaTable = srcParts.length >= 2
    ? `${srcParts[srcParts.length - 2]}.${srcParts[srcParts.length - 1]}`
    : '';

  let result = expr;
  if (schemaTable) {
    result = result.replace(new RegExp(escapeRegex(schemaTable) + '\\.', 'gi'), '');
  }
  result = result.replace(new RegExp(escapeRegex(datasetName) + '\\.', 'gi'), '');
  return result;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function humanLabel(label: string | undefined, fallback: string): string {
  if (label) return label;
  return fallback
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function addDefaultMeasure(
  measures: DatabricksMetricView['measures'],
): void {
  measures.push({
    name: 'Row count',
    expr: 'COUNT(*)',
    comment: 'Total number of records',
  });
}
