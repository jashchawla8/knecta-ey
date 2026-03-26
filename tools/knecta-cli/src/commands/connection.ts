import { Command } from 'commander';
import inquirer from 'inquirer';
import {
  getConnection,
  addConnection,
  removeConnection,
  listConnections,
} from '../config/store.js';
import {
  SUPPORTED_DB_TYPES,
  DEFAULT_PORTS,
  type DbType,
  type ConnectionConfig,
} from '../types/index.js';
import { testConnection } from '../services/connection.service.js';
import * as log from '../output/logger.js';
import { printTable } from '../output/table.js';
import { createSpinner } from '../output/spinner.js';

export function registerConnectionCommands(program: Command): void {
  const cmd = program
    .command('connection')
    .description('Manage database connections');

  cmd
    .command('list')
    .description('List saved connections')
    .action(() => {
      const connections = listConnections();
      if (connections.length === 0) {
        log.info("No connections saved. Use 'knecta connection add' to add one.");
        return;
      }
      log.heading(`${connections.length} connection(s)`);
      log.blank();
      printTable(
        ['Name', 'Type', 'Host', 'Port', 'Database', 'SSL'],
        connections.map((c) => [
          c.name,
          c.dbType,
          c.host,
          String(c.port),
          c.databaseName || '—',
          c.useSsl ? 'yes' : 'no',
        ]),
      );
    });

  cmd
    .command('add')
    .description('Add a new database connection')
    .option('-n, --name <name>', 'Connection name')
    .option('-t, --type <type>', 'Database type')
    .option('-h, --host <host>', 'Hostname')
    .option('-p, --port <port>', 'Port number')
    .option('-d, --database <database>', 'Database name')
    .option('-u, --username <username>', 'Username')
    .option('--password <password>', 'Password')
    .option('--ssl', 'Enable SSL', false)
    .option('--no-interactive', 'Skip interactive prompts')
    .action(async (opts) => {
      try {
        let config: ConnectionConfig;

        if (opts.name && opts.type && opts.host) {
          config = {
            name: opts.name,
            dbType: opts.type as DbType,
            host: opts.host,
            port: opts.port
              ? parseInt(opts.port, 10)
              : DEFAULT_PORTS[opts.type as DbType] || 5432,
            databaseName: opts.database || undefined,
            username: opts.username || undefined,
            password: opts.password || undefined,
            useSsl: opts.ssl ?? false,
            createdAt: new Date().toISOString(),
          };
        } else {
          const answers = await inquirer.prompt([
            {
              type: 'input',
              name: 'name',
              message: 'Connection name:',
              default: opts.name,
              validate: (v: string) => (v.trim() ? true : 'Name is required'),
            },
            {
              type: 'list',
              name: 'dbType',
              message: 'Database type:',
              choices: [...SUPPORTED_DB_TYPES],
              default: opts.type,
            },
            {
              type: 'input',
              name: 'host',
              message: 'Host:',
              default: opts.host || 'localhost',
            },
            {
              type: 'number',
              name: 'port',
              message: 'Port:',
              default: (a: { dbType: DbType }) =>
                opts.port ? parseInt(opts.port, 10) : DEFAULT_PORTS[a.dbType],
            },
            {
              type: 'input',
              name: 'databaseName',
              message: 'Database name (optional):',
              default: opts.database || '',
            },
            {
              type: 'input',
              name: 'username',
              message: 'Username (optional):',
              default: opts.username || '',
            },
            {
              type: 'password',
              name: 'password',
              message: 'Password (optional):',
              mask: '*',
            },
            {
              type: 'confirm',
              name: 'useSsl',
              message: 'Use SSL?',
              default: opts.ssl ?? false,
            },
          ]);

          config = {
            ...answers,
            databaseName: answers.databaseName || undefined,
            username: answers.username || undefined,
            password: answers.password || undefined,
            createdAt: new Date().toISOString(),
          };
        }

        addConnection(config);
        log.success(`Connection '${config.name}' saved`);

        const { shouldTest } = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'shouldTest',
            message: 'Test connection now?',
            default: true,
          },
        ]);

        if (shouldTest) {
          await runConnectionTest(config);
        }
      } catch (err) {
        log.error(
          err instanceof Error ? err.message : 'Failed to add connection',
        );
        process.exitCode = 1;
      }
    });

  cmd
    .command('show')
    .argument('<name>', 'Connection name')
    .description('Show connection details')
    .action((name: string) => {
      const conn = getConnection(name);
      if (!conn) {
        log.error(`Connection '${name}' not found`);
        process.exitCode = 1;
        return;
      }
      log.heading(conn.name);
      log.blank();
      log.label('Type', conn.dbType);
      log.label('Host', conn.host);
      log.label('Port', String(conn.port));
      log.label('Database', conn.databaseName || '(not set)');
      log.label('Username', conn.username || '(not set)');
      log.label('Password', conn.password ? '••••••••' : '(not set)');
      log.label('SSL', conn.useSsl ? 'yes' : 'no');
      log.label('Created', conn.createdAt);
    });

  cmd
    .command('test')
    .argument('<name>', 'Connection name')
    .description('Test connection')
    .action(async (name: string) => {
      const conn = getConnection(name);
      if (!conn) {
        log.error(`Connection '${name}' not found`);
        process.exitCode = 1;
        return;
      }
      await runConnectionTest(conn);
    });

  cmd
    .command('remove')
    .argument('<name>', 'Connection name')
    .description('Remove a connection')
    .action(async (name: string) => {
      const conn = getConnection(name);
      if (!conn) {
        log.error(`Connection '${name}' not found`);
        process.exitCode = 1;
        return;
      }

      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message: `Remove connection '${conn.name}'?`,
          default: false,
        },
      ]);

      if (!confirm) {
        log.info('Cancelled');
        return;
      }

      if (removeConnection(name)) {
        log.success(`Connection '${conn.name}' removed`);
      } else {
        log.error('Failed to remove connection');
        process.exitCode = 1;
      }
    });
}

async function runConnectionTest(conn: ConnectionConfig): Promise<void> {
  const spinner = createSpinner(`Testing connection to ${conn.host}...`);
  spinner.start();

  const result = await testConnection(conn);

  if (result.success) {
    spinner.succeed(`${result.message} (${result.latencyMs}ms)`);
  } else {
    spinner.fail(`${result.message} (${result.latencyMs}ms)`);
  }
}
