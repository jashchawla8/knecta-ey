/**
 * Shared utility for remapping OSI model source paths to a different
 * catalog/database/schema naming convention (e.g., Postgres → Databricks).
 */

export interface SourceMapping {
  originalSource: string;
  remappedSource: string;
  datasetName: string;
}

/**
 * Build source mappings for every dataset, applying the user-provided
 * pattern replacement. If no remap is requested, the original sources
 * are returned unchanged.
 */
export function buildSourceMappings(
  datasets: Array<Record<string, unknown>>,
  remapFrom?: string,
  remapTo?: string,
): SourceMapping[] {
  return datasets.map((ds) => {
    const name = ds.name as string;
    const original = ds.source as string;
    let remapped = original;
    if (remapFrom && remapTo) {
      remapped = original.replace(new RegExp(escapeRegex(remapFrom), 'g'), remapTo);
    }
    return { originalSource: original, remappedSource: remapped, datasetName: name };
  });
}

/**
 * Apply individual overrides on top of pattern-based mappings.
 */
export function applyIndividualOverrides(
  mappings: SourceMapping[],
  overrides: Record<string, string>,
): SourceMapping[] {
  return mappings.map((m) => {
    const override = overrides[m.datasetName];
    return override
      ? { ...m, remappedSource: override }
      : m;
  });
}

/**
 * Extract the common prefix shared by all source paths.
 * e.g., ["energy_ops.upstream.equipment", "energy_ops.upstream.well"]
 * → "energy_ops.upstream"
 */
export function detectCommonPrefix(sources: string[]): string {
  if (sources.length === 0) return '';
  const parts = sources.map((s) => s.split('.'));
  const minLen = Math.min(...parts.map((p) => p.length));
  const common: string[] = [];
  for (let i = 0; i < minLen - 1; i++) {
    const segment = parts[0][i];
    if (parts.every((p) => p[i] === segment)) {
      common.push(segment);
    } else {
      break;
    }
  }
  return common.join('.');
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
