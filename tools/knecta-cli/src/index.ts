import { Command } from 'commander';
import { createRequire } from 'node:module';
import { registerConnectionCommands } from './commands/connection.js';
import { registerDiscoverCommands } from './commands/discover.js';
import { registerModelCommands } from './commands/model.js';
import { registerConfigCommands } from './commands/config.js';
import { mainMenu } from './interactive/main-menu.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json') as { version: string };

const program = new Command();

program
  .name('knecta')
  .description(
    'Knecta CLI — manage connections, discover schemas, generate semantic models',
  )
  .version(pkg.version);

registerConnectionCommands(program);
registerDiscoverCommands(program);
registerModelCommands(program);
registerConfigCommands(program);

const args = process.argv.slice(2);

if (args.length === 0) {
  mainMenu().catch((err) => {
    console.error(err);
    process.exit(1);
  });
} else {
  program.parse();
}
