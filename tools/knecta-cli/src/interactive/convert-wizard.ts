import { resolve, dirname, basename } from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import inquirer from 'inquirer';
import * as yaml from 'js-yaml';
import * as log from '../output/logger.js';
import { loadConfig } from '../config/store.js';
import {
  convertToDatabricksMetricView,
  type DatabricksConvertResult,
} from '../services/converter-databricks.service.js';
import {
  convertToSnowflakeSemanticView,
  type SnowflakeConvertResult,
} from '../services/converter-snowflake.service.js';
import {
  buildSourceMappings,
  applyIndividualOverrides,
  detectCommonPrefix,
  type SourceMapping,
} from '../services/source-remap.service.js';
import {
  findOrphanedDatasets,
  type ConversionReport,
} from '../services/conversion-report.js';

export async function convertWizard(preselectedFile?: string): Promise<void> {
  let filePath = preselectedFile;

  if (!filePath) {
    const outputDir = loadConfig().outputDir || '.';
    const candidates = findModelFiles(outputDir);

    if (candidates.length === 0) {
      log.info('No .osi.yaml or .osi.json model files found.');
      log.info('Generate one first with "Generate Semantic Model".');
      return;
    }

    const { selectedFile } = await inquirer.prompt([
      {
        type: 'list',
        name: 'selectedFile',
        message: 'Select an OSI model file to convert:',
        choices: candidates.map((f) => ({ name: basename(f), value: f })),
      },
    ]);
    filePath = selectedFile;
  }

  const absPath = resolve(filePath!);
  if (!existsSync(absPath)) {
    log.error(`File not found: ${absPath}`);
    return;
  }

  const { target } = await inquirer.prompt([
    {
      type: 'list',
      name: 'target',
      message: 'Convert to which platform?',
      choices: [
        { name: 'Databricks Metric View', value: 'databricks' },
        { name: 'Snowflake Semantic View (Cortex Analyst)', value: 'snowflake' },
      ],
    },
  ]);

  try {
    const raw = readFileSync(absPath, 'utf-8');
    const model = (absPath.endsWith('.yaml') || absPath.endsWith('.yml')
      ? yaml.load(raw)
      : JSON.parse(raw)) as Record<string, unknown>;

    const datasets = getDatasets(model);
    const sourceMappings = await sourceRemapFlow(datasets);

    if (target === 'databricks') {
      await databricksFlow(model, absPath, datasets, sourceMappings);
    } else {
      await snowflakeFlow(model, absPath, sourceMappings);
    }
  } catch (err) {
    log.error(err instanceof Error ? err.message : 'Conversion failed');
  }
}

// ── Source Remapping Flow ────────────────────────────────────────────────────

async function sourceRemapFlow(
  datasets: Array<Record<string, unknown>>,
): Promise<SourceMapping[]> {
  const sources = datasets.map((ds) => ds.source as string);
  const commonPrefix = detectCommonPrefix(sources);

  log.blank();
  log.heading('Source Mapping');
  log.dim('Current table sources in the model:');
  for (const ds of datasets) {
    log.info(`  ${ds.name}  →  ${ds.source}`);
  }
  log.blank();

  if (commonPrefix) {
    log.dim(`Detected common prefix: "${commonPrefix}"`);
  }

  const { wantRemap } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'wantRemap',
      message: 'Remap source paths? (e.g., Postgres → Databricks catalog)',
      default: false,
    },
  ]);

  if (!wantRemap) {
    return buildSourceMappings(datasets);
  }

  const { remapMode } = await inquirer.prompt([
    {
      type: 'list',
      name: 'remapMode',
      message: 'Remap method:',
      choices: [
        {
          name: `Replace prefix "${commonPrefix || '<prefix>'}" with a new one (all tables at once)`,
          value: 'pattern',
        },
        { name: 'Set each table source individually', value: 'individual' },
      ],
    },
  ]);

  if (remapMode === 'pattern') {
    const { fromPrefix, toPrefix } = await inquirer.prompt([
      {
        type: 'input',
        name: 'fromPrefix',
        message: 'Replace this prefix:',
        default: commonPrefix || '',
        validate: (v: string) => v.trim().length > 0 || 'Required',
      },
      {
        type: 'input',
        name: 'toPrefix',
        message: 'With this prefix:',
        validate: (v: string) => v.trim().length > 0 || 'Required',
      },
    ]);

    const mappings = buildSourceMappings(datasets, fromPrefix.trim(), toPrefix.trim());

    log.blank();
    log.dim('Preview:');
    for (const m of mappings) {
      log.info(`  ${m.datasetName}:  ${m.originalSource}  →  ${m.remappedSource}`);
    }
    log.blank();

    const { confirmRemap } = await inquirer.prompt([
      { type: 'confirm', name: 'confirmRemap', message: 'Look good?', default: true },
    ]);

    if (!confirmRemap) {
      return sourceRemapFlow(datasets);
    }

    const { wantTweak } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'wantTweak',
        message: 'Tweak any individual table sources?',
        default: false,
      },
    ]);

    if (wantTweak) {
      const overrides = await collectIndividualOverrides(mappings);
      return applyIndividualOverrides(mappings, overrides);
    }

    return mappings;
  }

  const mappings = buildSourceMappings(datasets);
  const overrides: Record<string, string> = {};

  for (const m of mappings) {
    const { newSource } = await inquirer.prompt([
      {
        type: 'input',
        name: 'newSource',
        message: `Source for "${m.datasetName}" (current: ${m.originalSource}):`,
        default: m.originalSource,
      },
    ]);
    if (newSource.trim() !== m.originalSource) {
      overrides[m.datasetName] = newSource.trim();
    }
  }

  return applyIndividualOverrides(mappings, overrides);
}

