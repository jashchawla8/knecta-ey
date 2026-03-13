import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import neo4j, { Driver, auth } from 'neo4j-driver';
import * as yaml from 'js-yaml';
import type {
  OSISemanticModel,
  OSIDataset,
  OSIRelationship,
  OSIField,
  OSIDialect,
} from '../semantic-models/agent/osi/types';

/**
 * Result of validating that dataset source tables exist in the target DataConnection.
 */
export interface TableValidationResult {
  /** Table sources (from dataset `source` field) that were found in the target database */
  found: string[];
  /** Table sources referenced in the YAML but not found in the target database */
  missing: string[];
  /** Whether validation was skipped (e.g. driver doesn't support discovery) */
  skipped: boolean;
  /** Error message if validation could not run */
  error?: string;
}

/**
 * Stats returned after reading and translating an external Neo4j graph.
 */
export interface ExternalGraphStats {
  entitiesFound: number;
  datasetsExtracted: number;
  relationshipsFound: number;
  relationshipsTranslated: number;
  skippedEntities: string[];
  skippedRelationships: string[];
  /** Advisory check — do the referenced tables actually exist in the target DB? */
  tableValidation?: TableValidationResult;
}

/**
 * Result of reading and translating an external Neo4j graph.
 */
export interface ExternalGraphResult {
  model: OSISemanticModel;
  stats: ExternalGraphStats;
}

/**
 * Service that connects to an EXTERNAL Neo4j graph (e.g. UDO ontology),
 * reads entities and relationships that have `semantic_yaml` properties,
 * parses / translates them into Knecta's internal OSI format, and returns
 * a ready-to-use OSISemanticModel.
 *
 * This service creates a TEMPORARY Neo4j driver per call — it does NOT
 * use Knecta's internal Neo4j instance.
 */
@Injectable()
export class ExternalOntologyService {
  private readonly logger = new Logger(ExternalOntologyService.name);

