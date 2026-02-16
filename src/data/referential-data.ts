import fs from 'fs';
import path from 'path';
import { config } from '../config/config';
import { logger } from '../config/logger';
import { ReferentialDataSet, ReferentialField } from './types';

/**
 * Manages immutable referential data sets loaded from JSON files on disk.
 * Data is cached in memory and returned as frozen (immutable) copies.
 */
export class ReferentialDataStore {
  private dataSets: Map<string, Readonly<ReferentialDataSet>> = new Map();
  private loaded = false;

  /**
   * Load all referential data sets from the referential data directory.
   * Each .json file in the directory is treated as a separate data set.
   */
  async loadAll(): Promise<void> {
    const dirPath = config.paths.referentialData;

    try {
      if (!fs.existsSync(dirPath)) {
        logger.warn(`Referential data directory does not exist: ${dirPath}`);
        fs.mkdirSync(dirPath, { recursive: true });
        logger.info(`Created referential data directory: ${dirPath}`);
        this.loaded = true;
        return;
      }

      const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.json'));

      if (files.length === 0) {
        logger.warn(`No referential data files found in: ${dirPath}`);
        this.loaded = true;
        return;
      }

      for (const file of files) {
        const filePath = path.join(dirPath, file);
        try {
          await this.loadFromFile(filePath);
        } catch (err) {
          logger.error(`Failed to load referential data file: ${file}`, { error: err });
        }
      }

      this.loaded = true;
      logger.info(`Loaded ${this.dataSets.size} referential data set(s)`, {
        ids: Array.from(this.dataSets.keys()),
      });
    } catch (err) {
      logger.error('Failed to load referential data sets', { error: err });
      throw new Error(`Failed to load referential data: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Load a specific data set by its ID. Looks for a file named <id>.json
   * in the referential data directory.
   */
  async loadDataSet(id: string): Promise<ReferentialDataSet> {
    const filePath = path.join(config.paths.referentialData, `${id}.json`);

    if (!fs.existsSync(filePath)) {
      throw new Error(`Referential data set not found: ${id} (looked in ${filePath})`);
    }

    return this.loadFromFile(filePath);
  }

  /**
   * Get a previously loaded data set by ID.
   * Returns a frozen (immutable) copy.
   */
  getDataSet(id: string): Readonly<ReferentialDataSet> | undefined {
    const dataSet = this.dataSets.get(id);
    if (!dataSet) {
      logger.warn(`Referential data set not found in cache: ${id}`);
      return undefined;
    }
    return dataSet;
  }

  /**
   * Get all loaded data sets as an array of frozen copies.
   */
  getAllDataSets(): Readonly<ReferentialDataSet>[] {
    return Array.from(this.dataSets.values());
  }

  /**
   * Get all unique categories across loaded data sets.
   */
  getCategories(): string[] {
    const categories = new Set<string>();
    for (const ds of this.dataSets.values()) {
      categories.add(ds.category);
    }
    return Array.from(categories).sort();
  }

  /**
   * Get all data sets belonging to a specific category.
   */
  getByCategory(category: string): Readonly<ReferentialDataSet>[] {
    const results: Readonly<ReferentialDataSet>[] = [];
    for (const ds of this.dataSets.values()) {
      if (ds.category === category) {
        results.push(ds);
      }
    }
    return results;
  }

  /**
   * Look up a specific record within a data set by matching a field to a value.
   * Returns the first matching record or undefined.
   */
  lookup(dataSetId: string, field: string, value: string): Record<string, unknown> | undefined {
    const dataSet = this.dataSets.get(dataSetId);
    if (!dataSet) {
      logger.warn(`Lookup failed: data set not found: ${dataSetId}`);
      return undefined;
    }

    const fieldDef = dataSet.fields.find((f) => f.name === field);
    if (!fieldDef) {
      logger.warn(`Lookup failed: field "${field}" not found in data set "${dataSetId}"`);
      return undefined;
    }

    const record = dataSet.records.find((r) => String(r[field]) === value);
    if (!record) {
      return undefined;
    }

    return Object.freeze({ ...record });
  }

  /**
   * Get all unique values for a specific field within a data set.
   */
  getFieldValues(dataSetId: string, field: string): unknown[] {
    const dataSet = this.dataSets.get(dataSetId);
    if (!dataSet) {
      logger.warn(`getFieldValues failed: data set not found: ${dataSetId}`);
      return [];
    }

    const fieldDef = dataSet.fields.find((f) => f.name === field);
    if (!fieldDef) {
      logger.warn(`getFieldValues failed: field "${field}" not found in data set "${dataSetId}"`);
      return [];
    }

    const values = new Set<unknown>();
    for (const record of dataSet.records) {
      if (record[field] !== undefined && record[field] !== null) {
        values.add(record[field]);
      }
    }

    return Array.from(values);
  }

  /**
   * Export a data set as a JSON string suitable for writing to disk.
   */
  exportDataSet(id: string): string {
    const dataSet = this.dataSets.get(id);
    if (!dataSet) {
      throw new Error(`Cannot export: data set not found: ${id}`);
    }
    return JSON.stringify(dataSet, null, 2);
  }

  /**
   * Check whether data has been loaded.
   */
  isLoaded(): boolean {
    return this.loaded;
  }

  // ── Private helpers ────────────────────────────────────────────────

  /**
   * Load and validate a single referential data file, freeze it, and add
   * it to the in-memory cache.
   */
  private async loadFromFile(filePath: string): Promise<ReferentialDataSet> {
    const raw = fs.readFileSync(filePath, 'utf-8');
    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(`Invalid JSON in referential data file: ${filePath}`);
    }

    const dataSet = parsed as ReferentialDataSet;
    this.validateDataSet(dataSet, filePath);

    const frozen = this.deepFreeze(dataSet);
    this.dataSets.set(frozen.id, frozen);

    logger.info(`Loaded referential data set: ${frozen.id} (${frozen.name})`, {
      category: frozen.category,
      records: frozen.records.length,
      fields: frozen.fields.length,
    });

    return frozen;
  }

  /**
   * Validate the structure and integrity of a referential data set.
   */
  private validateDataSet(dataSet: ReferentialDataSet, source: string): void {
    const errors: string[] = [];

    if (!dataSet.id || typeof dataSet.id !== 'string') {
      errors.push('Missing or invalid "id" field');
    }
    if (!dataSet.name || typeof dataSet.name !== 'string') {
      errors.push('Missing or invalid "name" field');
    }
    if (!dataSet.description || typeof dataSet.description !== 'string') {
      errors.push('Missing or invalid "description" field');
    }
    if (!dataSet.category || typeof dataSet.category !== 'string') {
      errors.push('Missing or invalid "category" field');
    }
    if (!Array.isArray(dataSet.fields) || dataSet.fields.length === 0) {
      errors.push('Missing or empty "fields" array');
    }
    if (!Array.isArray(dataSet.records)) {
      errors.push('Missing "records" array');
    }
    if (!dataSet.lastUpdated || typeof dataSet.lastUpdated !== 'string') {
      errors.push('Missing or invalid "lastUpdated" field');
    }

    // Validate each field definition
    if (Array.isArray(dataSet.fields)) {
      const validTypes: ReferentialField['type'][] = ['string', 'number', 'boolean', 'date', 'enum'];
      for (let i = 0; i < dataSet.fields.length; i++) {
        const field = dataSet.fields[i];
        if (!field.name || typeof field.name !== 'string') {
          errors.push(`Field at index ${i}: missing or invalid "name"`);
        }
        if (!validTypes.includes(field.type)) {
          errors.push(`Field "${field.name}": invalid type "${field.type}"`);
        }
        if (!field.description || typeof field.description !== 'string') {
          errors.push(`Field "${field.name}": missing or invalid "description"`);
        }
        if (field.type === 'enum' && (!Array.isArray(field.enumValues) || field.enumValues.length === 0)) {
          errors.push(`Field "${field.name}": enum type requires non-empty "enumValues"`);
        }
      }
    }

    // Validate records contain the declared field names
    if (Array.isArray(dataSet.fields) && Array.isArray(dataSet.records)) {
      const fieldNames = dataSet.fields.map((f) => f.name);
      for (let i = 0; i < dataSet.records.length; i++) {
        const record = dataSet.records[i];
        for (const fieldName of fieldNames) {
          if (!(fieldName in record)) {
            errors.push(`Record at index ${i}: missing field "${fieldName}"`);
          }
        }
      }
    }

    if (errors.length > 0) {
      const msg = `Validation failed for ${source}:\n  - ${errors.join('\n  - ')}`;
      logger.error(msg);
      throw new Error(msg);
    }
  }

  /**
   * Deep-freeze an object and all nested objects/arrays so the data
   * cannot be mutated after loading.
   */
  private deepFreeze<T>(obj: T): Readonly<T> {
    if (obj === null || obj === undefined || typeof obj !== 'object') {
      return obj;
    }

    Object.freeze(obj);

    const propNames = Object.getOwnPropertyNames(obj);
    for (const name of propNames) {
      const value = (obj as Record<string, unknown>)[name];
      if (value !== null && value !== undefined && typeof value === 'object' && !Object.isFrozen(value)) {
        this.deepFreeze(value);
      }
    }

    return obj as Readonly<T>;
  }
}

/** Singleton instance of the referential data store. */
export const referentialStore = new ReferentialDataStore();