async function collectIndividualOverrides(
  mappings: SourceMapping[],
): Promise<Record<string, string>> {
  const overrides: Record<string, string> = {};

  const { tablesToTweak } = await inquirer.prompt([
    {
      type: 'checkbox',
      name: 'tablesToTweak',
      message: 'Which tables to adjust?',
      choices: mappings.map((m) => ({
        name: `${m.datasetName} → ${m.remappedSource}`,
        value: m.datasetName,
      })),
    },
  ]);

  for (const dsName of tablesToTweak as string[]) {
    const current = mappings.find((m) => m.datasetName === dsName)!;
    const { newSource } = await inquirer.prompt([
      {
        type: 'input',
        name: 'newSource',
        message: `New source for "${dsName}":`,
        default: current.remappedSource,
      },
    ]);
    overrides[dsName] = newSource.trim();
  }

  return overrides;
}

// ── Databricks Flow ──────────────────────────────────────────────────────────

async function databricksFlow(
  model: Record<string, unknown>,
  sourcePath: string,
  datasets: Array<Record<string, unknown>>,
  sourceMappings: SourceMapping[],
): Promise<void> {
  const { primaryDataset } = await inquirer.prompt([
    {
      type: 'list',
      name: 'primaryDataset',
      message: 'Select the primary (fact) table for the metric view:',
      choices: datasets.map((ds) => {
        const fields = (ds.fields as unknown[] || []).length;
        return {
          name: `${ds.name} (${fields} fields)`,
          value: ds.name as string,
        };
      }),
    },
  ]);

  // ── Pre-check: warn about orphans and let user decide ────────────────────
  const relationships = getRelationships(model);
  const orphans = findOrphanedDatasets(primaryDataset, datasets, relationships);
  let excludeOrphans = true;

  if (orphans.length > 0) {
    log.blank();
    log.warn(`${orphans.length} dataset(s) cannot be reached from "${primaryDataset}" via relationships:`);
    for (const name of orphans) {
      log.info(`  - ${name}`);
    }
    log.dim('These tables have no join path to the primary table.');
    log.blank();

    const { orphanAction } = await inquirer.prompt([
      {
        type: 'list',
        name: 'orphanAction',
        message: 'What to do with unreachable datasets?',
        choices: [
          { name: 'Exclude them (recommended — avoids broken joins)', value: 'exclude' },
          { name: 'Include anyway (dimensions/measures added but no join — may fail)', value: 'include' },
        ],
      },
    ]);
    excludeOrphans = orphanAction === 'exclude';
  }

  const modelBase = basename(sourcePath).replace(/\.osi\.(yaml|json)$/i, '');
  const defaultOut = resolve(dirname(sourcePath), `${modelBase}_databricks_metric_view.yaml`);

  const { outPath } = await inquirer.prompt([
    { type: 'input', name: 'outPath', message: 'Output file:', default: defaultOut },
  ]);

  const result: DatabricksConvertResult = convertToDatabricksMetricView(
    model, resolve(outPath), primaryDataset, sourceMappings, excludeOrphans,
  );

  log.blank();
  log.success('Created Databricks Metric View');
  log.label('Primary source', result.primarySource);
  log.label('Joins', String(result.joinCount));
  log.label('Dimensions', String(result.dimensionCount));
  log.label('Measures', String(result.measureCount));
  log.label('Saved to', result.filePath);

  printReport(result.report);
}

