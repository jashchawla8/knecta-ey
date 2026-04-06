import { createDecipheriv } from 'node:crypto';
import { loadEnvConfig } from '../config/env.js';
import { loadConfig } from '../config/store.js';
import type { ConnectionConfig, DbType } from '../types/index.js';

let prismaClient: import('@prisma/client').PrismaClient | null = null;

function getDbUrl(): string | undefined {
  const env = loadEnvConfig();
  const config = loadConfig();
  return env.knectaDbUrl || config.dbUrl;
}

export function isConnectedMode(): boolean {
  return !!getDbUrl();
}

async function getPrisma(): Promise<import('@prisma/client').PrismaClient> {
  if (prismaClient) return prismaClient;

  const url = getDbUrl();
  if (!url) throw new Error('Connected mode not configured. Set KNECTA_DB_URL or config db-url.');

  process.env.DATABASE_URL = url;

  const { PrismaClient } = await import('@prisma/client');
  prismaClient = new PrismaClient({ datasourceUrl: url });
  return prismaClient;
}

export async function disconnect(): Promise<void> {
  if (prismaClient) {
    await prismaClient.$disconnect();
    prismaClient = null;
  }
}

// ── Connections from DB ──────────────────────────────────────────────────────

function decryptCredential(encrypted: string): string {
  const env = loadEnvConfig();
  const config = loadConfig();
  const keyStr = env.encryptionKey || config.encryptionKey;

  if (!keyStr) {
    throw new Error('ENCRYPTION_KEY required to decrypt DB connection credentials');
  }

  const parts = encrypted.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted credential format');

  const [ivB64, authTagB64, ciphertextB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const ciphertext = Buffer.from(ciphertextB64, 'base64');

  let key: Buffer;
  const base64Decoded = Buffer.from(keyStr, 'base64');
  if (base64Decoded.length === 32) {
    key = base64Decoded;
  } else {
    const rawKey = Buffer.from(keyStr, 'utf8');
    if (rawKey.length === 32) {
      key = rawKey;
    } else {
      throw new Error('ENCRYPTION_KEY must be exactly 32 bytes');
    }
  }

  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export async function listDbConnections(): Promise<ConnectionConfig[]> {
  const prisma = await getPrisma();
  const rows = await prisma.dataConnection.findMany({
    orderBy: { name: 'asc' },
  });

  return rows.map((r: Record<string, unknown>) => {
    let password: string | undefined;
    if (r.encryptedCredential) {
      try {
        password = decryptCredential(r.encryptedCredential as string);
      } catch {
        password = undefined;
      }
    }
    return {
      name: r.name as string,
      dbType: r.dbType as DbType,
      host: r.host as string,
      port: r.port as number,
      databaseName: (r.databaseName as string) || undefined,
      username: (r.username as string) || undefined,
      password,
      useSsl: r.useSsl as boolean,
      options: (r.options as Record<string, unknown>) || undefined,
      createdAt: (r.createdAt as Date).toISOString(),
    };
  });
}

export async function getDbConnection(name: string): Promise<ConnectionConfig | undefined> {
  const connections = await listDbConnections();
  return connections.find((c) => c.name.toLowerCase() === name.toLowerCase());
}

// ── Model persistence to DB ──────────────────────────────────────────────────

interface PersistModelParams {
  name: string;
  description: string;
  connectionId?: string;
  databaseName: string;
  model: Record<string, unknown>;
  tableCount: number;
  fieldCount: number;
  relationshipCount: number;
  metricCount: number;
}

export async function persistModelToDb(params: PersistModelParams): Promise<string> {
  const prisma = await getPrisma();

  const record = await prisma.semanticModel.create({
    data: {
      name: params.name,
      description: params.description,
      connectionId: params.connectionId || null,
      databaseName: params.databaseName,
      status: 'ready',
      model: params.model as object,
      tableCount: params.tableCount,
      fieldCount: params.fieldCount,
      relationshipCount: params.relationshipCount,
      metricCount: params.metricCount,
      createdByUserId: 'cli',
    },
  });

  return record.id;
}

export async function listDbModels(): Promise<
  Array<{
    id: string;
    name: string;
    status: string;
    tableCount: number;
    fieldCount: number;
    relationshipCount: number;
    createdAt: string;
  }>
> {
  const prisma = await getPrisma();
  const rows = await prisma.semanticModel.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      status: true,
      tableCount: true,
      fieldCount: true,
      relationshipCount: true,
      createdAt: true,
    },
  });
  return rows.map((r: Record<string, unknown>) => ({
    id: r.id as string,
    name: r.name as string,
    status: r.status as string,
    tableCount: (r.tableCount as number) || 0,
    fieldCount: (r.fieldCount as number) || 0,
    relationshipCount: (r.relationshipCount as number) || 0,
    createdAt: (r.createdAt as Date).toISOString(),
  }));
}
