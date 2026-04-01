import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import inquirer from 'inquirer';
import {
  listConnections,
  addConnection,
  removeConnection,
  getConnection,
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

export async function connectionWizard(): Promise<void> {
  const { action } = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'Connections:',
      choices: [
        { name: 'List connections', value: 'list' },
        { name: 'Add new connection', value: 'add' },
        { name: 'Test a connection', value: 'test' },
        { name: 'View connection details', value: 'show' },
        { name: 'Remove a connection', value: 'remove' },
        { name: 'Back', value: 'back' },
      ],
    },
  ]);

  if (action === 'back') return;

  if (action === 'list') {
    const connections = listConnections();
    if (connections.length === 0) {
      log.info('No connections saved.');
      return;
    }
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
    return;
  }

  if (action === 'add') {
    const base = await inquirer.prompt([
      {
        type: 'input',
        name: 'name',
        message: 'Connection name:',
        validate: (v: string) => (v.trim() ? true : 'Required'),
      },
      {
        type: 'list',
        name: 'dbType',
        message: 'Database type:',
        choices: [...SUPPORTED_DB_TYPES],
      },
    ]);

    let answers: Record<string, unknown>;

    if (base.dbType === 'snowflake') {
      const sf = await inquirer.prompt([
        {
          type: 'input',
          name: 'account',
          message: 'Account identifier (e.g., myorg-myaccount):',
          validate: (v: string) => (v.trim() ? true : 'Required'),
        },
        {
          type: 'list',
          name: 'authMethod',
          message: 'Authentication method:',
          choices: [
            { name: 'Username / Password', value: 'password' },
            { name: 'Key Pair (recommended for MFA)', value: 'key_pair' },
          ],
        },
        {
          type: 'input',
          name: 'username',
          message: 'Username:',
          validate: (v: string) => (v.trim() ? true : 'Required'),
        },
        {
          type: 'input',
          name: 'privateKeyPath',
          message: 'Path to private key file (.p8 / .pem):',
          when: (a: { authMethod: string }) => a.authMethod === 'key_pair',
          validate: (v: string) => {
            if (!v.trim()) return 'Required';
            const p = resolve(v.trim());
            if (!existsSync(p)) return `File not found: ${p}`;
            return true;
          },
        },
        {
          type: 'password',
          name: 'passphrase',
          message: 'Key passphrase (leave blank if unencrypted):',
          mask: '*',
          when: (a: { authMethod: string }) => a.authMethod === 'key_pair',
        },
        {
          type: 'password',
          name: 'password',
          message: 'Password:',
          mask: '*',
          when: (a: { authMethod: string }) => a.authMethod !== 'key_pair',
        },
        {
          type: 'input',
          name: 'databaseName',
          message: 'Database name (optional):',
        },
        {
          type: 'input',
          name: 'warehouse',
          message: 'Warehouse (optional):',
        },
        {
          type: 'input',
          name: 'role',
          message: 'Role (optional):',
        },
        {
          type: 'input',
          name: 'schema',
          message: 'Default schema (optional):',
        },
      ]) as Record<string, string>;

      let keyPayload: string | undefined;
      if (sf.authMethod === 'key_pair') {
        const pemContent = readFileSync(resolve(sf.privateKeyPath), 'utf-8');
        keyPayload = sf.passphrase
          ? JSON.stringify({ privateKey: pemContent, passphrase: sf.passphrase })
          : pemContent;
      }

      answers = {
        ...base,
        host: `${sf.account}.snowflakecomputing.com`,
        port: 443,
        databaseName: sf.databaseName || undefined,
        username: sf.username,
        password: keyPayload ?? sf.password ?? undefined,
        useSsl: true,
        options: {
          account: sf.account,
          authMethod: sf.authMethod,
          warehouse: sf.warehouse || undefined,
          role: sf.role || undefined,
          schema: sf.schema || undefined,
        },
      };
    } else {
      const std = await inquirer.prompt([
        {
          type: 'input',
          name: 'host',
          message: 'Host:',
          default: 'localhost',
        },
        {
          type: 'number',
          name: 'port',
          message: 'Port:',
          default: DEFAULT_PORTS[base.dbType as DbType],
        },
        {
          type: 'input',
          name: 'databaseName',
          message: 'Database name (optional):',
        },
        {
          type: 'input',
          name: 'username',
          message: 'Username (optional):',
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
          default: false,
        },
      ]);
      answers = {
        ...base,
        ...std,
        databaseName: std.databaseName || undefined,
        username: std.username || undefined,
        password: std.password || undefined,
      };
    }

    try {
      const connConfig = {
        ...answers,
        createdAt: new Date().toISOString(),
      } as unknown as ConnectionConfig;
      addConnection(connConfig);
      log.success(`Connection '${connConfig.name}' saved`);

      const { shouldTest } = await inquirer.prompt([
        { type: 'confirm', name: 'shouldTest', message: 'Test now?', default: true },
      ]);
      if (shouldTest) {
        await runTest(connConfig.name);
      }
    } catch (err) {
      log.error(err instanceof Error ? err.message : 'Failed to save');
    }
    return;
  }

  const connections = listConnections();
  if (connections.length === 0) {
    log.info('No connections. Add one first.');
    return;
  }

  const { selected } = await inquirer.prompt([
    {
      type: 'list',
      name: 'selected',
      message: 'Select connection:',
      choices: connections.map((c) => ({
        name: `${c.name} (${c.dbType} @ ${c.host})`,
        value: c.name,
      })),
    },
  ]);

  if (action === 'test') {
    await runTest(selected);
  } else if (action === 'show') {
    const conn = getConnection(selected);
    if (conn) {
      log.blank();
      log.label('Name', conn.name);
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
    }
  } else if (action === 'remove') {
    const { confirm } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'confirm',
        message: `Remove '${selected}'?`,
        default: false,
      },
    ]);
    if (confirm) {
      removeConnection(selected);
      log.success(`Removed '${selected}'`);
    }
  }
}

async function runTest(name: string): Promise<void> {
  const conn = getConnection(name);
  if (!conn) {
    log.error(`Connection '${name}' not found`);
    return;
  }
  const spinner = createSpinner(`Testing ${conn.host}...`);
  spinner.start();
  const result = await testConnection(conn);
  if (result.success) {
    spinner.succeed(`${result.message} (${result.latencyMs}ms)`);
  } else {
    spinner.fail(`${result.message} (${result.latencyMs}ms)`);
  }
}
