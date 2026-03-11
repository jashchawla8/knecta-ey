import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import neo4j, { Driver, auth } from 'neo4j-driver';
import * as yaml from 'js-yaml';
import type {
  OSISemanticModel,
  OSIDataset,
  OSIRelationship,
} from '../semantic-models/agent/osi/types';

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
          WHERE n.semantic_yaml IS NOT NULL AND NOT n:Attribute
          RETURN n.name AS name,
                 n.semantic_yaml AS semanticYaml,
                 labels(n) AS labels
        `);

        this.logger.log(
          `Found ${entityResult.records.length} entities with semantic_yaml`,
        );

        // ── 3. Read relationships with semantic_yaml ────────────────
        const relResult = await session.run(`
          MATCH (a)-[r]->(b)
          WHERE r.semantic_yaml IS NOT NULL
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
          const yamlStr = record.get('semanticYaml') as string;

          try {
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
          const yamlStr = record.get('semanticYaml') as string;

          try {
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

        // ── 6. Assemble final OSISemanticModel ──────────────────────
        const model: OSISemanticModel = {
          semantic_model: [
            {
              name: 'Imported External Ontology',
              datasets,
              relationships,
            },
          ],
        };

        const stats: ExternalGraphStats = {
          entitiesFound: entityResult.records.length,
          datasetsExtracted: datasets.length,
          relationshipsFound: relResult.records.length,
          relationshipsTranslated: relationships.length,
          skippedEntities,
          skippedRelationships,
        };

        this.logger.log(
          `Translation complete: ${stats.datasetsExtracted} datasets, ` +
            `${stats.relationshipsTranslated} relationships ` +
            `(skipped ${stats.skippedEntities.length} entities, ` +
            `${stats.skippedRelationships.length} relationships)`,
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

    // Format 3: bare dataset object
    if (parsed.name && (parsed.fields || parsed.source)) {
      return [parsed as OSIDataset];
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

    const rels = parsed.relationships;

    if (Array.isArray(rels) && rels.length > 0) {
      return rels.map((rel: any) => {
        const joinConditions = rel.join_conditions || [];

        const fromColumns = joinConditions
          .map((jc: any) => jc.left_column)
          .filter(Boolean);

        const toColumns = joinConditions
          .map((jc: any) => jc.right_column)
          .filter(Boolean);

        return {
          name: rel.name || `${fromEntity}_to_${toEntity}`,
          from: rel.left_entity || fromEntity,
          to: rel.right_entity || toEntity,
          from_columns: fromColumns,
          to_columns: toColumns,
        } as OSIRelationship;
      });
    }

    // Fallback: relationship YAML exists but has no `relationships` array
    return [this.fallbackRelationship(fromEntity, toEntity, relType, parsed.name)];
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
