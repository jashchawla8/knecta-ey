import { Command } from 'commander';

export function registerConnectionCommands(program: Command): void {
  const cmd = program
    .command('connection')
    .description('Manage database connections');

  cmd
    .command('list')
    .description('List saved connections')
    .action(() => {
      console.log('Not yet implemented');
    });

  cmd
    .command('add')
    .description('Add a new database connection')
    .action(() => {
      console.log('Not yet implemented');
    });

  cmd
    .command('show')
    .argument('<name>', 'Connection name')
    .description('Show connection details')
    .action((_name: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('test')
    .argument('<name>', 'Connection name')
    .description('Test connection')
    .action((_name: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('remove')
    .argument('<name>', 'Connection name')
    .description('Remove a connection')
    .action((_name: string) => {
      console.log('Not yet implemented');
    });
}
