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
    const answers = await inquirer.prompt([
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
        default: (a: { dbType: DbType }) => DEFAULT_PORTS[a.dbType],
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

    try {
      addConnection({
        ...answers,
        databaseName: answers.databaseName || undefined,
        username: answers.username || undefined,
        password: answers.password || undefined,
        createdAt: new Date().toISOString(),
      });
      log.success(`Connection '${answers.name}' saved`);

      const { shouldTest } = await inquirer.prompt([
        { type: 'confirm', name: 'shouldTest', message: 'Test now?', default: true },
      ]);
      if (shouldTest) {
        await runTest(answers.name);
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
      log.label('Host', conn.host);
      log.label('Port', String(conn.port));
      log.label('Database', conn.databaseName || '(not set)');
      log.label('Username', conn.username || '(not set)');
      log.label('Password', conn.password ? '••••••••' : '(not set)');
      log.label('SSL', conn.useSsl ? 'yes' : 'no');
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
