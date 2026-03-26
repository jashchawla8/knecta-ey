import { Command } from 'commander';
import { getConnection } from '../config/store.js';
import {
  listDatabases,
  listSchemas,
  listTables,
  listColumns,
  listForeignKeys,
  getSampleData,
  getColumnStats,
} from '../services/discovery.service.js';
import * as log from '../output/logger.js';
import { printTable } from '../output/table.js';
import { createSpinner } from '../output/spinner.js';

function resolveConnection(name: string) {
  const conn = getConnection(name);
  if (!conn) {
    log.error(`Connection '${name}' not found. Run 'knecta connection list' to see saved connections.`);
    process.exitCode = 1;
    return null;
  }
  return conn;
}

export function registerDiscoverCommands(program: Command): void {
  const cmd = program
    .command('discover')
    .description('Explore database schemas');

  cmd
    .command('databases')
    .argument('<connection>', 'Connection name')
    .description('List databases on a connection')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .action(async (name: string, opts: { format: string }) => {
      const conn = resolveConnection(name);
      if (!conn) return;

      const spinner = createSpinner('Listing databases...');
      spinner.start();
      try {
        const dbs = await listDatabases(conn);
        spinner.stop();
        if (opts.format === 'json') {
          console.log(JSON.stringify(dbs, null, 2));
          return;
        }
        log.heading(`${dbs.length} database(s) on ${conn.name}`);
        log.blank();
        printTable(['Database'], dbs.map((d) => [d.name]));
      } catch (err) {
        spinner.fail(err instanceof Error ? err.message : 'Failed to list databases');
        process.exitCode = 1;
      }
    });

  cmd
    .command('schemas')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('List schemas in a database')
    .action(async (name: string, opts: { database: string; format: string }) => {
      const conn = resolveConnection(name);
      if (!conn) return;

      const spinner = createSpinner('Listing schemas...');
      spinner.start();
      try {
        const schemas = await listSchemas(conn, opts.database);
        spinner.stop();
        if (opts.format === 'json') {
          console.log(JSON.stringify(schemas, null, 2));
          return;
        }
        log.heading(`${schemas.length} schema(s) in ${opts.database}`);
        log.blank();
        printTable(['Schema'], schemas.map((s) => [s.name]));
      } catch (err) {
        spinner.fail(err instanceof Error ? err.message : 'Failed to list schemas');
        process.exitCode = 1;
      }
    });

  cmd
    .command('tables')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .requiredOption('-s, --schema <schema>', 'Schema name')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('List tables in a schema')
    .action(
      async (
        name: string,
        opts: { database: string; schema: string; format: string },
      ) => {
        const conn = resolveConnection(name);
        if (!conn) return;

        const spinner = createSpinner('Listing tables...');
        spinner.start();
        try {
          const tables = await listTables(conn, opts.database, opts.schema);
          spinner.stop();
          if (opts.format === 'json') {
            console.log(JSON.stringify(tables, null, 2));
            return;
          }
          log.heading(`${tables.length} table(s) in ${opts.schema}`);
          log.blank();
          printTable(
            ['Table', 'Type', 'Rows (est.)'],
            tables.map((t) => [
              t.name,
              t.type,
              t.rowCountEstimate != null ? String(t.rowCountEstimate) : '—',
            ]),
          );
        } catch (err) {
          spinner.fail(err instanceof Error ? err.message : 'Failed to list tables');
          process.exitCode = 1;
        }
      },
    );

  cmd
    .command('columns')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .requiredOption('-s, --schema <schema>', 'Schema name')
    .requiredOption('-t, --table <table>', 'Table name')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('List columns for a table')
    .action(
      async (
        name: string,
        opts: {
          database: string;
          schema: string;
          table: string;
          format: string;
        },
      ) => {
        const conn = resolveConnection(name);
        if (!conn) return;

        const spinner = createSpinner('Listing columns...');
        spinner.start();
        try {
          const cols = await listColumns(
            conn,
            opts.database,
            opts.schema,
            opts.table,
          );
          spinner.stop();
          if (opts.format === 'json') {
            console.log(JSON.stringify(cols, null, 2));
            return;
          }
          log.heading(
            `${cols.length} column(s) in ${opts.schema}.${opts.table}`,
          );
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
          spinner.fail(err instanceof Error ? err.message : 'Failed to list columns');
          process.exitCode = 1;
        }
      },
    );

  cmd
    .command('fkeys')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .requiredOption('-s, --schema <schema>', 'Schema name')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('Show foreign key relationships')
    .action(
      async (
        name: string,
        opts: { database: string; schema: string; format: string },
      ) => {
        const conn = resolveConnection(name);
        if (!conn) return;

        const spinner = createSpinner('Listing foreign keys...');
        spinner.start();
        try {
          const fks = await listForeignKeys(conn, opts.database, opts.schema);
          spinner.stop();
          if (opts.format === 'json') {
            console.log(JSON.stringify(fks, null, 2));
            return;
          }
          if (fks.length === 0) {
            log.info('No foreign keys found');
            return;
          }
          log.heading(`${fks.length} foreign key(s) in ${opts.schema}`);
          log.blank();
          printTable(
            ['Constraint', 'From', 'To'],
            fks.map((fk) => [
              fk.constraintName,
              `${fk.fromTable}(${fk.fromColumns.join(', ')})`,
              `${fk.toTable}(${fk.toColumns.join(', ')})`,
            ]),
          );
        } catch (err) {
          spinner.fail(err instanceof Error ? err.message : 'Failed to list foreign keys');
          process.exitCode = 1;
        }
      },
    );

  cmd
    .command('sample')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .requiredOption('-s, --schema <schema>', 'Schema name')
    .requiredOption('-t, --table <table>', 'Table name')
    .option('-l, --limit <limit>', 'Number of rows', '10')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('Show sample data from a table')
    .action(
      async (
        name: string,
        opts: {
          database: string;
          schema: string;
          table: string;
          limit: string;
          format: string;
        },
      ) => {
        const conn = resolveConnection(name);
        if (!conn) return;

        const spinner = createSpinner('Fetching sample data...');
        spinner.start();
        try {
          const result = await getSampleData(
            conn,
            opts.database,
            opts.schema,
            opts.table,
            parseInt(opts.limit, 10),
          );
          spinner.stop();
          if (opts.format === 'json') {
            console.log(JSON.stringify(result, null, 2));
            return;
          }
          log.heading(
            `Sample data from ${opts.schema}.${opts.table} (${result.rows.length} rows)`,
          );
          log.blank();
          printTable(
            result.columns,
            result.rows.map((row) =>
              row.map((v) =>
                v === null ? 'NULL' : String(v).substring(0, 50),
              ),
            ),
          );
        } catch (err) {
          spinner.fail(err instanceof Error ? err.message : 'Failed to fetch sample data');
          process.exitCode = 1;
        }
      },
    );

  cmd
    .command('stats')
    .argument('<connection>', 'Connection name')
    .requiredOption('-d, --database <database>', 'Database name')
    .requiredOption('-s, --schema <schema>', 'Schema name')
    .requiredOption('-t, --table <table>', 'Table name')
    .requiredOption('-c, --column <column>', 'Column name')
    .option('--format <format>', 'Output format (table, json)', 'table')
    .description('Show column statistics')
    .action(
      async (
        name: string,
        opts: {
          database: string;
          schema: string;
          table: string;
          column: string;
          format: string;
        },
      ) => {
        const conn = resolveConnection(name);
        if (!conn) return;

        const spinner = createSpinner('Computing column stats...');
        spinner.start();
        try {
          const stats = await getColumnStats(
            conn,
            opts.database,
            opts.schema,
            opts.table,
            opts.column,
          );
          spinner.stop();
          if (opts.format === 'json') {
            console.log(JSON.stringify(stats, null, 2));
            return;
          }
          log.heading(
            `Statistics for ${opts.schema}.${opts.table}.${opts.column}`,
          );
          log.blank();
          log.label('Total rows', String(stats.totalCount));
          log.label('Distinct values', String(stats.distinctCount));
          log.label('Null count', String(stats.nullCount));
          if (stats.min !== undefined) log.label('Min', String(stats.min));
          if (stats.max !== undefined) log.label('Max', String(stats.max));
          if (stats.sampleValues.length > 0) {
            log.blank();
            log.heading('Sample values');
            for (const v of stats.sampleValues) {
              console.log(`  ${String(v)}`);
            }
          }
        } catch (err) {
          spinner.fail(err instanceof Error ? err.message : 'Failed to compute stats');
          process.exitCode = 1;
        }
      },
    );
}
