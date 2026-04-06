import chalk from 'chalk';

export function printTable(headers: string[], rows: string[][]): void {
  const colWidths = headers.map((h, i) => {
    const maxRow = rows.reduce(
      (max, row) => Math.max(max, (row[i] || '').length),
      0,
    );
    return Math.max(h.length, maxRow);
  });

  const headerLine = headers
    .map((h, i) => chalk.bold(h.padEnd(colWidths[i])))
    .join('  ');
  const separator = colWidths.map((w) => '─'.repeat(w)).join('──');

  console.log(headerLine);
  console.log(chalk.dim(separator));

  for (const row of rows) {
    const line = headers
      .map((_, i) => (row[i] || '').padEnd(colWidths[i]))
      .join('  ');
    console.log(line);
  }
}
