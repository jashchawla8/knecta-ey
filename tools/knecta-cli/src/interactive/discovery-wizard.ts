import inquirer from 'inquirer';
import { listConnections, getConnection } from '../config/store.js';
import {
  listDatabases,
  listSchemas,
  listTables,
  listColumns,
  listForeignKeys,
  getSampleData,
} from '../services/discovery.service.js';
import * as log from '../output/logger.js';
import { printTable } from '../output/table.js';
import { createSpinner } from '../output/spinner.js';

export async function discoveryWizard(): Promise<void> {
  const connections = listConnections();
  if (connections.length === 0) {
    log.info("No connections. Use 'Manage Connections' first.");
    return;
  }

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

  // Pick database
  const dbSpinner = createSpinner('Listing databases...');
  dbSpinner.start();
  let databases;
  try {
    databases = await listDatabases(conn);
    dbSpinner.stop();
  } catch (err) {
    dbSpinner.fail(err instanceof Error ? err.message : 'Failed');
    return;
  }

  const { database } = await inquirer.prompt([
    {
      type: 'list',
      name: 'database',
      message: 'Select database:',
      choices: databases.map((d) => d.name),
    },
  ]);

  const connWithDb = { ...conn, databaseName: database };

  // Pick schema
  const schemaSpinner = createSpinner('Listing schemas...');
  schemaSpinner.start();
  let schemas;
  try {
    schemas = await listSchemas(connWithDb, database);
    schemaSpinner.stop();
  } catch (err) {
    schemaSpinner.fail(err instanceof Error ? err.message : 'Failed');
    return;
  }

  const { schema } = await inquirer.prompt([
    {
      type: 'list',
      name: 'schema',
      message: 'Select schema:',
      choices: schemas.map((s) => s.name),
    },
  ]);

  // List tables and drill down
  const tableSpinner = createSpinner('Listing tables...');
  tableSpinner.start();
  let tables;
  try {
    tables = await listTables(connWithDb, database, schema);
    tableSpinner.stop();
  } catch (err) {
    tableSpinner.fail(err instanceof Error ? err.message : 'Failed');
    return;
  }

  log.blank();
  printTable(
    ['Table', 'Type', 'Rows (est.)'],
    tables.map((t) => [
      t.name,
      t.type,
      t.rowCountEstimate != null ? String(t.rowCountEstimate) : '—',
    ]),
  );
  log.blank();

  let exploring = true;
  while (exploring) {
    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: 'Explore further:',
        choices: [
          { name: 'View table columns', value: 'columns' },
          { name: 'View sample data', value: 'sample' },
          { name: 'View foreign keys', value: 'fkeys' },
          { name: 'Back', value: 'back' },
        ],
      },
    ]);

    if (action === 'back') {
      exploring = false;
      continue;
    }

    if (action === 'fkeys') {
      const spinner = createSpinner('Listing foreign keys...');
      spinner.start();
      try {
        const fks = await listForeignKeys(connWithDb, database, schema);
        spinner.stop();
        if (fks.length === 0) {
          log.info('No foreign keys found');
        } else {
          log.blank();
          printTable(
            ['Constraint', 'From', 'To'],
            fks.map((fk) => [
              fk.constraintName,
              `${fk.fromTable}(${fk.fromColumns.join(', ')})`,
              `${fk.toTable}(${fk.toColumns.join(', ')})`,
            ]),
          );
        }
      } catch (err) {
        spinner.fail(err instanceof Error ? err.message : 'Failed');
      }
      continue;
    }

    // For columns or sample, pick a table first
    const { table } = await inquirer.prompt([
      {
        type: 'list',
        name: 'table',
        message: 'Select table:',
        choices: tables.map((t) => t.name),
      },
    ]);

    if (action === 'columns') {
      const spinner = createSpinner('Listing columns...');
      spinner.start();
      try {
        const cols = await listColumns(connWithDb, database, schema, table);
        spinner.stop();
        log.blank();
        printTable(
          ['Column', 'Type', 'Nullable', 'PK', 'Default'],
          cols.map((c) => [
            c.name,
            c.nativeType,
            c.isNullable ? 'yes' : 'no',
            c.isPrimaryKey ? 'yes' : '',
            c.defaultValue || '',
          ]),
        );
      } catch (err) {
        spinner.fail(err instanceof Error ? err.message : 'Failed');
      }
    }

    if (action === 'sample') {
      const spinner = createSpinner('Fetching sample data...');
      spinner.start();
      try {
        const result = await getSampleData(connWithDb, database, schema, table, 10);
        spinner.stop();
        log.blank();
        printTable(
          result.columns,
          result.rows.map((row) =>
            row.map((v) => (v === null ? 'NULL' : String(v).substring(0, 50))),
          ),
        );
      } catch (err) {
        spinner.fail(err instanceof Error ? err.message : 'Failed');
      }
    }
  }
}
