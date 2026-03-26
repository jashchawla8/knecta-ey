export interface ConnectionConfig {
  name: string;
  dbType: DbType;
  host: string;
  port: number;
  databaseName?: string;
  username?: string;
  password?: string;
  useSsl: boolean;
  options?: Record<string, unknown>;
  createdAt: string;
}

export interface CliConfig {
  defaultProvider?: string;
  defaultModel?: string;
  outputDir?: string;
  dbUrl?: string;
  encryptionKey?: string;
  connections: ConnectionConfig[];
}

export const DEFAULT_CONFIG: CliConfig = {
  connections: [],
};

export const SUPPORTED_DB_TYPES = [
  'postgresql',
  'mysql',
  'sqlserver',
  'snowflake',
  'databricks',
  's3',
  'azure_blob',
] as const;

export type DbType = (typeof SUPPORTED_DB_TYPES)[number];

export const DEFAULT_PORTS: Record<DbType, number> = {
  postgresql: 5432,
  mysql: 3306,
  sqlserver: 1433,
  snowflake: 443,
  databricks: 443,
  s3: 443,
  azure_blob: 443,
};

export const CONFIG_KEYS = [
  'default-provider',
  'default-model',
  'output-dir',
  'db-url',
  'encryption-key',
] as const;

export type ConfigKey = (typeof CONFIG_KEYS)[number];
