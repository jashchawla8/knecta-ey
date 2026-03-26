import { Command } from 'commander';

export function registerConfigCommands(program: Command): void {
  const cmd = program
    .command('config')
    .description('CLI configuration');

  cmd
    .command('show')
    .description('Show current configuration')
    .action(() => {
      console.log('Not yet implemented');
    });

  cmd
    .command('set')
    .argument('<key>', 'Configuration key')
    .argument('<value>', 'Configuration value')
    .description('Set a config value')
    .action((_key: string, _value: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('reset')
    .description('Reset to defaults')
    .action(() => {
      console.log('Not yet implemented');
    });
}
