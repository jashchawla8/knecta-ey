import chalk from 'chalk';

export function info(msg: string): void {
  console.log(`${chalk.blue('ℹ')} ${msg}`);
}

export function success(msg: string): void {
  console.log(`${chalk.green('✓')} ${msg}`);
}

export function warn(msg: string): void {
  console.log(`${chalk.yellow('⚠')} ${msg}`);
}

export function error(msg: string): void {
  console.log(`${chalk.red('✗')} ${msg}`);
}

export function heading(msg: string): void {
  console.log(chalk.bold.white(msg));
}

export function dim(msg: string): void {
  console.log(chalk.dim(msg));
}

export function label(key: string, value: string): void {
  console.log(`  ${chalk.bold(key + ':')} ${value}`);
}

export function blank(): void {
  console.log();
}