  /**
   * Connect to an external Neo4j, read all entities and relationships
   * that carry `semantic_yaml`, translate to Knecta's OSI format.
   */
  async readAndTranslate(
    uri: string,
    username: string,
    password: string,
    database?: string,
  ): Promise<ExternalGraphResult> {
    let driver: Driver | null = null;

    try {
      // ── 1. Connect ────────────────────────────────────────────────
      driver = neo4j.driver(uri, auth.basic(username, password));
      await driver.verifyConnectivity();
      this.logger.log(`Connected to external Neo4j at ${uri}`);

      const session = driver.session({ database: database || 'neo4j' });

      try {
        // ── 2. Read entities with semantic_yaml ─────────────────────
        const entityResult = await session.run(`
          MATCH (n)
          WHERE n.semantic_yaml IS NOT NULL
                AND NOT n:Attribute
                AND trim(n.semantic_yaml) <> ''
          RETURN n.name AS name,
                 n.semantic_yaml AS semanticYaml,
                 labels(n) AS labels
        `);

        this.logger.log(
          `Found ${entityResult.records.length} entities with semantic_yaml`,
        );

        // ── 3. Read relationships with non-empty semantic_yaml ────
        const relResult = await session.run(`
          MATCH (a)-[r]->(b)
          WHERE r.semantic_yaml IS NOT NULL
                AND trim(toString(r.semantic_yaml)) <> ''
          RETURN a.name AS fromEntity,
                 b.name AS toEntity,
                 type(r) AS relType,
                 r.semantic_yaml AS semanticYaml
        `);

        this.logger.log(
          `Found ${relResult.records.length} relationships with semantic_yaml`,
        );

        // ── 4. Parse entity YAMLs → OSIDataset[] ───────────────────
        const datasets: OSIDataset[] = [];
        const skippedEntities: string[] = [];

        for (const record of entityResult.records) {
          const name = record.get('name') as string;
          let yamlStr = record.get('semanticYaml') as string;

          try {
            // Strip surrounding double-quotes if present (some ETL tools
            // store YAML wrapped in quotes as a Neo4j string property)
            yamlStr = this.stripWrappingQuotes(yamlStr);

            const parsed = yaml.load(yamlStr);
            const extracted = this.extractDatasets(parsed, name);

            if (extracted.length === 0) {
              this.logger.warn(
                `Entity "${name}": YAML parsed but no datasets found — skipping`,
              );
              skippedEntities.push(name);
            } else {
              datasets.push(...extracted);
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Unknown error';
            this.logger.warn(
              `Entity "${name}": failed to parse YAML — ${msg}`,
            );
            skippedEntities.push(name);
          }
        }

        // ── 5. Parse relationship YAMLs → OSIRelationship[] ────────
        const relationships: OSIRelationship[] = [];
        const skippedRelationships: string[] = [];

        for (const record of relResult.records) {
          const fromEntity = record.get('fromEntity') as string;
          const toEntity = record.get('toEntity') as string;
          const relType = record.get('relType') as string;
          let yamlStr = record.get('semanticYaml') as string;

          try {
            yamlStr = this.stripWrappingQuotes(yamlStr);
            const parsed = yaml.load(yamlStr);
            const translated = this.translateRelationships(
              parsed,
              fromEntity,
              toEntity,
              relType,
            );
            relationships.push(...translated);
          } catch (err) {
            const relName = `${fromEntity}-[${relType}]->${toEntity}`;
            const msg = err instanceof Error ? err.message : 'Unknown error';
            this.logger.warn(
              `Relationship "${relName}": failed to parse YAML — ${msg}`,
            );
            skippedRelationships.push(relName);
          }
        }

        // ── 6. Completeness check — keep only relationships whose
        //       both sides reference an imported dataset ─────────────
        const datasetNames = new Set(datasets.map((d) => d.name));
        const validRelationships: OSIRelationship[] = [];
        const orphanedRelationships: string[] = [];

        for (const rel of relationships) {
          const fromOk = datasetNames.has(rel.from);
          const toOk = datasetNames.has(rel.to);

          if (fromOk && toOk) {
            validRelationships.push(rel);
          } else {
            const missing: string[] = [];
            if (!fromOk) missing.push(`from="${rel.from}"`);
            if (!toOk) missing.push(`to="${rel.to}"`);
            const tag = `${rel.from}->${rel.to} (${rel.name})`;
            this.logger.warn(
              `Relationship "${tag}": orphaned — ` +
                `${missing.join(' and ')} not in imported datasets`,
            );
            orphanedRelationships.push(tag);
          }
        }

        // ── 7. Assemble final OSISemanticModel ──────────────────────
        const model: OSISemanticModel = {
          semantic_model: [
            {
              name: 'Imported External Ontology',
              datasets,
              relationships: validRelationships,
            },
          ],
        };

        const stats: ExternalGraphStats = {
          entitiesFound: entityResult.records.length,
          datasetsExtracted: datasets.length,
          relationshipsFound: relResult.records.length,
          relationshipsTranslated: validRelationships.length,
          skippedEntities,
          skippedRelationships: [
            ...skippedRelationships,
            ...orphanedRelationships,
          ],
        };

        this.logger.log(
          `Translation complete: ${stats.datasetsExtracted} datasets, ` +
            `${stats.relationshipsTranslated} relationships ` +
            `(skipped ${stats.skippedEntities.length} entities, ` +
            `${skippedRelationships.length} unparseable relationships, ` +
            `${orphanedRelationships.length} orphaned relationships)`,
        );

        return { model, stats };
      } finally {
        await session.close();
      }
    } catch (error) {
      // Re-throw BadRequestExceptions as-is
      if (error instanceof BadRequestException) throw error;

      const msg = error instanceof Error ? error.message : 'Unknown error';
      throw new BadRequestException(
        `Failed to read external Neo4j graph: ${msg}`,
      );
    } finally {
      if (driver) {
        await driver.close();
        this.logger.log('External Neo4j driver closed');
      }
    }
  }

  // ====================================================================
  // Private helpers
  // ====================================================================

  /**
   * Extract OSIDataset[] from a parsed entity YAML.
   *
   * Handles three known formats:
   *
   * Format 1 (full OSI wrapper):
   *   { semantic_model: [{ name: ..., datasets: [...] }] }
   *
   * Format 2 (datasets array without wrapper):
   *   { datasets: [...] }
   *
   * Format 3 (bare dataset object):
   *   { name: ..., source: ..., fields: [...] }
   */
  private extractDatasets(parsed: any, entityName: string): OSIDataset[] {
    if (!parsed || typeof parsed !== 'object') return [];

    // Format 1: full OSI wrapper
    if (parsed.semantic_model && Array.isArray(parsed.semantic_model)) {
      const datasets: OSIDataset[] = [];
      for (const definition of parsed.semantic_model) {
        if (definition.datasets && Array.isArray(definition.datasets)) {
          datasets.push(...definition.datasets);
        }
      }
      if (datasets.length > 0) return datasets;
    }

    // Format 2: datasets array without wrapper
    if (parsed.datasets && Array.isArray(parsed.datasets)) {
      return parsed.datasets;
    }

    // Format 3: bare dataset object (standard OSI)
    if (parsed.name && (parsed.fields || parsed.source)) {
      return [parsed as OSIDataset];
    }

    // Format 4: tables-based YAML with dimensions/facts/time_dimensions
    // (e.g. UDO external ontology)
    //   { name, tables: [{ name, base_table, dimensions, facts, time_dimensions }] }
    if (parsed.name && parsed.tables && Array.isArray(parsed.tables)) {
      return parsed.tables.map((table: any) =>
        this.translateTableToDataset(table, parsed.name),
      );
    }

    this.logger.warn(
      `Entity "${entityName}": unrecognized YAML structure — ` +
        `keys: [${Object.keys(parsed).join(', ')}]`,
    );
    return [];
  }

  /**
   * Translate external relationship YAML into Knecta's OSIRelationship[].
   *
   * External format (on relationship edges):
   * ```yaml
   * name: FACILITY_to_EQUIPMENT
   * relationships:
   *   - name: facility_to_equipment
   *     left_entity: FACILITY
   *     right_entity: EQUIPMENT
   *     join_conditions:
   *       - left_column: FACILITY_CODE
   *         right_column: FACILITY_CODE
   *         operator: "="
   * ```
   *
   * Knecta format (OSIRelationship):
   *   { name, from, to, from_columns, to_columns }
   */
  private translateRelationships(
    parsed: any,
    fromEntity: string,
    toEntity: string,
    relType: string,
  ): OSIRelationship[] {
    if (!parsed || typeof parsed !== 'object') {
      return [this.fallbackRelationship(fromEntity, toEntity, relType)];
    }

    // Locate the `relationships` array — it may live at the top level
    // (old format) or nested inside a `semantic_model` wrapper (new format).
    let rels: any[] | undefined = parsed.relationships;

    if (!Array.isArray(rels) && parsed.semantic_model && Array.isArray(parsed.semantic_model)) {
      for (const definition of parsed.semantic_model) {
        if (Array.isArray(definition.relationships) && definition.relationships.length > 0) {
          rels = definition.relationships;
          break;
        }
      }
    }

    if (Array.isArray(rels) && rels.length > 0) {
      return rels.map((rel: any) => {
        // New OSI format: from_columns / to_columns directly on the
        // relationship object.
        let fromColumns: string[] = [];
        let toColumns: string[] = [];

        if (Array.isArray(rel.from_columns) && rel.from_columns.length > 0) {
          fromColumns = rel.from_columns;
          toColumns = rel.to_columns || [];
        } else {
          // Old format: join_conditions with left_column / right_column
          const joinConditions = rel.join_conditions || [];
          fromColumns = joinConditions
            .map((jc: any) => jc.left_column)
            .filter(Boolean);
          toColumns = joinConditions
            .map((jc: any) => jc.right_column)
            .filter(Boolean);
        }

        return {
          name: rel.name || `${fromEntity}_to_${toEntity}`,
          from: rel.from || rel.left_entity || fromEntity,
          to: rel.to || rel.right_entity || toEntity,
          from_columns: fromColumns,
          to_columns: toColumns,
        } as OSIRelationship;
      });
    }

    // Fallback: relationship YAML exists but has no `relationships` array
    return [this.fallbackRelationship(fromEntity, toEntity, relType, parsed.name)];
  }

  /**
   * Strip surrounding double-quotes from a YAML string.
   * Some ETL tools store YAML values wrapped in quotes as Neo4j string
   * properties, which prevents `js-yaml` from parsing them as objects.
   */
  private stripWrappingQuotes(yamlStr: string): string {
    if (
      yamlStr.length >= 2 &&
      yamlStr.startsWith('"') &&
      yamlStr.endsWith('"')
    ) {
      return yamlStr.slice(1, -1);
    }
    return yamlStr;
  }

  /**
   * Translate a tables-based entry (Format 4) into an OSIDataset.
   *
   * External format:
   * ```yaml
   * name: EC_EQUIPMENT_STATUS
   * base_table:
   *   database: TRUSTED_DB
   *   schema: PRODUCTION_VOLUME
   *   table: EC_EQUIPMENT_STATUS
   * dimensions:
   *   - name: Equipment Code
   *     expr: OBJECT_ID
   *     data_type: TEXT
   *     is_primary_key: true
   * facts:
   *   - name: Planned Downtime Hours
   *     expr: PLANNED_INT_DT_HRS
   *     data_type: NUMBER
   * time_dimensions:
   *   - name: PROD DATE
   *     expr: PROD_DATE
   *     data_type: DATE
   * ```
   */
  private translateTableToDataset(
    table: any,
    entityName: string,
  ): OSIDataset {
    const bt = table.base_table || {};
    const source = [bt.database, bt.schema, bt.table]
      .filter(Boolean)
      .join('.');

    // Collect primary key columns
    const primaryKey: string[] = [];

    // Translate dimensions, facts, time_dimensions → OSIField[]
    const fields: OSIField[] = [];

    for (const dim of table.dimensions || []) {
      fields.push(this.translateFieldEntry(dim, false));
      if (dim.is_primary_key) primaryKey.push(dim.expr);
    }

    for (const fact of table.facts || []) {
      fields.push(this.translateFieldEntry(fact, false));
      if (fact.is_primary_key) primaryKey.push(fact.expr);
    }

    for (const td of table.time_dimensions || []) {
      fields.push(this.translateFieldEntry(td, true));
      if (td.is_primary_key) primaryKey.push(td.expr);
    }

    // Translate unique_keys
    const uniqueKeys: string[][] = (table.unique_keys || []).map(
      (uk: any) => uk.columns || [],
    );

    const dataset: OSIDataset = {
      name: table.name || entityName,
      source: source || table.name || entityName,
      description: table.description,
      fields,
      ...(primaryKey.length > 0 ? { primary_key: primaryKey } : {}),
      ...(uniqueKeys.length > 0 ? { unique_keys: uniqueKeys } : {}),
    };

    return dataset;
  }

  /**
   * Translate a single dimension/fact/time_dimension entry into an OSIField.
   */
  private translateFieldEntry(entry: any, isTime: boolean): OSIField {
    const field: OSIField = {
      name: entry.expr || entry.name, // Use the SQL expression as field name
      label: entry.name,
      description: entry.description,
      expression: {
        dialects: [
          {
            dialect: 'ANSI_SQL' as OSIDialect,
            expression: entry.expr || entry.name,
          },
        ],
      },
    };

    if (isTime) {
      field.dimension = { is_time: true };
    }

    return field;
  }

  /**
   * Create a basic OSIRelationship when the YAML doesn't contain join details.
   */
  private fallbackRelationship(
    fromEntity: string,
    toEntity: string,
    relType: string,
    name?: string,
  ): OSIRelationship {
    return {
      name: name || `${fromEntity}_to_${toEntity}`,
      from: fromEntity,
      to: toEntity,
      from_columns: [],
      to_columns: [],
    };
  }
}
