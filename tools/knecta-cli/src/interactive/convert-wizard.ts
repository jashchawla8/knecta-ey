import { resolve, dirname, basename } from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import inquirer from 'inquirer';
import * as yaml from 'js-yaml';
import * as log from '../output/logger.js';
import { loadConfig } from '../config/store.js';
import { convertToDatabricksMetricViews } from '../services/converter-databricks.service.js';
import { convertToSnowflakeSemanticView } from '../services/converter-snowflake.service.js';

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
        choices: candidates.map((f) => ({
          name: basename(f),
          value: f,
        })),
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
        { name: 'Databricks Metric Views', value: 'databricks' },
        { name: 'Snowflake Semantic View (Cortex Analyst)', value: 'snowflake' },
      ],
    },
  ]);

  try {
    const raw = readFileSync(absPath, 'utf-8');
    const model = (absPath.endsWith('.yaml') || absPath.endsWith('.yml')
      ? yaml.load(raw)
      : JSON.parse(raw)) as Record<string, unknown>;

    if (target === 'databricks') {
      await convertDatabricksFlow(model, absPath);
    } else {
      await convertSnowflakeFlow(model, absPath);
    }
  } catch (err) {
    log.error(err instanceof Error ? err.message : 'Conversion failed');
  }
}

async function convertDatabricksFlow(
  model: Record<string, unknown>,
  sourcePath: string,
): Promise<void> {
  const modelBase = basename(sourcePath).replace(/\.osi\.(yaml|json)$/i, '');
  const defaultDir = resolve(dirname(sourcePath), `${modelBase}_databricks_metric_views`);

  const { outDir } = await inquirer.prompt([
    {
      type: 'input',
      name: 'outDir',
      message: 'Output directory for metric view files:',
      default: defaultDir,
    },
  ]);

  const files = convertToDatabricksMetricViews(model, resolve(outDir));

  log.blank();
  log.success(`Created ${files.length} Databricks Metric View file(s):`);
  for (const f of files) {
    log.info(`  ${basename(f)}`);
  }
  log.label('Location', resolve(outDir));
}

async function convertSnowflakeFlow(
  model: Record<string, unknown>,
  sourcePath: string,
): Promise<void> {
  const modelBase = basename(sourcePath).replace(/\.osi\.(yaml|json)$/i, '');
  const defaultOut = resolve(dirname(sourcePath), `${modelBase}_snowflake_semantic_view.yaml`);

  const { dbName, outPath } = await inquirer.prompt([
    {
      type: 'input',
      name: 'dbName',
      message: 'Snowflake database name (for base_table references):',
      validate: (v: string) => v.trim().length > 0 || 'Database name is required',
    },
    {
      type: 'input',
      name: 'outPath',
      message: 'Output file path:',
      default: defaultOut,
    },
  ]);

  const created = convertToSnowflakeSemanticView(model, resolve(outPath), dbName);

  log.blank();
  log.success('Created Snowflake Semantic View');
  log.label('Saved to', created);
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
