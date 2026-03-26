import { Command } from 'commander';

export function registerDiscoverCommands(program: Command): void {
  const cmd = program
    .command('discover')
    .description('Explore database schemas');

  cmd
    .command('databases')
    .argument('<connection>', 'Connection name')
    .description('List databases')
    .action((_connection: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('schemas')
    .argument('<connection>', 'Connection name')
    .description('List schemas')
    .option('-d, --database <database>', 'Database name')
    .action((_connection: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('tables')
    .argument('<connection>', 'Connection name')
    .description('List tables')
    .option('-d, --database <database>', 'Database name')
    .option('-s, --schema <schema>', 'Schema name')
    .action((_connection: string) => {
      console.log('Not yet implemented');
    });

  cmd
    .command('columns')
    .argument('<connection>', 'Connection name')
    .description('List columns')
    .option('-d, --database <database>', 'Database name')
    .option('-s, --schema <schema>', 'Schema name')
    .option('-t, --table <table>', 'Table name')
    .action((_connection: string) => {
      console.log('Not yet implemented');
    });
}
