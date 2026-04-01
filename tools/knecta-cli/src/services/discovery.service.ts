import type { ConnectionConfig } from '../types/index.js';
import {
  snowflakeConnect,
  snowflakeExec,
  snowflakeDestroy,
  sanitizeSnowflakeId,
} from './connection.service.js';

export interface DatabaseInfo {
  name: string;
  catalog?: string;
}

export interface SchemaInfo {
  name: string;
  database: string;
}

export interface TableInfo {
  name: string;
  schema: string;
  database: string;
  type: 'TABLE' | 'VIEW';
  rowCountEstimate?: number;
}

export interface ColumnInfo {
  name: string;
  dataType: string;
  nativeType: string;
  isNullable: boolean;
  isPrimaryKey: boolean;
  defaultValue?: string;
  maxLength?: number;
  comment?: string;
}

export interface ForeignKeyInfo {
  constraintName: string;
  fromSchema: string;
  fromTable: string;
  fromColumns: string[];
  toSchema: string;
  toTable: string;
  toColumns: string[];
}

export interface SampleDataResult {
  columns: string[];
  rows: unknown[][];
}

export interface ColumnStatsResult {
  distinctCount: number;
  nullCount: number;
  totalCount: number;
  sampleValues: unknown[];
  min?: unknown;
  max?: unknown;
}

function ensureArray(val: unknown): string[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.replace(/^\{|\}$/g, '');
    return trimmed ? trimmed.split(',').map((s) => s.replace(/^"|"$/g, '')) : [];
  }
  return [];
}