// ── Snowflake Flow ───────────────────────────────────────────────────────────

async function snowflakeFlow(
  model: Record<string, unknown>,
  sourcePath: string,
  sourceMappings: SourceMapping[],
): Promise<void> {
  const modelBase = basename(sourcePath).replace(/\.osi\.(yaml|json)$/i, '');
  const defaultOut = resolve(dirname(sourcePath), `${modelBase}_snowflake_semantic_view.yaml`);

  const { outPath } = await inquirer.prompt([
    { type: 'input', name: 'outPath', message: 'Output file:', default: defaultOut },
  ]);

  const result: SnowflakeConvertResult = convertToSnowflakeSemanticView(
    model, resolve(outPath), sourceMappings,
  );

  log.blank();
  log.success('Created Snowflake Semantic View');
  log.label('Tables', String(result.tableCount));
  log.label('Relationships', String(result.relationshipCount));
  log.label('Metrics', String(result.metricCount));
  log.label('Saved to', result.filePath);

  printReport(result.report);
}

// ── Report Printer ───────────────────────────────────────────────────────────

function printReport(report: ConversionReport): void {
  const errors = report.warnings.filter((w) => w.severity === 'error');
  const warnings = report.warnings.filter((w) => w.severity === 'warning');
  const infos = report.warnings.filter((w) => w.severity === 'info');

  if (report.warnings.length === 0) {
    log.blank();
    log.success('No issues detected.');
    return;
  }

  log.blank();
  log.heading('Conversion Report');

  if (report.skipped.datasets.length > 0) {
    log.label('Skipped datasets', report.skipped.datasets.join(', '));
  }
  if (report.skipped.relationships.length > 0) {
    log.label('Skipped relationships', report.skipped.relationships.join(', '));
  }
  if (report.skipped.metrics > 0) {
    log.label('Skipped metrics', String(report.skipped.metrics));
  }

  if (errors.length > 0) {
    log.blank();
    log.error(`${errors.length} error(s):`);
    for (const w of errors) {
      console.log(`    ${w.message}`);
      if (w.detail) log.dim(`      ${w.detail}`);
    }
  }

  if (warnings.length > 0) {
    log.blank();
    log.warn(`${warnings.length} warning(s):`);
    for (const w of warnings) {
      console.log(`    ${w.message}`);
      if (w.detail) log.dim(`      ${w.detail}`);
    }
  }

  if (infos.length > 0) {
    log.blank();
    log.info(`${infos.length} note(s):`);
    for (const w of infos) {
      console.log(`    ${w.message}`);
      if (w.detail) log.dim(`      ${w.detail}`);
    }
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function getDatasets(model: Record<string, unknown>): Array<Record<string, unknown>> {
  const sm = (model as { semantic_model?: Array<Record<string, unknown>> }).semantic_model;
  if (!sm?.length) throw new Error('Invalid OSI model');
  return (sm[0].datasets || []) as Array<Record<string, unknown>>;
}

function getRelationships(model: Record<string, unknown>): Array<Record<string, unknown>> {
  const sm = (model as { semantic_model?: Array<Record<string, unknown>> }).semantic_model;
  if (!sm?.length) return [];
  return (sm[0].relationships || []) as Array<Record<string, unknown>>;
}

function findModelFiles(dir: string): string[] {
  const absDir = resolve(dir);
  if (!existsSync(absDir)) return [];
  try {
    return readdirSync(absDir)
      .filter((f) => f.endsWith('.osi.yaml') || f.endsWith('.osi.json'))
      .map((f) => resolve(absDir, f));
  } catch {
    return [];
  }
}
