import { createPrivateKey } from 'node:crypto';
import type { ConnectionConfig } from '../types/index.js';

export interface TestResult {
  success: boolean;
  message: string;
  latencyMs: number;
}

export async function testConnection(
  conn: ConnectionConfig,
): Promise<TestResult> {
  switch (conn.dbType) {
    case 'postgresql':
      return testPostgresql(conn);
    case 'mysql':
      return testMysql(conn);
    case 'snowflake':
      return testSnowflake(conn);
    default:
      return {
        success: false,
        message: `Connection testing for '${conn.dbType}' is not yet implemented`,
        latencyMs: 0,
      };
  }
}

async function testPostgresql(conn: ConnectionConfig): Promise<TestResult> {
  const start = performance.now();
  try {
    const pg = await import('pg');
    const client = new pg.default.Client({
      host: conn.host,
      port: conn.port,
      database: conn.databaseName || undefined,
      user: conn.username || undefined,
      password: conn.password || undefined,
      ssl: conn.useSsl ? { rejectUnauthorized: false } : false,
      connectionTimeoutMillis: 10_000,
    });
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
    const latencyMs = Math.round(performance.now() - start);
    return { success: true, message: `Connected successfully`, latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const message =
      err instanceof Error ? err.message : 'Unknown connection error';
    return { success: false, message, latencyMs };
  }
}

async function testMysql(conn: ConnectionConfig): Promise<TestResult> {
  const start = performance.now();
  try {
    const mysql = await import('mysql2/promise');
    const connection = await mysql.createConnection({
      host: conn.host,
      port: conn.port,
      database: conn.databaseName || undefined,
      user: conn.username || undefined,
      password: conn.password || undefined,
      ssl: conn.useSsl ? {} : undefined,
      connectTimeout: 10_000,
    });
    await connection.query('SELECT 1');
    await connection.end();
    const latencyMs = Math.round(performance.now() - start);
    return { success: true, message: 'Connected successfully', latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const message =
      err instanceof Error ? err.message : 'Unknown connection error';
    return { success: false, message, latencyMs };
  }
}

async function testSnowflake(conn: ConnectionConfig): Promise<TestResult> {
  const start = performance.now();
  try {
    const sfConn = await snowflakeConnect(conn);
    await snowflakeExec(sfConn, 'SELECT 1');
    snowflakeDestroy(sfConn);
    const latencyMs = Math.round(performance.now() - start);
    return { success: true, message: 'Connected successfully', latencyMs };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const message =
      err instanceof Error ? err.message : 'Unknown connection error';
    return { success: false, message, latencyMs };
  }
}

// ── Snowflake helpers (shared with discovery.service.ts) ─────────────────

type SFConnection = {
  connect(callback: (err: Error | null, conn: SFConnection) => void): void;
  execute(options: {
    sqlText: string;
    binds?: unknown[];
    complete: (err: Error | null, stmt: SFStatement, rows: Record<string, unknown>[] | undefined) => void;
  }): void;
  destroy(callback: (err: Error | null) => void): void;
};

type SFStatement = {
  getColumns(): Array<{ getName(): string }>;
};

function resolveSnowflakeAuth(conn: ConnectionConfig): Record<string, string> {
  const authMethod = (conn.options?.authMethod as string) || 'password';

  if (authMethod === 'key_pair') {
    if (!conn.password) throw new Error('Private key is required for key pair authentication');

    let privateKey: string;
    let privateKeyPass: string | undefined;
    try {
      const parsed = JSON.parse(conn.password) as { privateKey: string; passphrase?: string };
      privateKey = parsed.privateKey;
      privateKeyPass = parsed.passphrase;
    } catch {
      privateKey = conn.password;
      privateKeyPass = undefined;
    }

    let resolvedKey = privateKey;
    if (privateKey.includes('BEGIN ENCRYPTED PRIVATE KEY')) {
      if (!privateKeyPass) throw new Error('Passphrase is required for encrypted private keys');
      const keyObject = createPrivateKey({ key: privateKey, format: 'pem', passphrase: privateKeyPass });
      resolvedKey = keyObject.export({ format: 'pem', type: 'pkcs8' }) as string;
    }

    const wasDecryptedLocally = privateKey.includes('BEGIN ENCRYPTED PRIVATE KEY');
    const authConfig: Record<string, string> = {
      username: conn.username || '',
      authenticator: 'SNOWFLAKE_JWT',
      privateKey: resolvedKey,
    };
    if (!wasDecryptedLocally && privateKeyPass) authConfig.privateKeyPass = privateKeyPass;
    return authConfig;
  }

  return { username: conn.username || '', password: conn.password || '' };
}

function buildSnowflakeConfig(conn: ConnectionConfig, database?: string) {
  const account = conn.options?.account as string;
  if (!account) throw new Error('Account identifier is required for Snowflake connections');
  return {
    account,
    ...resolveSnowflakeAuth(conn),
    database: database || conn.databaseName || undefined,
    warehouse: (conn.options?.warehouse as string) || undefined,
    role: (conn.options?.role as string) || undefined,
    schema: (conn.options?.schema as string) || undefined,
  };
}

export async function snowflakeConnect(conn: ConnectionConfig, database?: string): Promise<SFConnection> {
  const mod = await import('snowflake-sdk');
  const snowflake = (mod as unknown as { default: typeof mod }).default || mod;
  if (typeof snowflake.configure === 'function') {
    snowflake.configure({ logLevel: 'OFF' });
  }
  const config = buildSnowflakeConfig(conn, database);
  const connection = snowflake.createConnection(config) as unknown as SFConnection;

  return new Promise<SFConnection>((resolve, reject) => {
    const timer = setTimeout(() => {
      snowflakeDestroy(connection);
      reject(new Error('Connection timed out'));
    }, 15_000);

    connection.connect((err, sfConn) => {
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(sfConn);
    });
  });
}

export async function snowflakeExec(
  connection: SFConnection,
  sqlText: string,
  binds?: unknown[],
): Promise<{ columns: string[]; rows: Record<string, unknown>[] }> {
  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds,
      complete: (err, stmt, rows) => {
        if (err) { reject(err); return; }
        const columns = stmt.getColumns().map((col) => col.getName());
        resolve({ columns, rows: rows || [] });
      },
    });
  });
}

export function snowflakeDestroy(connection: SFConnection): void {
  try { connection.destroy(() => {}); } catch { /* ignore */ }
}

export function sanitizeSnowflakeId(identifier: string): string {
  return identifier.replace(/[^a-zA-Z0-9_.]/g, '');
}
