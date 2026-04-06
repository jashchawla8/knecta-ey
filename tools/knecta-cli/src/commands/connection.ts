import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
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
    .option('--account <account>', 'Snowflake account identifier')
    .option('--warehouse <warehouse>', 'Snowflake warehouse')
    .option('--role <role>', 'Snowflake role')
    .option('--schema <schema>', 'Snowflake default schema')
    .option('--auth-method <method>', 'Auth method (password, key_pair)')
    .option('--private-key-path <path>', 'Path to private key file (.p8/.pem)')
    .option('--passphrase <passphrase>', 'Private key passphrase')
    .option('--no-interactive', 'Skip interactive prompts')
    .action(async (opts) => {
      try {
        let config: ConnectionConfig;

        if (opts.name && opts.type && (opts.host || opts.account)) {
          const isSnowflake = opts.type === 'snowflake';

          let password = opts.password;
          if (isSnowflake && opts.privateKeyPath) {
            const keyPath = resolve(opts.privateKeyPath);
            if (!existsSync(keyPath)) {
              log.error(`Private key file not found: ${keyPath}`);
              process.exitCode = 1;
              return;
            }
            const pemContent = readFileSync(keyPath, 'utf-8');
            password = opts.passphrase
              ? JSON.stringify({ privateKey: pemContent, passphrase: opts.passphrase })
              : pemContent;
          }

          config = {
            name: opts.name,
            dbType: opts.type as DbType,
            host: isSnowflake
              ? `${opts.account}.snowflakecomputing.com`
              : opts.host,
            port: opts.port
              ? parseInt(opts.port, 10)
              : DEFAULT_PORTS[opts.type as DbType] || 5432,
            databaseName: opts.database || undefined,
            username: opts.username || undefined,
            password: password || undefined,
            useSsl: isSnowflake ? true : (opts.ssl ?? false),
            options: isSnowflake
              ? {
                  account: opts.account,
                  authMethod: opts.privateKeyPath ? 'key_pair' : (opts.authMethod || 'password'),
                  warehouse: opts.warehouse || undefined,
                  role: opts.role || undefined,
                  schema: opts.schema || undefined,
                }
              : undefined,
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
      if (conn.dbType === 'snowflake') {
        log.label('Account', (conn.options?.account as string) || '(not set)');
        log.label('Auth', (conn.options?.authMethod as string) || 'password');
        log.label('Warehouse', (conn.options?.warehouse as string) || '(not set)');
        log.label('Role', (conn.options?.role as string) || '(not set)');
        log.label('Schema', (conn.options?.schema as string) || '(not set)');
      } else {
        log.label('Host', conn.host);
        log.label('Port', String(conn.port));
        log.label('SSL', conn.useSsl ? 'yes' : 'no');
      }
      log.label('Database', conn.databaseName || '(not set)');
      log.label('Username', conn.username || '(not set)');
      log.label('Password', conn.password ? '••••••••' : '(not set)');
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
