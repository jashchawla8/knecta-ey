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
