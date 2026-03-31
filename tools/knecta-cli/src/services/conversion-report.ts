export type WarningSeverity = 'info' | 'warning' | 'error';

export interface ConversionWarning {
  severity: WarningSeverity;
  code: string;
  message: string;
  detail?: string;
}

export interface ConversionReport {
  warnings: ConversionWarning[];
  included: { datasets: string[]; relationships: string[]; metrics: number };
  skipped: { datasets: string[]; relationships: string[]; metrics: number };
}

export function createReport(): ConversionReport {
  return {
    warnings: [],
    included: { datasets: [], relationships: [], metrics: 0 },
    skipped: { datasets: [], relationships: [], metrics: 0 },
  };
}

export function addWarning(
  report: ConversionReport,
  severity: WarningSeverity,
  code: string,
  message: string,
  detail?: string,
): void {
  report.warnings.push({ severity, code, message, detail });
}

/**
 * Validate that relationship columns exist in the dataset fields.
 * Returns warnings for any column referenced in a join that isn't
 * in the field list of its dataset.
 */
export function validateRelationshipColumns(
  relationships: Array<Record<string, unknown>>,
  datasets: Array<Record<string, unknown>>,
  report: ConversionReport,
): void {
  const fieldSets = new Map<string, Set<string>>();
  for (const ds of datasets) {
    const dsName = ds.name as string;
    const fields = (ds.fields || []) as Array<Record<string, unknown>>;
    const fieldNames = new Set(fields.map((f) => f.name as string));
    fieldSets.set(dsName, fieldNames);
  }

  for (const rel of relationships) {
    const relName = rel.name as string;
    const from = rel.from as string;
    const to = rel.to as string;
    const fromCols = (rel.from_columns || []) as string[];
    const toCols = (rel.to_columns || []) as string[];

    const fromFields = fieldSets.get(from);
    const toFields = fieldSets.get(to);

    if (!fromFields) {
      addWarning(report, 'error', 'REL_MISSING_DATASET',
        `Relationship "${relName}" references unknown dataset "${from}"`,
        `Skipping this relationship.`);
      continue;
    }
    if (!toFields) {
      addWarning(report, 'error', 'REL_MISSING_DATASET',
        `Relationship "${relName}" references unknown dataset "${to}"`,
        `Skipping this relationship.`);
      continue;
    }

    for (const col of fromCols) {
      if (!fromFields.has(col)) {
        addWarning(report, 'info', 'REL_COL_NOT_IN_FIELDS',
          `Join column "${col}" used in relationship "${relName}" is not in "${from}" field list`,
          `Column exists in DB but not in semantic model fields. Join will use the raw DB column.`);
      }
    }
    for (const col of toCols) {
      if (!toFields.has(col)) {
        addWarning(report, 'info', 'REL_COL_NOT_IN_FIELDS',
          `Join column "${col}" used in relationship "${relName}" is not in "${to}" field list`,
          `Column exists in DB but not in semantic model fields. Join will use the raw DB column.`);
      }
    }
  }
}

/**
 * Detect datasets unreachable from the root via the relationship graph.
 */
export function findOrphanedDatasets(
  rootDataset: string,
  datasets: Array<Record<string, unknown>>,
  relationships: Array<Record<string, unknown>>,
): string[] {
  const dsNames = new Set(datasets.map((d) => d.name as string));
  const adjList = new Map<string, Set<string>>();
  for (const name of dsNames) adjList.set(name, new Set());

  for (const rel of relationships) {
    const from = rel.from as string;
    const to = rel.to as string;
    if (dsNames.has(from) && dsNames.has(to)) {
      adjList.get(from)!.add(to);
      adjList.get(to)!.add(from);
    }
  }

  const visited = new Set<string>([rootDataset]);
  const queue = [rootDataset];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const neighbor of adjList.get(current) || []) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  return [...dsNames].filter((name) => !visited.has(name));
}

/**
 * Check a remapped metric expression for unresolved table references.
 * Returns the list of table references that couldn't be mapped.
 */
export function findUnresolvedMetricRefs(
  expr: string,
  knownAliases: Set<string>,
): string[] {
  const tableRefPattern = /([a-zA-Z_][a-zA-Z0-9_.]*)\.[a-zA-Z_][a-zA-Z0-9_]*/g;
  const unresolved: string[] = [];
  let match;
  while ((match = tableRefPattern.exec(expr)) !== null) {
    const prefix = match[1];
    const parts = prefix.split('.');
    const topLevel = parts[0];
    if (
      !knownAliases.has(topLevel) &&
      !isSqlFunction(topLevel) &&
      !isSqlKeyword(topLevel)
    ) {
      unresolved.push(prefix);
    }
  }
  return [...new Set(unresolved)];
}

function isSqlFunction(name: string): boolean {
  const funcs = new Set([
    'sum', 'count', 'avg', 'min', 'max', 'coalesce', 'nullif',
    'case', 'when', 'then', 'else', 'end', 'distinct', 'cast', 'trim',
    'upper', 'lower', 'concat', 'substring', 'extract', 'date_trunc',
    'date_part', 'abs', 'round', 'floor', 'ceil', 'ceiling',
  ]);
  return funcs.has(name.toLowerCase());
}

function isSqlKeyword(name: string): boolean {
  const keywords = new Set([
    'and', 'or', 'not', 'in', 'is', 'null', 'true', 'false',
    'between', 'like', 'as', 'from', 'where', 'group', 'order', 'by',
    'having', 'limit', 'offset', 'union', 'all', 'select', 'asc', 'desc',
  ]);
  return keywords.has(name.toLowerCase());
}

/**
 * Detect which OSI fields are referenced inside aggregation functions
 * in metric expressions. Returns a set of field names that are "fact-like".
 */
export function detectFactFields(
  datasets: Array<Record<string, unknown>>,
  metrics: Array<Record<string, unknown>>,
): Set<string> {
  const factFields = new Set<string>();

  const aggPattern = /(?:SUM|AVG|MIN|MAX|COUNT|STDDEV|VARIANCE)\s*\(\s*(?:DISTINCT\s+)?(?:COALESCE\s*\(\s*)?([a-zA-Z_][a-zA-Z0-9_.]*)/gi;

  for (const metric of metrics) {
    const expr = extractMetricExpr(metric);
    if (!expr) continue;

    let match;
    while ((match = aggPattern.exec(expr)) !== null) {
      const ref = match[1];
      const parts = ref.split('.');
      const colName = parts[parts.length - 1];
      factFields.add(colName);
    }
  }

  return factFields;
}

function extractMetricExpr(metric: Record<string, unknown>): string | undefined {
  const raw = metric.expression ?? metric.calculation;
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw !== 'object') return undefined;
  const dialects = (raw as Record<string, unknown>).dialects as
    | Array<Record<string, unknown>>
    | undefined;
  if (!dialects?.length) return undefined;
  return dialects[0].expression as string;
}
