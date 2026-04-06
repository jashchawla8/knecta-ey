import { resolve } from 'node:path';
import inquirer from 'inquirer';
import { listConnections, getConnection, loadConfig } from '../config/store.js';
import { getChatModel } from '../services/llm.service.js';
import { generateSemanticModel } from '../services/model.service.js';
import {
  listDatabases,
  listSchemas,
  listTables,
} from '../services/discovery.service.js';
import * as log from '../output/logger.js';
import { createSpinner } from '../output/spinner.js';
import { loadEnvConfig } from '../config/env.js';
import { convertWizard } from './convert-wizard.js';

export async function modelWizard(): Promise<void> {
  const connections = listConnections();
  if (connections.length === 0) {
    log.info("No connections. Use 'Manage Connections' first.");
    return;
  }

  // Step 1: Connection
  const { connName } = await inquirer.prompt([
    {
      type: 'list',
      name: 'connName',
      message: 'Select connection:',
      choices: connections.map((c) => ({
        name: `${c.name} (${c.dbType} @ ${c.host})`,
        value: c.name,
      })),
    },
  ]);
  const conn = getConnection(connName)!;

  // Step 2: Database
  const dbSpinner = createSpinner('Listing databases...');
  dbSpinner.start();
  const databases = await listDatabases(conn);
  dbSpinner.stop();

  const { database } = await inquirer.prompt([
    {
      type: 'list',
      name: 'database',
      message: 'Select database:',
      choices: databases.map((d) => d.name),
    },
  ]);

  // Step 3: Schemas
  const schemaSpinner = createSpinner('Listing schemas...');
  schemaSpinner.start();
  const dbSchemas = await listSchemas({ ...conn, databaseName: database }, database);
  schemaSpinner.stop();

  const { selectedSchemas } = await inquirer.prompt([
    {
      type: 'checkbox',
      name: 'selectedSchemas',
      message: 'Select schemas:',
      choices: dbSchemas.map((s) => s.name),
      validate: (v: string[]) =>
        v.length > 0 ? true : 'Select at least one',
    },
  ]);

  // Step 4: Tables
  const tableSpinner = createSpinner('Listing tables...');
  tableSpinner.start();
  const allTables: Array<{ fqn: string; rows?: number }> = [];
  for (const schema of selectedSchemas) {
    const tables = await listTables(
      { ...conn, databaseName: database },
      database,
      schema,
    );
    for (const t of tables) {
      allTables.push({
        fqn: `${schema}.${t.name}`,
        rows: t.rowCountEstimate,
      });
    }
  }
  tableSpinner.stop();

  const { selectedTables } = await inquirer.prompt([
    {
      type: 'checkbox',
      name: 'selectedTables',
      message: `Select tables (${allTables.length} available):`,
      choices: allTables.map((t) => ({
        name: `${t.fqn}${t.rows != null ? ` (~${t.rows} rows)` : ''}`,
        value: t.fqn,
        checked: true,
      })),
      validate: (v: string[]) =>
        v.length > 0 ? true : 'Select at least one',
    },
  ]);

  // Step 5: LLM provider
  const env = loadEnvConfig();
  const config = loadConfig();
  const availableProviders: string[] = [];
  if (env.openaiApiKey) availableProviders.push('openai');
  if (env.anthropicApiKey) availableProviders.push('anthropic');
  if (env.azureOpenaiApiKey) availableProviders.push('azure');
  if (env.eyIncubatorApiKey) availableProviders.push('ey_incubator');
  if (availableProviders.length === 0) {
    log.error(
      'No LLM provider configured. Set OPENAI_API_KEY, ANTHROPIC_API_KEY, AZURE_OPENAI_API_KEY, or EY_INCUBATOR_API_KEY.',
    );
    return;
  }

  let provider: string;
  if (availableProviders.length === 1) {
    provider = availableProviders[0];
    log.info(`Using ${provider} (only configured provider)`);
  } else {
    const answer = await inquirer.prompt([
      {
        type: 'list',
        name: 'provider',
        message: 'Select LLM provider:',
        choices: availableProviders,
        default: config.defaultProvider || env.llmProvider,
      },
    ]);
    provider = answer.provider;
  }

  // Step 6: Options
  const { modelName, instructions, format } = await inquirer.prompt([
    {
      type: 'input',
      name: 'modelName',
      message: 'Model name:',
      default: `${database} Semantic Model`,
    },
    {
      type: 'input',
      name: 'instructions',
      message: 'Custom instructions (optional):',
    },
    {
      type: 'list',
      name: 'format',
      message: 'Output format:',
      choices: ['yaml', 'json'],
      default: 'yaml',
    },
  ]);

  const ext = format === 'json' ? 'json' : 'yaml';
  const defaultFileName = database.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const outputDir = config.outputDir || '.';
  const outputPath = resolve(outputDir, `${defaultFileName}.osi.${ext}`);

  // Confirm
  log.blank();
  log.heading('Generation Summary');
  log.label('Connection', conn.name);
  log.label('Database', database);
  log.label('Tables', `${selectedTables.length}`);
  log.label('Provider', provider);
  log.label('Output', outputPath);
  log.blank();

  const { proceed } = await inquirer.prompt([
    { type: 'confirm', name: 'proceed', message: 'Start generation?', default: true },
  ]);

  if (!proceed) {
    log.info('Cancelled');
    return;
  }

  // Generate
  const llm = getChatModel(provider);
  const startTime = Date.now();
  let currentSpinner = createSpinner('Starting...');
  currentSpinner.start();

  try {
    const { model, tokensUsed } = await generateSemanticModel({
      connection: conn,
      database,
      schemas: selectedSchemas,
      tables: selectedTables,
      llm,
      modelName: modelName || undefined,
      instructions: instructions || undefined,
      outputPath,
      format: format as 'yaml' | 'json',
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

    currentSpinner.succeed('Done');
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const def = model.semantic_model[0];

    log.blank();
    log.success('Semantic model generated!');
    log.label('Datasets', String(def.datasets.length));
    log.label(
      'Fields',
      String(def.datasets.reduce((s, d) => s + (d.fields?.length || 0), 0)),
    );
    log.label('Relationships', String(def.relationships?.length || 0));
    log.label('Metrics', String(def.metrics?.length || 0));
    log.label('Tokens', `${tokensUsed.prompt} prompt / ${tokensUsed.completion} completion`);
    log.label('Time', `${elapsed}s`);
    log.label('Saved to', outputPath);

    const { nextAction } = await inquirer.prompt([
      {
        type: 'list',
        name: 'nextAction',
        message: 'What next?',
        choices: [
          { name: 'Convert to Databricks / Snowflake format', value: 'convert' },
          { name: 'Done (back to menu)', value: 'done' },
        ],
      },
    ]);

    if (nextAction === 'convert') {
      await convertWizard(outputPath);
    }
  } catch (err) {
    currentSpinner.fail(err instanceof Error ? err.message : 'Failed');
  }
}
