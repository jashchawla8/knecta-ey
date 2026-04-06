import { Command } from 'commander';
import { resolve, dirname, basename } from 'node:path';
import { existsSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import inquirer from 'inquirer';
import * as yaml from 'js-yaml';
import { getConnection, listConnections } from '../config/store.js';
import { getChatModel } from '../services/llm.service.js';
import { generateSemanticModel } from '../services/model.service.js';
import {
  listDatabases,
  listSchemas,
  listTables,
} from '../services/discovery.service.js';
import { convertToDatabricksMetricView } from '../services/converter-databricks.service.js';
import { convertToSnowflakeSemanticView } from '../services/converter-snowflake.service.js';
import { buildSourceMappings } from '../services/source-remap.service.js';
import type { ConversionReport } from '../services/conversion-report.js';
import * as log from '../output/logger.js';
import { createSpinner } from '../output/spinner.js';
import { loadConfig } from '../config/store.js';

function getOutputDir(): string {
  const config = loadConfig();
  return config.outputDir || '.';
}

function listModelFiles(): string[] {
  const dir = getOutputDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(
    (f) => f.endsWith('.osi.yaml') || f.endsWith('.osi.json'),
  );
}

export function registerModelCommands(program: Command): void {
  const cmd = program
    .command('model')
    .description('Generate and manage semantic models');

  cmd
    .command('generate')
    .description('Generate a semantic model')
    .option('-c, --connection <name>', 'Connection name')
    .option('-d, --database <database>', 'Database name')
    .option('-s, --schemas <schemas>', 'Comma-separated schema names')
    .option('-t, --tables <tables>', 'Comma-separated table names (schema.table)')
    .option('-p, --provider <provider>', 'LLM provider (openai, anthropic, azure)')
    .option('-m, --model <model>', 'LLM model name')
    .option('-o, --output <path>', 'Output file path')
    .option('-f, --format <format>', 'Output format (yaml, json)', 'yaml')
    .option('-n, --name <name>', 'Model name')
    .option('-i, --instructions <text>', 'Custom instructions for the LLM')
    .action(async (opts) => {
      try {
        // Resolve connection
        let connName = opts.connection;
        if (!connName) {
          const connections = listConnections();
          if (connections.length === 0) {
            log.error("No connections saved. Use 'knecta connection add' first.");
            process.exitCode = 1;
            return;
          }
          const answer = await inquirer.prompt([
            {
              type: 'list',
              name: 'connection',
              message: 'Select a connection:',
              choices: connections.map((c) => ({
                name: `${c.name} (${c.dbType} @ ${c.host})`,
                value: c.name,
              })),
            },
          ]);
          connName = answer.connection;
        }

        const conn = getConnection(connName);
        if (!conn) {
          log.error(`Connection '${connName}' not found`);
          process.exitCode = 1;
          return;
        }

        // Resolve database
        let database = opts.database;
        if (!database) {
          const spinner = createSpinner('Listing databases...');
          spinner.start();
          const dbs = await listDatabases(conn);
          spinner.stop();
          const answer = await inquirer.prompt([
            {
              type: 'list',
              name: 'database',
              message: 'Select a database:',
              choices: dbs.map((d) => d.name),
            },
          ]);
          database = answer.database;
        }

        // Resolve schemas and tables
        let selectedTables: string[] = [];
        if (opts.tables) {
          selectedTables = opts.tables.split(',').map((t: string) => t.trim());
        } else {
          const spinner = createSpinner('Listing schemas...');
          spinner.start();
          const dbSchemas = await listSchemas(
            { ...conn, databaseName: database },
            database,
          );
          spinner.stop();

          let schemaNames: string[];
          if (opts.schemas) {
            schemaNames = opts.schemas.split(',').map((s: string) => s.trim());
          } else {
            const answer = await inquirer.prompt([
              {
                type: 'checkbox',
                name: 'schemas',
                message: 'Select schemas to include:',
                choices: dbSchemas.map((s) => s.name),
                validate: (v: string[]) =>
                  v.length > 0 ? true : 'Select at least one schema',
              },
            ]);
            schemaNames = answer.schemas;
          }

          const tableSpinner = createSpinner('Listing tables...');
          tableSpinner.start();
          const allTables: Array<{ fqn: string; name: string; schema: string; rows?: number }> = [];
          for (const schema of schemaNames) {
            const tables = await listTables(
              { ...conn, databaseName: database },
              database,
              schema,
            );
            for (const t of tables) {
              allTables.push({
                fqn: `${schema}.${t.name}`,
                name: t.name,
                schema,
                rows: t.rowCountEstimate,
              });
            }
          }
          tableSpinner.stop();

          const answer = await inquirer.prompt([
            {
              type: 'checkbox',
              name: 'tables',
              message: `Select tables (${allTables.length} available):`,
              choices: allTables.map((t) => ({
                name: `${t.fqn}${t.rows != null ? ` (~${t.rows} rows)` : ''}`,
                value: t.fqn,
                checked: true,
              })),
              validate: (v: string[]) =>
                v.length > 0 ? true : 'Select at least one table',
            },
          ]);
          selectedTables = answer.tables;
        }

        // Resolve LLM
        const llm = getChatModel(opts.provider, opts.model);

        // Resolve output path
        const ext = opts.format === 'json' ? 'json' : 'yaml';
        const defaultName = (opts.name || database)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        const outputPath = opts.output || resolve(getOutputDir(), `${defaultName}.osi.${ext}`);

        log.blank();
        log.heading('Semantic Model Generation');
        log.label('Connection', conn.name);
        log.label('Database', database);
        log.label('Tables', `${selectedTables.length} selected`);
        log.label('Output', outputPath);
        log.blank();

        const startTime = Date.now();
        let currentSpinner = createSpinner('Starting...');
        currentSpinner.start();

        const { model, tokensUsed } = await generateSemanticModel({
          connection: conn,
          database,
          schemas: [...new Set(selectedTables.map((t) => t.split('.')[0]))],
          tables: selectedTables,
          llm,
          modelName: opts.name,
          instructions: opts.instructions,
          outputPath,
          format: opts.format === 'json' ? 'json' : 'yaml',
          onProgress: (event) => {
            if (event.step === 'Table complete') {
              currentSpinner.succeed(
                `${event.detail} (${event.tableIndex}/${event.totalTables})`,
              );
              if (event.tableIndex! < event.totalTables!) {
                currentSpinner = createSpinner(
                  `Phase ${event.phase}: Processing tables...`,
                );
                currentSpinner.start();
              }
            } else if (event.step === 'Table failed') {
              currentSpinner.fail(
                `${event.table}: ${event.detail} (${event.tableIndex}/${event.totalTables})`,
              );
              if (event.tableIndex! < event.totalTables!) {
                currentSpinner = createSpinner(
                  `Phase ${event.phase}: Processing tables...`,
                );
                currentSpinner.start();
              }
            } else {
              currentSpinner.text = `Phase ${event.phase}: ${event.step}`;
            }
          },
        });

        currentSpinner.succeed('Model assembled');
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

        const modelDef = model.semantic_model[0];
        log.blank();
        log.success('Semantic model generated successfully!');
        log.label('Name', modelDef.name);
        log.label('Datasets', String(modelDef.datasets.length));
        log.label(
          'Fields',
          String(modelDef.datasets.reduce((s, d) => s + (d.fields?.length || 0), 0)),
        );
        log.label('Relationships', String(modelDef.relationships?.length || 0));
        log.label('Metrics', String(modelDef.metrics?.length || 0));
        log.label('Tokens', `${tokensUsed.prompt} prompt / ${tokensUsed.completion} completion`);
        log.label('Time', `${elapsed}s`);
        log.label('Saved to', outputPath);
      } catch (err) {
        log.error(err instanceof Error ? err.message : 'Generation failed');
        process.exitCode = 1;
      }
    });

  cmd
    .command('list')
    .description('List generated models')
    .action(() => {
      const files = listModelFiles();
      if (files.length === 0) {
        log.info('No model files found. Use "knecta model generate" to create one.');
        return;
      }
      log.heading(`${files.length} model file(s)`);
      log.blank();
      for (const f of files) {
        console.log(`  ${f}`);
      }
    });

  cmd
    .command('show')
    .argument('<file>', 'Model file path')
    .description('Show model summary')
    .action((file: string) => {
      const filePath = resolve(file);
      if (!existsSync(filePath)) {
        log.error(`File not found: ${filePath}`);
        process.exitCode = 1;
        return;
      }
      try {
        const raw = readFileSync(filePath, 'utf-8');
        const model = filePath.endsWith('.yaml') || filePath.endsWith('.yml')
          ? (yaml.load(raw) as Record<string, unknown>)
          : JSON.parse(raw);

        const def = (model as { semantic_model: Array<Record<string, unknown>> })
          .semantic_model?.[0];
        if (!def) {
          log.error('Invalid model file: missing semantic_model');
          return;
        }

        const datasets = (def.datasets as Array<{ name: string; fields?: unknown[] }>) || [];
        const relationships = (def.relationships as unknown[]) || [];
        const metrics = (def.metrics as unknown[]) || [];

        log.heading(String(def.name || 'Unnamed Model'));
        log.blank();
        log.label('Description', String(def.description || '(none)'));
        log.label('Datasets', String(datasets.length));
        log.label(
          'Fields',
          String(datasets.reduce((s, d) => s + (d.fields?.length || 0), 0)),
        );
        log.label('Relationships', String(relationships.length));
        log.label('Metrics', String(metrics.length));
        log.blank();
        log.heading('Datasets');
        for (const ds of datasets) {
          console.log(`  ${ds.name} (${ds.fields?.length || 0} fields)`);
        }
      } catch (err) {
        log.error(err instanceof Error ? err.message : 'Failed to read model');
        process.exitCode = 1;
      }
    });

  cmd
    .command('export')
    .argument('<file>', 'Model file path')
    .option('-f, --format <format>', 'Output format (yaml, json)', 'yaml')
    .option('-o, --output <path>', 'Output file path')
    .description('Export model as YAML or JSON')
    .action((file: string, opts: { format: string; output?: string }) => {
      const filePath = resolve(file);
      if (!existsSync(filePath)) {
        log.error(`File not found: ${filePath}`);
        process.exitCode = 1;
        return;
      }
      try {
        const raw = readFileSync(filePath, 'utf-8');
        const model =
          filePath.endsWith('.yaml') || filePath.endsWith('.yml')
            ? yaml.load(raw)
            : JSON.parse(raw);

        const converted =
          opts.format === 'json'
            ? JSON.stringify(model, null, 2)
            : yaml.dump(model, { indent: 2, lineWidth: 120, noRefs: true });

        if (opts.output) {
          writeFileSync(resolve(opts.output), converted, 'utf-8');
          log.success(`Exported to ${opts.output}`);
        } else {
          console.log(converted);
        }
      } catch (err) {
        log.error(err instanceof Error ? err.message : 'Export failed');
        process.exitCode = 1;
      }
    });

  cmd
    .command('delete')
    .argument('<file>', 'Model file path')
    .description('Delete a model file')
    .action(async (file: string) => {
      const filePath = resolve(file);
      if (!existsSync(filePath)) {
        log.error(`File not found: ${filePath}`);
        process.exitCode = 1;
        return;
      }
      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message: `Delete ${file}?`,
          default: false,
        },
      ]);
      if (!confirm) {
        log.info('Cancelled');
        return;
      }
      unlinkSync(filePath);
      log.success(`Deleted ${file}`);
    });

  cmd
    .command('convert')
    .argument('<file>', 'OSI model file path')
    .description('Convert OSI model to Databricks Metric View or Snowflake Semantic View')
    .option('-t, --target <target>', 'Target platform (databricks, snowflake)')
    .option('-o, --output <path>', 'Output file path')
    .option('-p, --primary <dataset>', 'Primary (fact) table name (Databricks only)')
    .option('--remap-from <prefix>', 'Source prefix to replace')
    .option('--remap-to <prefix>', 'Replacement source prefix')
    .action(async (file: string, opts: {
      target?: string;
      output?: string;
      primary?: string;
      remapFrom?: string;
      remapTo?: string;
    }) => {
      const filePath = resolve(file);
      if (!existsSync(filePath)) {
        log.error(`File not found: ${filePath}`);
        process.exitCode = 1;
        return;
      }

      try {
        const raw = readFileSync(filePath, 'utf-8');
        const model = (filePath.endsWith('.yaml') || filePath.endsWith('.yml')
          ? yaml.load(raw)
          : JSON.parse(raw)) as Record<string, unknown>;

        const sm = (model as { semantic_model?: Array<Record<string, unknown>> }).semantic_model;
        if (!sm?.length) { log.error('Invalid OSI model'); process.exitCode = 1; return; }
        const datasets = (sm[0].datasets || []) as Array<Record<string, unknown>>;

        let target = opts.target;
        if (!target) {
          const answer = await inquirer.prompt([{
            type: 'list', name: 'target', message: 'Convert to which platform?',
            choices: [
              { name: 'Databricks Metric View', value: 'databricks' },
              { name: 'Snowflake Semantic View (Cortex Analyst)', value: 'snowflake' },
            ],
          }]);
          target = answer.target;
        }

        const sourceMappings = buildSourceMappings(
          datasets,
          opts.remapFrom || undefined,
          opts.remapTo || undefined,
        );

        const modelBase = basename(filePath).replace(/\.osi\.(yaml|json)$/i, '');

        if (target === 'databricks') {
          let primary = opts.primary;
          if (!primary) {
            const answer = await inquirer.prompt([{
              type: 'list', name: 'primary', message: 'Primary (fact) table:',
              choices: datasets.map((ds) => ds.name as string),
            }]);
            primary = answer.primary;
          }
          const outPath = opts.output || resolve(dirname(filePath), `${modelBase}_databricks_metric_view.yaml`);
          const result = convertToDatabricksMetricView(model, outPath, primary!, sourceMappings);
          log.blank();
          log.success('Databricks Metric View created');
          log.label('Primary source', result.primarySource);
          log.label('Joins', String(result.joinCount));
          log.label('Dimensions', String(result.dimensionCount));
          log.label('Measures', String(result.measureCount));
          log.label('Saved to', result.filePath);
          printConversionReport(result.report);
        } else if (target === 'snowflake') {
          const outPath = opts.output || resolve(dirname(filePath), `${modelBase}_snowflake_semantic_view.yaml`);
          const result = convertToSnowflakeSemanticView(model, outPath, sourceMappings);
          log.blank();
          log.success('Snowflake Semantic View created');
          log.label('Tables', String(result.tableCount));
          log.label('Relationships', String(result.relationshipCount));
          log.label('Metrics', String(result.metricCount));
          log.label('Saved to', result.filePath);
          printConversionReport(result.report);
        } else {
          log.error(`Unknown target: ${target}. Use "databricks" or "snowflake".`);
          process.exitCode = 1;
        }
      } catch (err) {
        log.error(err instanceof Error ? err.message : 'Conversion failed');
        process.exitCode = 1;
      }
    });

  cmd
    .command('validate')
    .argument('<file>', 'Model file path')
    .description('Validate a model file against OSI spec')
    .action((file: string) => {
      const filePath = resolve(file);
      if (!existsSync(filePath)) {
        log.error(`File not found: ${filePath}`);
        process.exitCode = 1;
        return;
      }
      try {
        const raw = readFileSync(filePath, 'utf-8');
        const model =
          filePath.endsWith('.yaml') || filePath.endsWith('.yml')
            ? (yaml.load(raw) as Record<string, unknown>)
            : JSON.parse(raw);

        const issues: string[] = [];

        if (!model || typeof model !== 'object') {
          issues.push('Root must be an object');
        } else {
          const m = model as Record<string, unknown>;
          if (!Array.isArray(m.semantic_model)) {
            issues.push('Missing "semantic_model" array');
          } else if (m.semantic_model.length === 0) {
            issues.push('"semantic_model" array is empty');
          } else {
            const def = m.semantic_model[0] as Record<string, unknown>;
            if (!def.name) issues.push('Model is missing "name"');
            if (!Array.isArray(def.datasets))
              issues.push('Model is missing "datasets" array');
            else {
              for (const ds of def.datasets as Array<Record<string, unknown>>) {
                if (!ds.name) issues.push('Dataset missing "name"');
                if (!ds.source) issues.push(`Dataset ${ds.name}: missing "source"`);
                if (!Array.isArray(ds.fields) || ds.fields.length === 0)
                  issues.push(`Dataset ${ds.name}: no fields`);
              }
            }
          }
        }

        if (issues.length === 0) {
          log.success('Model is valid');
        } else {
          log.warn(`${issues.length} issue(s) found:`);
          for (const issue of issues) {
            console.log(`  - ${issue}`);
          }
          process.exitCode = 1;
        }
      } catch (err) {
        log.error(err instanceof Error ? err.message : 'Validation failed');
        process.exitCode = 1;
      }
    });
}

function printConversionReport(report: ConversionReport): void {
  if (report.warnings.length === 0) return;

  log.blank();
  log.heading('Conversion Report');

  if (report.skipped.datasets.length > 0) {
    log.label('Skipped datasets', report.skipped.datasets.join(', '));
  }
  if (report.skipped.metrics > 0) {
    log.label('Skipped metrics', String(report.skipped.metrics));
  }

  const errors = report.warnings.filter((w) => w.severity === 'error');
  const warnings = report.warnings.filter((w) => w.severity === 'warning');
  const infos = report.warnings.filter((w) => w.severity === 'info');

  for (const w of errors) {
    log.error(w.message);
    if (w.detail) log.dim(`  ${w.detail}`);
  }
  for (const w of warnings) {
    log.warn(w.message);
    if (w.detail) log.dim(`  ${w.detail}`);
  }
  for (const w of infos) {
    log.info(w.message);
    if (w.detail) log.dim(`  ${w.detail}`);
  }
}
