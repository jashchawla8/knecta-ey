import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { NeoOntologyService } from './neo-ontology.service';
import { ExternalOntologyService } from './external-ontology.service';
import type { TableValidationResult } from './external-ontology.service';
import { CreateOntologyDto } from './dto/create-ontology.dto';
import {
  ImportExternalOntologyDto,
  PreviewExternalOntologyDto,
} from './dto/import-external-ontology.dto';
import { OntologyQueryDto } from './dto/ontology-query.dto';
import { exportGraphToTurtle } from './utils/rdf-exporter.util';

@Injectable()
export class OntologiesService {
  private readonly logger = new Logger(OntologiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly neoOntologyService: NeoOntologyService,
    private readonly externalOntologyService: ExternalOntologyService,
    private readonly discoveryService: DiscoveryService,
  ) {}

  /**
   * List ontologies with pagination and filtering
   */
  async list(query: OntologyQueryDto) {
    const { page, pageSize, search, status, sortBy, sortOrder } = query;
    const skip = (page - 1) * pageSize;

    // Build where clause
    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (status) {
      where.status = status;
    }

    // Execute query
    const [items, total] = await Promise.all([
      this.prisma.ontology.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { [sortBy]: sortOrder },
        include: {
          semanticModel: {
            select: {
              name: true,
              status: true,
            },
          },
        },
      }),
      this.prisma.ontology.count({ where }),
    ]);

    return {
      items: items.map((ontology) => this.mapOntology(ontology)),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Get ontology by ID
   */
  async getById(id: string) {
    const ontology = await this.prisma.ontology.findUnique({
      where: { id },
      include: {
        semanticModel: {
          select: {
            name: true,
            status: true,
          },
        },
      },
    });

    if (!ontology) {
      throw new NotFoundException(`Ontology with ID ${id} not found`);
    }

    return this.mapOntology(ontology);
  }

  /**
   * Create a new ontology from semantic model
   */
  async create(dto: CreateOntologyDto, userId: string) {
    // Find the semantic model by ID and verify it exists
    const semanticModel = await this.prisma.semanticModel.findUnique({
      where: { id: dto.semanticModelId },
    });

    if (!semanticModel) {
      throw new NotFoundException(
        `Semantic model with ID ${dto.semanticModelId} not found`,
      );
    }

    // Verify it has status 'ready'
    if (semanticModel.status !== 'ready') {
      throw new BadRequestException('Semantic model must be in ready status');
    }

    // Verify it has model data
    if (!semanticModel.model) {
      throw new BadRequestException('Semantic model has no data');
    }

    // Create PG record with status 'creating'
    let ontology = await this.prisma.ontology.create({
      data: {
        name: dto.name,
        description: dto.description,
        semanticModelId: dto.semanticModelId,
        createdByUserId: userId,
        status: 'creating',
      },
      include: {
        semanticModel: {
          select: {
            name: true,
            status: true,
          },
        },
      },
    });

    try {
      // Create graph in Neo4j
      const { nodeCount, relationshipCount } =
        await this.neoOntologyService.createGraph(
          ontology.id,
          semanticModel.model,
        );

      // Update PG record with success
      ontology = await this.prisma.ontology.update({
        where: { id: ontology.id },
        data: {
          status: 'ready',
          nodeCount,
          relationshipCount,
        },
        include: {
          semanticModel: {
            select: {
              name: true,
              status: true,
            },
          },
        },
      });

      this.logger.log(
        `Ontology ${ontology.name} created successfully by user ${userId}`,
      );
    } catch (error) {
      // Update PG record with failure
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      ontology = await this.prisma.ontology.update({
        where: { id: ontology.id },
        data: {
          status: 'failed',
          errorMessage,
        },
        include: {
          semanticModel: {
            select: {
              name: true,
              status: true,
            },
          },
        },
      });

      this.logger.error(
        `Failed to create ontology graph for ${ontology.name}`,
        error,
      );
    }

    // Create audit event
    await this.createAuditEvent(
      userId,
      'ontology.created',
      'ontology',
      ontology.id,
      {
        name: ontology.name,
        semanticModelId: dto.semanticModelId,
        status: ontology.status,
      },
    );

    return this.mapOntology(ontology);
  }

  /**
   * Preview what would be imported from an external Neo4j graph **without**
   * persisting anything.  Returns datasets, relationships, stats, and
   * optional table-validation results.
   */
  async previewExternalGraph(dto: PreviewExternalOntologyDto) {
    // 1. Read and translate the external graph
    const result = await this.externalOntologyService.readAndTranslate(
      dto.neo4jUri,
      dto.neo4jUser,
      dto.neo4jPassword,
      dto.neo4jDatabase,
    );

    const datasets = result.model?.semantic_model?.[0]?.datasets ?? [];
    const relationships =
      result.model?.semantic_model?.[0]?.relationships ?? [];

    const totalFields = datasets.reduce(
      (sum: number, ds: { fields?: unknown[] }) =>
        sum + (ds.fields?.length ?? 0),
      0,
    );

    // 2. Optionally validate tables if a connectionId was supplied
    let tableValidation: TableValidationResult | undefined;

    if (dto.connectionId) {
      const connection = await this.prisma.dataConnection.findUnique({
        where: { id: dto.connectionId },
      });

      if (!connection) {
        throw new NotFoundException(
          `DataConnection ${dto.connectionId} not found`,
        );
      }

      tableValidation = await this.validateTargetTables(
        dto.connectionId,
        connection,
        datasets,
        dto.targetDatabase,
        dto.targetSchema,
      );
    }

    // 3. Build a compact summary of each dataset
    const datasetSummaries = datasets.map(
      (ds: { name?: string; source?: string; fields?: unknown[] }) => ({
        name: ds.name ?? '(unnamed)',
        source: ds.source ?? '(no source)',
        fieldCount: ds.fields?.length ?? 0,
      }),
    );

    // 4. Build a compact summary of each relationship
    const relationshipSummaries = relationships.map(
      (r: {
        name?: string;
        from?: string;
        to?: string;
        from_columns?: string[];
        to_columns?: string[];
      }) => ({
        name: r.name ?? '(unnamed)',
        from: r.from ?? '?',
        to: r.to ?? '?',
        fromColumns: r.from_columns ?? [],
        toColumns: r.to_columns ?? [],
      }),
    );

    return {
      stats: {
        ...result.stats,
        totalFields,
      },
      datasets: datasetSummaries,
      relationships: relationshipSummaries,
      ...(tableValidation ? { tableValidation } : {}),
    };
  }

  /**
   * Import ontology from an external Neo4j graph that contains OSI semantic YAMLs.
   * Creates both a SemanticModel and an Ontology in one operation.
   */
  async importFromExternalGraph(dto: ImportExternalOntologyDto, userId: string) {
    // 1. Validate the DataConnection exists
    const connection = await this.prisma.dataConnection.findUnique({
      where: { id: dto.connectionId },
    });

    if (!connection) {
      throw new NotFoundException(
        `Data connection with ID ${dto.connectionId} not found`,
      );
    }

    // 2. Read and translate from external Neo4j
    this.logger.log(`Reading external Neo4j graph at ${dto.neo4jUri}...`);
    const { model, stats } =
      await this.externalOntologyService.readAndTranslate(
        dto.neo4jUri,
        dto.neo4jUser,
        dto.neo4jPassword,
        dto.neo4jDatabase,
      );

    if (stats.datasetsExtracted === 0) {
      throw new BadRequestException(
        'No datasets with valid semantic YAML found in the external graph',
      );
    }

    this.logger.log(
      `Extracted ${stats.datasetsExtracted} datasets, ` +
        `${stats.relationshipsTranslated} relationships from external graph`,
    );

    // 2b. Validate that referenced tables exist in the target DataConnection
    const tableValidation = await this.validateTargetTables(
      dto.connectionId,
      connection,
      model.semantic_model[0].datasets,
      dto.targetDatabase,
      dto.targetSchema,
    );
    stats.tableValidation = tableValidation;

    if (!tableValidation.skipped) {
      this.logger.log(
        `Table validation: ${tableValidation.found.length} found, ` +
          `${tableValidation.missing.length} missing in target DB`,
      );
      if (tableValidation.missing.length > 0) {
        this.logger.warn(
          `Tables not found in target database: ${tableValidation.missing.join(', ')}`,
        );
      }
    } else {
      this.logger.warn(
        `Table validation skipped: ${tableValidation.error || 'unknown reason'}`,
      );
    }

    // 2c. Normalise dataset `source` fields to match the target DB's
    //     identifier-casing convention.  PostgreSQL folds to lower-case,
    //     Snowflake folds to UPPER-CASE, others left as-is.
    this.normaliseSourceCasing(
      model.semantic_model[0].datasets,
      connection.dbType,
    );
    if (model.semantic_model[0].relationships) {
      this.normaliseRelationshipCasing(
        model.semantic_model[0].relationships,
        connection.dbType,
      );
    }

    // 2d. Apply explicit table mappings (source rewriting)
    if (dto.tableMappings && Object.keys(dto.tableMappings).length > 0) {
      this.applyTableMappings(
        model.semantic_model[0].datasets,
        dto.tableMappings,
      );
    }

    // 3. Count total fields across all datasets
    const totalFields = model.semantic_model[0].datasets.reduce(
      (sum, ds) => sum + (ds.fields?.length || 0),
      0,
    );

    // 4. Create SemanticModel row in Postgres
    const semanticModel = await this.prisma.semanticModel.create({
      data: {
        name: dto.name,
        description:
          dto.description || `Imported from external Neo4j: ${dto.neo4jUri}`,
        connectionId: dto.connectionId,
        databaseName: connection.databaseName || '',
        status: 'ready',
        model: model as any,
        tableCount: stats.datasetsExtracted,
        fieldCount: totalFields,
        relationshipCount: stats.relationshipsTranslated,
        createdByUserId: userId,
      },
    });

    // 5. Create Ontology row with status 'creating'
    let ontology = await this.prisma.ontology.create({
      data: {
        name: dto.name,
        description: dto.description,
        semanticModelId: semanticModel.id,
        createdByUserId: userId,
        status: 'creating',
      },
      include: {
        semanticModel: {
          select: { name: true, status: true },
        },
      },
    });

    try {
      // 6. Create graph in internal Neo4j (+ embeddings)
      const { nodeCount, relationshipCount } =
        await this.neoOntologyService.createGraph(ontology.id, model);

      // 7. Update Ontology to 'ready'
      ontology = await this.prisma.ontology.update({
        where: { id: ontology.id },
        data: {
          status: 'ready',
          nodeCount,
          relationshipCount,
        },
        include: {
          semanticModel: {
            select: { name: true, status: true },
          },
        },
      });

      this.logger.log(
        `Ontology "${ontology.name}" imported successfully by user ${userId}`,
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';

      ontology = await this.prisma.ontology.update({
        where: { id: ontology.id },
        data: {
          status: 'failed',
          errorMessage,
        },
        include: {
          semanticModel: {
            select: { name: true, status: true },
          },
        },
      });

      this.logger.error(
        `Failed to create ontology graph for ${ontology.name}`,
        error,
      );
    }

    // Audit event
    await this.createAuditEvent(
      userId,
      'ontology.imported',
      'ontology',
      ontology.id,
      {
        name: ontology.name,
        source: dto.neo4jUri,
        stats,
      },
    );

    return {
      ...this.mapOntology(ontology),
      importStats: stats,
    };
  }

  // ====================================================================
  // Target-table validation
  // ====================================================================

  /**
   * Validate that the tables referenced in the imported datasets actually
   * exist in the target DataConnection.
   *
   * This is an **advisory** check — it never blocks the import.  The result
   * is returned in the response so the caller (or UI) can decide what to do.
   *
   * Each dataset's `source` field is parsed as `database.schema.table`,
   * `schema.table`, or `table`.  Missing parts are filled with defaults
   * derived from the connection and optional overrides in the DTO.
   */
  private async validateTargetTables(
    connectionId: string,
    connection: { databaseName: string | null; dbType: string },
    datasets: Array<{ source?: string; name: string }>,
    targetDatabaseOverride?: string,
    targetSchemaOverride?: string,
  ): Promise<TableValidationResult> {
    try {
      const defaultDb =
        targetDatabaseOverride || connection.databaseName || '';
      const defaultSchema =
        targetSchemaOverride || this.getDefaultSchema(connection.dbType);

      // Parse every dataset's `source` into { database, schema, table }
      const refs: Array<{
        source: string;
        database: string;
        schema: string;
        table: string;
      }> = [];

      for (const ds of datasets) {
        if (!ds.source) continue;
        const parts = ds.source.split('.');

        if (parts.length >= 3) {
          refs.push({
            source: ds.source,
            database: targetDatabaseOverride || parts[0],
            schema: targetSchemaOverride || parts[1],
            table: parts.slice(2).join('.'),
          });
        } else if (parts.length === 2) {
          refs.push({
            source: ds.source,
            database: defaultDb,
            schema: targetSchemaOverride || parts[0],
            table: parts[1],
          });
        } else {
          refs.push({
            source: ds.source,
            database: defaultDb,
            schema: defaultSchema,
            table: parts[0],
          });
        }
      }

      if (refs.length === 0) {
        return {
          found: [],
          missing: [],
          skipped: true,
          error: 'No source references found in datasets',
        };
      }

      // Group by (database, schema) to minimise listTables calls
      const groups = new Map<
        string,
        { database: string; schema: string; refs: typeof refs }
      >();

      for (const ref of refs) {
        const key = `${ref.database}||${ref.schema}`;
        if (!groups.has(key)) {
          groups.set(key, {
            database: ref.database,
            schema: ref.schema,
            refs: [],
          });
        }
        groups.get(key)!.refs.push(ref);
      }

      const found: string[] = [];
      const missing: string[] = [];

      for (const [, group] of groups) {
        try {
          const result = await this.discoveryService.listTables(
            connectionId,
            group.database,
            group.schema,
          );

          const actualNames = new Set(
            result.data.map((t: { name: string }) => t.name.toUpperCase()),
          );

          for (const ref of group.refs) {
            if (actualNames.has(ref.table.toUpperCase())) {
              found.push(ref.source);
            } else {
              missing.push(ref.source);
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unknown error';
          this.logger.warn(
            `Could not list tables for ${group.database}.${group.schema}: ${msg}`,
          );
          // If discovery fails for a group, all its tables are "missing"
          for (const ref of group.refs) {
            missing.push(ref.source);
          }
        }
      }

      return { found, missing, skipped: false };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      this.logger.warn(`Table validation failed: ${msg}`);
      return { found: [], missing: [], skipped: true, error: msg };
    }
  }

  /**
   * Return the conventional default schema name for a given database type.
   */
  private getDefaultSchema(dbType: string): string {
    switch (dbType) {
      case 'snowflake':
        return 'PUBLIC';
      case 'mysql':
      case 'databricks':
        return 'default';
      default:
        return 'public';
    }
  }

  /**
   * Normalise all SQL identifiers inside the semantic model to match
   * the target database's default identifier casing.
   *
   * PostgreSQL folds unquoted identifiers to **lowercase**.
   * Snowflake folds them to **UPPERCASE**.
   * Other engines are left as-is (case-insensitive or mixed).
   *
   * This avoids the common problem where the external ontology stores
   * uppercase identifiers like `FIELD_IDENTIFIER`, the LLM generates
   * double-quoted SQL (`"FIELD_IDENTIFIER"`), and PostgreSQL fails
   * because the actual column is lowercase.
   *
   * Mutates: dataset.source, field expressions, primary_key, unique_keys,
   *          and relationship from_columns / to_columns.
   */
  private normaliseSourceCasing(
    datasets: Array<{
      source?: string;
      name?: string;
      primary_key?: string[];
      unique_keys?: string[][];
      fields?: Array<{
        name?: string;
        expression?: { dialects?: Array<{ expression?: string }> };
      }>;
    }>,
    dbType: string,
  ): void {
    const transform: ((s: string) => string) | null =
      dbType === 'postgresql' || dbType === 'mysql'
        ? (s) => s.toLowerCase()
        : dbType === 'snowflake'
          ? (s) => s.toUpperCase()
          : null;

    if (!transform) return;

    for (const ds of datasets) {
      // source (table reference)
      if (ds.source) ds.source = transform(ds.source);

      // primary_key columns
      if (ds.primary_key) {
        ds.primary_key = ds.primary_key.map(transform);
      }

      // unique_keys column groups
      if (ds.unique_keys) {
        ds.unique_keys = ds.unique_keys.map((group) => group.map(transform));
      }

      // field SQL expressions
      if (ds.fields) {
        for (const field of ds.fields) {
          if (field.expression?.dialects) {
            for (const dialect of field.expression.dialects) {
              if (dialect.expression) {
                dialect.expression = transform(dialect.expression);
              }
            }
          }
        }
      }
    }

    this.logger.log(
      `Normalised ${datasets.length} dataset identifiers to ` +
        `${dbType === 'snowflake' ? 'UPPER' : 'lower'}case for ${dbType}`,
    );
  }

  /**
   * Normalise relationship column references to match the target DB casing.
   */
  private normaliseRelationshipCasing(
    relationships: Array<{
      from_columns?: string[];
      to_columns?: string[];
    }>,
    dbType: string,
  ): void {
    const transform: ((s: string) => string) | null =
      dbType === 'postgresql' || dbType === 'mysql'
        ? (s) => s.toLowerCase()
        : dbType === 'snowflake'
          ? (s) => s.toUpperCase()
          : null;

    if (!transform) return;

    for (const rel of relationships) {
      if (rel.from_columns) {
        rel.from_columns = rel.from_columns.map(transform);
      }
      if (rel.to_columns) {
        rel.to_columns = rel.to_columns.map(transform);
      }
    }
  }

  /**
   * Rewrite dataset `source` fields using an explicit mapping supplied by the
   * caller.  This lets the user remap tables from the external ontology to
   * different table references in the target database — e.g. when the Neo4j
   * graph references `TRUSTED_DB.PROD_VOL.WELL` but the actual Postgres
   * table is `public.well`.
   *
   * The matching is **case-insensitive** so that `PUBLIC.WELL` maps the same
   * as `public.well`.  If a dataset's source is not in the map, it is left
   * unchanged.
   *
   * This runs BEFORE case normalisation so both transformations compose.
   */
  private applyTableMappings(
    datasets: Array<{ source?: string; name?: string }>,
    tableMappings: Record<string, string>,
  ): void {
    // Build a lowercase-keyed lookup for case-insensitive matching
    const lookup = new Map<string, string>();
    for (const [from, to] of Object.entries(tableMappings)) {
      lookup.set(from.toLowerCase(), to);
    }

    let rewritten = 0;
    for (const ds of datasets) {
      if (!ds.source) continue;
      const mapped = lookup.get(ds.source.toLowerCase());
      if (mapped !== undefined) {
        const old = ds.source;
        ds.source = mapped;
        rewritten++;
        this.logger.debug(`Table mapping: ${old} → ${mapped}`);
      }
    }

    this.logger.log(
      `Applied table mappings: ${rewritten}/${datasets.length} datasets rewritten`,
    );
  }

  /**
   * Delete ontology (from both PostgreSQL and Neo4j)
   */
  async delete(id: string, userId: string) {
    // Verify ontology exists
    const ontology = await this.prisma.ontology.findUnique({
      where: { id },
    });

    if (!ontology) {
      throw new NotFoundException(`Ontology with ID ${id} not found`);
    }

    // Try to delete from Neo4j (log warning if it fails, but still delete PG record)
    try {
      await this.neoOntologyService.deleteGraph(id);
    } catch (error) {
      this.logger.warn(
        `Failed to delete Neo4j graph for ontology ${id}, continuing with PG deletion`,
        error,
      );
    }

    // Delete PG record
    await this.prisma.ontology.delete({
      where: { id },
    });

    // Create audit event
    await this.createAuditEvent(userId, 'ontology.deleted', 'ontology', id, {
      name: ontology.name,
    });

    this.logger.log(`Ontology ${ontology.name} deleted by user ${userId}`);
  }

  /**
   * Get graph representation for visualization
   */
  async getGraph(id: string) {
    // Verify ontology exists
    const ontology = await this.prisma.ontology.findUnique({
      where: { id },
    });

    if (!ontology) {
      throw new NotFoundException(`Ontology with ID ${id} not found`);
    }

    // Verify status is 'ready'
    if (ontology.status !== 'ready') {
      throw new BadRequestException('Ontology graph is not ready');
    }

    // Get graph from Neo4j
    return this.neoOntologyService.getGraph(id);
  }

  /**
   * Export ontology as RDF Turtle format
   */
  async exportRdf(id: string): Promise<{ rdf: string; name: string }> {
    const ontology = await this.getById(id);

    if (ontology.status !== 'ready') {
      throw new BadRequestException('Ontology must be in ready status to export');
    }

    const graph = await this.neoOntologyService.getGraph(id);
    const rdf = exportGraphToTurtle(ontology, graph);

    return { rdf, name: ontology.name };
  }

  /**
   * Map Prisma ontology to API response
   */
  private mapOntology(ontology: any) {
    return {
      id: ontology.id,
      name: ontology.name,
      description: ontology.description,
      semanticModelId: ontology.semanticModelId,
      semanticModel: ontology.semanticModel
        ? {
            name: ontology.semanticModel.name,
            status: ontology.semanticModel.status,
          }
        : null,
      status: ontology.status,
      nodeCount: ontology.nodeCount,
      relationshipCount: ontology.relationshipCount,
      errorMessage: ontology.errorMessage,
      createdByUserId: ontology.createdByUserId,
      createdAt: ontology.createdAt,
      updatedAt: ontology.updatedAt,
    };
  }

  /**
   * Create audit event
   */
  private async createAuditEvent(
    actorUserId: string,
    action: string,
    targetType: string,
    targetId: string,
    meta: Record<string, unknown>,
  ) {
    await this.prisma.auditEvent.create({
      data: {
        actorUserId,
        action,
        targetType,
        targetId,
        meta: meta as any,
      },
    });
  }

  /**
   * Backfill embeddings for an existing ontology.
   */
  async backfillEmbeddings(id: string): Promise<void> {
    const ontology = await this.prisma.ontology.findUnique({ where: { id } });
    if (!ontology) throw new NotFoundException('Ontology not found');
    if (ontology.status !== 'ready') {
      throw new BadRequestException('Ontology must be in ready status');
    }
    await this.neoOntologyService.backfillEmbeddings(id);
    this.logger.log(`Embeddings backfilled for ontology ${id}`);
  }
}
