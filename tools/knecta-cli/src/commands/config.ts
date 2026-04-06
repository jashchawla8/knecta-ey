import { Command } from 'commander';
import inquirer from 'inquirer';
import { loadConfig, saveConfig } from '../config/store.js';
import { CONFIG_KEYS, DEFAULT_CONFIG, type ConfigKey } from '../types/index.js';
import * as log from '../output/logger.js';

const KEY_MAP: Record<ConfigKey, keyof typeof DEFAULT_CONFIG | string> = {
  'default-provider': 'defaultProvider',
  'default-model': 'defaultModel',
  'output-dir': 'outputDir',
  'db-url': 'dbUrl',
  'encryption-key': 'encryptionKey',
};

const SENSITIVE_KEYS = new Set(['encryption-key', 'db-url']);

export function registerConfigCommands(program: Command): void {
  const cmd = program.command('config').description('CLI configuration');

  cmd
    .command('show')
    .description('Show current configuration')
    .action(() => {
      const config = loadConfig();
      log.heading('Knecta CLI Configuration');
      log.blank();

      for (const key of CONFIG_KEYS) {
        const prop = KEY_MAP[key];
        const value = (config as unknown as Record<string, unknown>)[prop];
        if (value !== undefined && value !== null) {
          const display =
            SENSITIVE_KEYS.has(key) && typeof value === 'string'
              ? '••••••••'
              : String(value);
          log.label(key, display);
        } else {
          log.label(key, '(not set)');
        }
      }

      log.blank();
      log.info(`${config.connections.length} connection(s) saved`);
    });

  cmd
    .command('set')
    .argument('<key>', `Config key (${CONFIG_KEYS.join(', ')})`)
    .argument('<value>', 'Config value')
    .description('Set a config value')
    .action((key: string, value: string) => {
      if (!CONFIG_KEYS.includes(key as ConfigKey)) {
        log.error(`Unknown key '${key}'. Valid keys: ${CONFIG_KEYS.join(', ')}`);
        process.exitCode = 1;
        return;
      }
      const config = loadConfig();
      const prop = KEY_MAP[key as ConfigKey];
      (config as unknown as Record<string, unknown>)[prop] = value;
      saveConfig(config);
      log.success(`Set ${key} = ${SENSITIVE_KEYS.has(key as ConfigKey) ? '••••••••' : value}`);
    });

  cmd
    .command('reset')
    .description('Reset to defaults')
    .action(async () => {
      const { confirm } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'confirm',
          message:
            'Reset all configuration to defaults? This will remove all saved connections.',
          default: false,
        },
      ]);
      if (!confirm) {
        log.info('Cancelled');
        return;
      }
      saveConfig({ ...DEFAULT_CONFIG });
      log.success('Configuration reset to defaults');
    });
}