export async function listDatabases(
  conn: ConnectionConfig,
): Promise<DatabaseInfo[]> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(conn, async (client) => {
        const res = await client.query(
          `SELECT datname AS name FROM pg_database
           WHERE datistemplate = false ORDER BY datname`,
        );
        return res.rows.map((r: { name: string }) => ({ name: r.name }));
      });
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const [rows] = await connection.query('SHOW DATABASES');
        return (rows as { Database: string }[]).map((r) => ({
          name: r.Database,
        }));
      });
    case 'snowflake':
      return sfQuery(conn, undefined, async (sfConn) => {
        const { rows } = await snowflakeExec(sfConn, 'SHOW DATABASES');
        return rows
          .filter((r) => r['name'] !== 'SNOWFLAKE')
          .map((r) => ({ name: r['name'] as string }));
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function listSchemas(
  conn: ConnectionConfig,
  database: string,
): Promise<SchemaInfo[]> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const res = await client.query(
            `SELECT schema_name AS name FROM information_schema.schemata
             WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
             ORDER BY schema_name`,
          );
          return res.rows.map((r: { name: string }) => ({
            name: r.name,
            database,
          }));
        },
      );
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const [rows] = await connection.query(
          `SELECT SCHEMA_NAME AS name FROM information_schema.SCHEMATA
           WHERE SCHEMA_NAME NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
           ORDER BY SCHEMA_NAME`,
        );
        return (rows as { name: string }[]).map((r) => ({
          name: r.name,
          database,
        }));
      });
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const db = sanitizeSnowflakeId(database);
        const { rows } = await snowflakeExec(sfConn, `SHOW SCHEMAS IN DATABASE "${db}"`);
        return rows
          .filter((r) => r['name'] !== 'INFORMATION_SCHEMA')
          .map((r) => ({ name: r['name'] as string, database }));
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function listTables(
  conn: ConnectionConfig,
  database: string,
  schema: string,
): Promise<TableInfo[]> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const res = await client.query(
            `SELECT
               t.table_name AS name,
               t.table_type,
               c.reltuples::bigint AS row_estimate
             FROM information_schema.tables t
             LEFT JOIN pg_class c ON c.relname = t.table_name
             LEFT JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.table_schema
             WHERE t.table_schema = $1
             ORDER BY t.table_name`,
            [schema],
          );
          return res.rows.map(
            (r: { name: string; table_type: string; row_estimate: string }) => ({
              name: r.name,
              schema,
              database,
              type: (r.table_type === 'BASE TABLE' ? 'TABLE' : 'VIEW') as
                | 'TABLE'
                | 'VIEW',
              rowCountEstimate:
                r.row_estimate != null
                  ? Math.max(0, parseInt(String(r.row_estimate), 10))
                  : undefined,
            }),
          );
        },
      );
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const [rows] = await connection.query(
          `SELECT TABLE_NAME AS name, TABLE_TYPE AS table_type, TABLE_ROWS AS row_estimate
           FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = ?
           ORDER BY TABLE_NAME`,
          [schema],
        );
        return (
          rows as {
            name: string;
            table_type: string;
            row_estimate: number | null;
          }[]
        ).map((r) => ({
          name: r.name,
          schema,
          database,
          type: (r.table_type === 'BASE TABLE' ? 'TABLE' : 'VIEW') as
            | 'TABLE'
            | 'VIEW',
          rowCountEstimate: r.row_estimate ?? undefined,
        }));
      });
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const { rows } = await snowflakeExec(
          sfConn,
          `SELECT TABLE_NAME, TABLE_SCHEMA, TABLE_TYPE, ROW_COUNT
           FROM INFORMATION_SCHEMA.TABLES
           WHERE TABLE_SCHEMA = ?
             AND TABLE_TYPE IN ('BASE TABLE', 'VIEW')
           ORDER BY TABLE_NAME`,
          [schema],
        );
        return rows.map((r) => ({
          name: r['TABLE_NAME'] as string,
          schema: r['TABLE_SCHEMA'] as string,
          database,
          type: (r['TABLE_TYPE'] === 'BASE TABLE' ? 'TABLE' : 'VIEW') as 'TABLE' | 'VIEW',
          rowCountEstimate: r['ROW_COUNT'] != null ? Number(r['ROW_COUNT']) : undefined,
        }));
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function listColumns(
  conn: ConnectionConfig,
  database: string,
  schema: string,
  table: string,
): Promise<ColumnInfo[]> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const res = await client.query(
            `SELECT
               c.column_name AS name,
               c.udt_name AS native_type,
               c.data_type,
               c.is_nullable,
               c.column_default,
               c.character_maximum_length AS max_length,
               col_description(
                 (quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass,
                 c.ordinal_position
               ) AS comment,
               CASE WHEN pk.column_name IS NOT NULL THEN true ELSE false END AS is_pk
             FROM information_schema.columns c
             LEFT JOIN (
               SELECT ku.column_name
               FROM information_schema.table_constraints tc
               JOIN information_schema.key_column_usage ku
                 ON tc.constraint_name = ku.constraint_name
                 AND tc.table_schema = ku.table_schema
               WHERE tc.constraint_type = 'PRIMARY KEY'
                 AND tc.table_schema = $1 AND tc.table_name = $2
             ) pk ON pk.column_name = c.column_name
             WHERE c.table_schema = $1 AND c.table_name = $2
             ORDER BY c.ordinal_position`,
            [schema, table],
          );
          return res.rows.map(
            (r: {
              name: string;
              data_type: string;
              native_type: string;
              is_nullable: string;
              is_pk: boolean;
              column_default: string | null;
              max_length: number | null;
              comment: string | null;
            }) => ({
              name: r.name,
              dataType: r.data_type,
              nativeType: r.native_type,
              isNullable: r.is_nullable === 'YES',
              isPrimaryKey: r.is_pk,
              defaultValue: r.column_default ?? undefined,
              maxLength: r.max_length ?? undefined,
              comment: r.comment ?? undefined,
            }),
          );
        },
      );
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const [rows] = await connection.query(
          `SELECT
             COLUMN_NAME AS name,
             DATA_TYPE AS data_type,
             COLUMN_TYPE AS native_type,
             IS_NULLABLE AS is_nullable,
             COLUMN_KEY AS column_key,
             COLUMN_DEFAULT AS column_default,
             CHARACTER_MAXIMUM_LENGTH AS max_length,
             COLUMN_COMMENT AS comment
           FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
          [schema, table],
        );
        return (
          rows as {
            name: string;
            data_type: string;
            native_type: string;
            is_nullable: string;
            column_key: string;
            column_default: string | null;
            max_length: number | null;
            comment: string;
          }[]
        ).map((r) => ({
          name: r.name,
          dataType: r.data_type,
          nativeType: r.native_type,
          isNullable: r.is_nullable === 'YES',
          isPrimaryKey: r.column_key === 'PRI',
          defaultValue: r.column_default ?? undefined,
          maxLength: r.max_length ?? undefined,
          comment: r.comment || undefined,
        }));
      });
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const db = sanitizeSnowflakeId(database);
        const s = sanitizeSnowflakeId(schema);
        const t = sanitizeSnowflakeId(table);
        const { rows: colRows } = await snowflakeExec(
          sfConn,
          `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT,
                  CHARACTER_MAXIMUM_LENGTH, COMMENT
           FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
           ORDER BY ORDINAL_POSITION`,
          [schema, table],
        );
        const { rows: pkRows } = await snowflakeExec(
          sfConn,
          `SHOW PRIMARY KEYS IN TABLE "${db}"."${s}"."${t}"`,
        );
        const pkCols = new Set(pkRows.map((r) => (r['column_name'] as string).toUpperCase()));
        return colRows.map((r) => {
          const colName = r['COLUMN_NAME'] as string;
          return {
            name: colName,
            dataType: r['DATA_TYPE'] as string,
            nativeType: r['DATA_TYPE'] as string,
            isNullable: r['IS_NULLABLE'] === 'YES',
            isPrimaryKey: pkCols.has(colName.toUpperCase()),
            defaultValue: (r['COLUMN_DEFAULT'] as string) ?? undefined,
            maxLength: r['CHARACTER_MAXIMUM_LENGTH'] != null ? Number(r['CHARACTER_MAXIMUM_LENGTH']) : undefined,
            comment: (r['COMMENT'] as string) ?? undefined,
          };
        });
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function listForeignKeys(
  conn: ConnectionConfig,
  database: string,
  schema: string,
): Promise<ForeignKeyInfo[]> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const res = await client.query(
            `SELECT
               tc.constraint_name,
               kcu.table_schema AS from_schema,
               kcu.table_name AS from_table,
               array_agg(kcu.column_name ORDER BY kcu.ordinal_position) AS from_columns,
               ccu.table_schema AS to_schema,
               ccu.table_name AS to_table,
               array_agg(ccu.column_name ORDER BY kcu.ordinal_position) AS to_columns
             FROM information_schema.table_constraints tc
             JOIN information_schema.key_column_usage kcu
               ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
             JOIN information_schema.constraint_column_usage ccu
               ON tc.constraint_name = ccu.constraint_name AND tc.table_schema = ccu.table_schema
             WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = $1
             GROUP BY tc.constraint_name, kcu.table_schema, kcu.table_name, ccu.table_schema, ccu.table_name
             ORDER BY kcu.table_name, tc.constraint_name`,
            [schema],
          );
          return res.rows.map(
            (r: {
              constraint_name: string;
              from_schema: string;
              from_table: string;
              from_columns: unknown;
              to_schema: string;
              to_table: string;
              to_columns: unknown;
            }) => ({
              constraintName: r.constraint_name,
              fromSchema: r.from_schema,
              fromTable: r.from_table,
              fromColumns: ensureArray(r.from_columns),
              toSchema: r.to_schema,
              toTable: r.to_table,
              toColumns: ensureArray(r.to_columns),
            }),
          );
        },
      );
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const [rows] = await connection.query(
          `SELECT
             CONSTRAINT_NAME AS constraint_name,
             TABLE_SCHEMA AS from_schema,
             TABLE_NAME AS from_table,
             COLUMN_NAME AS from_column,
             REFERENCED_TABLE_SCHEMA AS to_schema,
             REFERENCED_TABLE_NAME AS to_table,
             REFERENCED_COLUMN_NAME AS to_column
           FROM information_schema.KEY_COLUMN_USAGE
           WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL
           ORDER BY TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`,
          [schema],
        );
        const grouped = new Map<string, ForeignKeyInfo>();
        for (const r of rows as {
          constraint_name: string;
          from_schema: string;
          from_table: string;
          from_column: string;
          to_schema: string;
          to_table: string;
          to_column: string;
        }[]) {
          const key = r.constraint_name;
          if (!grouped.has(key)) {
            grouped.set(key, {
              constraintName: r.constraint_name,
              fromSchema: r.from_schema,
              fromTable: r.from_table,
              fromColumns: [],
              toSchema: r.to_schema,
              toTable: r.to_table,
              toColumns: [],
            });
          }
          const fk = grouped.get(key)!;
          fk.fromColumns.push(r.from_column);
          fk.toColumns.push(r.to_column);
        }
        return [...grouped.values()];
      });
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const db = sanitizeSnowflakeId(database);
        const s = sanitizeSnowflakeId(schema);
        const { rows } = await snowflakeExec(
          sfConn,
          `SHOW IMPORTED KEYS IN SCHEMA "${db}"."${s}"`,
        );
        const grouped = new Map<string, ForeignKeyInfo>();
        for (const r of rows) {
          const key = r['fk_name'] as string;
          if (!grouped.has(key)) {
            grouped.set(key, {
              constraintName: key,
              fromSchema: r['fk_schema_name'] as string,
              fromTable: r['fk_table_name'] as string,
              fromColumns: [],
              toSchema: r['pk_schema_name'] as string,
              toTable: r['pk_table_name'] as string,
              toColumns: [],
            });
          }
          const fk = grouped.get(key)!;
          fk.fromColumns.push(r['fk_column_name'] as string);
          fk.toColumns.push(r['pk_column_name'] as string);
        }
        return [...grouped.values()];
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function getSampleData(
  conn: ConnectionConfig,
  database: string,
  schema: string,
  table: string,
  limit = 10,
): Promise<SampleDataResult> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const escapedSchema = schema.replace(/"/g, '""');
          const escapedTable = table.replace(/"/g, '""');
          const res = await client.query(
            `SELECT * FROM "${escapedSchema}"."${escapedTable}" LIMIT $1`,
            [limit],
          );
          return {
            columns: res.fields.map((f: { name: string }) => f.name),
            rows: res.rows.map((r: Record<string, unknown>) =>
              res.fields.map((f: { name: string }) => r[f.name]),
            ),
          };
        },
      );
    case 'mysql':
      return mysqlQuery(conn, async (connection) => {
        const escapedSchema = schema.replace(/`/g, '``');
        const escapedTable = table.replace(/`/g, '``');
        const [rows, fields] = await connection.query(
          `SELECT * FROM \`${escapedSchema}\`.\`${escapedTable}\` LIMIT ?`,
          [limit],
        );
        const cols = (
          fields as { name: string }[]
        ).map((f) => f.name);
        return {
          columns: cols,
          rows: (rows as Record<string, unknown>[]).map((r) =>
            cols.map((c) => r[c]),
          ),
        };
      });
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const db = sanitizeSnowflakeId(database);
        const s = sanitizeSnowflakeId(schema);
        const t = sanitizeSnowflakeId(table);
        const { columns, rows } = await snowflakeExec(
          sfConn,
          `SELECT * FROM "${db}"."${s}"."${t}" LIMIT ${limit}`,
        );
        return {
          columns,
          rows: rows.map((row) => columns.map((col) => row[col])),
        };
      });
    default:
      throw new Error(`Discovery not yet supported for '${conn.dbType}'`);
  }
}

