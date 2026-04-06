import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import {
  type CliConfig,
  type ConnectionConfig,
  DEFAULT_CONFIG,
} from '../types/index.js';

export function getConfigDir(): string {
  return process.env.KNECTA_CONFIG_DIR || join(homedir(), '.knecta');
}

export function getConfigPath(): string {
  return join(getConfigDir(), 'config.json');
}

export function loadConfig(): CliConfig {
  const configPath = getConfigPath();
  if (!existsSync(configPath)) {
    return { ...DEFAULT_CONFIG };
  }
  try {
    const raw = readFileSync(configPath, 'utf-8');
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(config: CliConfig): void {
  const dir = getConfigDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf-8');
}

export function getConnection(name: string): ConnectionConfig | undefined {
  const config = loadConfig();
  return config.connections.find(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
}

export function addConnection(conn: ConnectionConfig): void {
  const config = loadConfig();
  const exists = config.connections.some(
    (c) => c.name.toLowerCase() === conn.name.toLowerCase(),
  );
  if (exists) {
    throw new Error(`Connection '${conn.name}' already exists`);
  }
  config.connections.push(conn);
  saveConfig(config);
}

export function removeConnection(name: string): boolean {
  const config = loadConfig();
  const idx = config.connections.findIndex(
    (c) => c.name.toLowerCase() === name.toLowerCase(),
  );
  if (idx === -1) return false;
  config.connections.splice(idx, 1);
  saveConfig(config);
  return true;
}

export function listConnections(): ConnectionConfig[] {
  return loadConfig().connections;
}
