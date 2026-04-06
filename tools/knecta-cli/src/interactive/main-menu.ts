import inquirer from 'inquirer';
import * as log from '../output/logger.js';
import { connectionWizard } from './connection-wizard.js';
import { discoveryWizard } from './discovery-wizard.js';
import { modelWizard } from './model-wizard.js';
import { convertWizard } from './convert-wizard.js';
import { loadConfig, saveConfig } from '../config/store.js';
import { CONFIG_KEYS, type ConfigKey } from '../types/index.js';

export async function mainMenu(): Promise<void> {
  log.blank();
  log.heading('Knecta CLI');
  log.dim('Manage connections, discover schemas, generate semantic models');
  log.blank();

  let running = true;
  while (running) {
    const { action } = await inquirer.prompt([
      {
        type: 'list',
        name: 'action',
        message: 'What would you like to do?',
        choices: [
          { name: 'Manage Connections', value: 'connections' },
          { name: 'Discover Schema', value: 'discover' },
          { name: 'Generate Semantic Model', value: 'model' },
          { name: 'Convert Model (Databricks / Snowflake)', value: 'convert' },
          { name: 'Configuration', value: 'config' },
          new inquirer.Separator(),
          { name: 'Exit', value: 'exit' },
        ],
      },
    ]);

    switch (action) {
      case 'connections':
        await connectionWizard();
        break;
      case 'discover':
        await discoveryWizard();
        break;
      case 'model':
        await modelWizard();
        break;
      case 'convert':
        await convertWizard();
        break;
      case 'config':
        await configWizard();
        break;
      case 'exit':
        running = false;
        break;
    }
  }
}

async function configWizard(): Promise<void> {
  const config = loadConfig();

  const SENSITIVE = new Set<ConfigKey>(['encryption-key', 'db-url']);
  const KEY_TO_PROP: Record<ConfigKey, string> = {
    'default-provider': 'defaultProvider',
    'default-model': 'defaultModel',
    'output-dir': 'outputDir',
    'db-url': 'dbUrl',
    'encryption-key': 'encryptionKey',
  };

  const { action } = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'Configuration:',
      choices: [
        { name: 'View current settings', value: 'view' },
        { name: 'Change a setting', value: 'set' },
        { name: 'Reset to defaults', value: 'reset' },
        { name: 'Back', value: 'back' },
      ],
    },
  ]);

  if (action === 'back') return;

  if (action === 'view') {
    log.blank();
    for (const key of CONFIG_KEYS) {
      const value = (config as unknown as Record<string, unknown>)[KEY_TO_PROP[key]];
      const display =
        SENSITIVE.has(key) && value ? '••••••••' : String(value ?? '(not set)');
      log.label(key, display);
    }
    log.blank();
    log.info(`${config.connections.length} connection(s) saved`);
    return;
  }

  if (action === 'set') {
    const { key } = await inquirer.prompt([
      {
        type: 'list',
        name: 'key',
        message: 'Which setting?',
        choices: CONFIG_KEYS.map((k) => ({ name: k, value: k })),
      },
    ]);
    const { value } = await inquirer.prompt([
      { type: 'input', name: 'value', message: `Value for ${key}:` },
    ]);
    (config as unknown as Record<string, unknown>)[KEY_TO_PROP[key as ConfigKey]] = value;
    saveConfig(config);
    log.success(`Set ${key}`);
    return;
  }

  if (action === 'reset') {
    const { confirm } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'confirm',
        message: 'Reset all settings and connections?',
        default: false,
      },
    ]);
    if (confirm) {
      saveConfig({ connections: [] });
      log.success('Configuration reset');
    }
  }
}