export async function getColumnStats(
  conn: ConnectionConfig,
  database: string,
  schema: string,
  table: string,
  column: string,
): Promise<ColumnStatsResult> {
  switch (conn.dbType) {
    case 'postgresql':
      return pgQuery(
        { ...conn, databaseName: database },
        async (client) => {
          const escapedSchema = schema.replace(/"/g, '""');
          const escapedTable = table.replace(/"/g, '""');
          const escapedColumn = column.replace(/"/g, '""');
          const fqCol = `"${escapedSchema}"."${escapedTable}"."${escapedColumn}"`;
          const fqTable = `"${escapedSchema}"."${escapedTable}"`;

          const res = await client.query(`
            SELECT
              COUNT(DISTINCT ${fqCol})::int AS distinct_count,
              COUNT(*) FILTER (WHERE ${fqCol} IS NULL)::int AS null_count,
              COUNT(*)::int AS total_count,
              MIN(${fqCol}::text) AS min_val,
              MAX(${fqCol}::text) AS max_val
            FROM ${fqTable}
          `);

          const sampleRes = await client.query(`
            SELECT DISTINCT ${fqCol}::text AS val
            FROM ${fqTable}
            WHERE ${fqCol} IS NOT NULL
            LIMIT 10
          `);

          const row = res.rows[0];
          return {
            distinctCount: row.distinct_count,
            nullCount: row.null_count,
            totalCount: row.total_count,
            min: row.min_val ?? undefined,
            max: row.max_val ?? undefined,
            sampleValues: sampleRes.rows.map(
              (r: { val: unknown }) => r.val,
            ),
          };
        },
      );
    case 'snowflake':
      return sfQuery(conn, database, async (sfConn) => {
        const db = sanitizeSnowflakeId(database);
        const s = sanitizeSnowflakeId(schema);
        const t = sanitizeSnowflakeId(table);
        const c = sanitizeSnowflakeId(column);
        const { rows: statsRows } = await snowflakeExec(
          sfConn,
          `SELECT COUNT(DISTINCT "${c}") AS "distinctCount",
                  COUNT(*) - COUNT("${c}") AS "nullCount",
                  COUNT(*) AS "totalCount",
                  MIN("${c}")::VARCHAR AS "min",
                  MAX("${c}")::VARCHAR AS "max"
           FROM "${db}"."${s}"."${t}"`,
        );
        const { rows: sampleRows } = await snowflakeExec(
          sfConn,
          `SELECT DISTINCT "${c}"::VARCHAR AS "val"
           FROM "${db}"."${s}"."${t}"
           WHERE "${c}" IS NOT NULL
           LIMIT 10`,
        );
        const stats = statsRows[0];
        return {
          distinctCount: parseInt(stats['distinctCount'] as string, 10),
          nullCount: parseInt(stats['nullCount'] as string, 10),
          totalCount: parseInt(stats['totalCount'] as string, 10),
          min: stats['min'] ?? undefined,
          max: stats['max'] ?? undefined,
          sampleValues: sampleRows.map((r) => r['val']),
        };
      });
    default:
      throw new Error(
        `Column stats not yet supported for '${conn.dbType}'`,
      );
  }
}

// ── Driver helpers ───────────────────────────────────────────────────────────

async function pgQuery<T>(
  conn: ConnectionConfig,
  fn: (client: import('pg').Client) => Promise<T>,
): Promise<T> {
  const pg = await import('pg');
  const client = new pg.default.Client({
    host: conn.host,
    port: conn.port,
    database: conn.databaseName || undefined,
    user: conn.username || undefined,
    password: conn.password || undefined,
    ssl: conn.useSsl ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 15_000,
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function mysqlQuery<T>(
  conn: ConnectionConfig,
  fn: (connection: import('mysql2/promise').Connection) => Promise<T>,
): Promise<T> {
  const mysql = await import('mysql2/promise');
  const connection = await mysql.createConnection({
    host: conn.host,
    port: conn.port,
    database: conn.databaseName || undefined,
    user: conn.username || undefined,
    password: conn.password || undefined,
    ssl: conn.useSsl ? {} : undefined,
    connectTimeout: 15_000,
  });
  try {
    return await fn(connection);
  } finally {
    await connection.end();
  }
}

async function sfQuery<T>(
  conn: ConnectionConfig,
  database: string | undefined,
  fn: (sfConn: Awaited<ReturnType<typeof snowflakeConnect>>) => Promise<T>,
): Promise<T> {
  const sfConn = await snowflakeConnect(conn, database);
  try {
    return await fn(sfConn);
  } finally {
    snowflakeDestroy(sfConn);
  }
}
