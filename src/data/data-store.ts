import fs from 'fs';
import path from 'path';
import { config } from '../config/config';
import { logger } from '../config/logger';
import { TestScenario, DryRunResult } from '../agent/types';

/**
 * Filter options for listing scenarios
 */
export interface ScenarioFilter {
  status?: TestScenario['status'];
  workflowName?: string;
  searchTerm?: string;
}

/**
 * Filter options for listing results
 */
export interface ResultFilter {
  status?: DryRunResult['overallStatus'];
  fromDate?: string;
  toDate?: string;
}

/**
 * DataStore - File-based persistence layer for scenarios and results
 * 
 * Stores data as JSON files in the configured paths:
 * - Scenarios: data/scenarios/{scenarioId}.json
 * - Results: data/results/{scenarioId}_{timestamp}.json
 */
class DataStore {
  private scenariosPath: string;
  private resultsPath: string;

  constructor() {
    this.scenariosPath = config.paths.scenarios;
    this.resultsPath = config.paths.results;
    this.ensureDirectories();
  }

  /**
   * Ensure required directories exist
   */
  private ensureDirectories(): void {
    const dirs = [this.scenariosPath, this.resultsPath];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        logger.info(`Created directory: ${dir}`);
      }
    }
  }

  // ========== Scenario Operations ==========

  /**
   * Save a scenario to disk
   * @param scenario - The scenario to save
   */
  async saveScenario(scenario: TestScenario): Promise<void> {
    const filePath = path.join(this.scenariosPath, `${scenario.id}.json`);
    scenario.updatedAt = new Date().toISOString();
    
    try {
      await fs.promises.writeFile(
        filePath,
        JSON.stringify(scenario, null, 2),
        'utf-8'
      );
      logger.info(`Saved scenario: ${scenario.id}`, { filePath });
    } catch (error) {
      logger.error(`Failed to save scenario: ${scenario.id}`, { error });
      throw new Error(`Failed to save scenario: ${(error as Error).message}`);
    }
  }

  /**
   * Load a scenario by ID
   * @param id - The scenario ID
   * @returns The loaded scenario or null if not found
   */
  async loadScenario(id: string): Promise<TestScenario | null> {
    const filePath = path.join(this.scenariosPath, `${id}.json`);
    
    try {
      if (!fs.existsSync(filePath)) {
        logger.warn(`Scenario not found: ${id}`);
        return null;
      }

      const content = await fs.promises.readFile(filePath, 'utf-8');
      const scenario = JSON.parse(content) as TestScenario;
      logger.debug(`Loaded scenario: ${id}`);
      return scenario;
    } catch (error) {
      logger.error(`Failed to load scenario: ${id}`, { error });
      throw new Error(`Failed to load scenario: ${(error as Error).message}`);
    }
  }

  /**
   * List all scenarios with optional filtering
   * @param filter - Optional filter criteria
   * @returns Array of matching scenarios
   */
  async listScenarios(filter?: ScenarioFilter): Promise<TestScenario[]> {
    try {
      const files = await fs.promises.readdir(this.scenariosPath);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));

      const scenarios: TestScenario[] = [];
      for (const file of jsonFiles) {
        const filePath = path.join(this.scenariosPath, file);
        const content = await fs.promises.readFile(filePath, 'utf-8');
        const scenario = JSON.parse(content) as TestScenario;
        
        // Apply filters
        if (filter) {
          if (filter.status && scenario.status !== filter.status) continue;
          if (filter.workflowName && scenario.workflowName !== filter.workflowName) continue;
          if (filter.searchTerm) {
            const searchLower = filter.searchTerm.toLowerCase();
            const matchesTitle = scenario.title.toLowerCase().includes(searchLower);
            const matchesDesc = scenario.description.toLowerCase().includes(searchLower);
            if (!matchesTitle && !matchesDesc) continue;
          }
        }
        
        scenarios.push(scenario);
      }

      // Sort by updatedAt descending (most recent first)
      scenarios.sort((a, b) => 
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

      logger.info(`Listed ${scenarios.length} scenarios`, { filter });
      return scenarios;
    } catch (error) {
      logger.error('Failed to list scenarios', { error });
      throw new Error(`Failed to list scenarios: ${(error as Error).message}`);
    }
  }

  /**
   * Delete a scenario by ID
   * @param id - The scenario ID to delete
   * @returns true if deleted, false if not found
   */
  async deleteScenario(id: string): Promise<boolean> {
    const filePath = path.join(this.scenariosPath, `${id}.json`);
    
    try {
      if (!fs.existsSync(filePath)) {
        logger.warn(`Scenario not found for deletion: ${id}`);
        return false;
      }

      await fs.promises.unlink(filePath);
      logger.info(`Deleted scenario: ${id}`);
      return true;
    } catch (error) {
      logger.error(`Failed to delete scenario: ${id}`, { error });
      throw new Error(`Failed to delete scenario: ${(error as Error).message}`);
    }
  }

  /**
   * Update scenario status
   * @param id - The scenario ID
   * @param status - The new status
   */
  async updateScenarioStatus(
    id: string,
    status: TestScenario['status']
  ): Promise<void> {
    const scenario = await this.loadScenario(id);
    if (!scenario) {
      throw new Error(`Scenario not found: ${id}`);
    }
    scenario.status = status;
    await this.saveScenario(scenario);
  }

  // ========== Result Operations ==========

  /**
   * Save a dry-run result to disk
   * @param result - The result to save
   */
  async saveResult(result: DryRunResult): Promise<string> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `${result.scenarioId}_${timestamp}.json`;
    const filePath = path.join(this.resultsPath, fileName);
    
    try {
      await fs.promises.writeFile(
        filePath,
        JSON.stringify(result, null, 2),
        'utf-8'
      );
      logger.info(`Saved result: ${fileName}`, { 
        scenarioId: result.scenarioId,
        status: result.overallStatus
      });
      return fileName;
    } catch (error) {
      logger.error(`Failed to save result for scenario: ${result.scenarioId}`, { error });
      throw new Error(`Failed to save result: ${(error as Error).message}`);
    }
  }

  /**
   * Load a specific result by filename
   * @param fileName - The result filename
   * @returns The loaded result or null if not found
   */
  async loadResult(fileName: string): Promise<DryRunResult | null> {
    const filePath = path.join(this.resultsPath, fileName);
    
    try {
      if (!fs.existsSync(filePath)) {
        logger.warn(`Result not found: ${fileName}`);
        return null;
      }

      const content = await fs.promises.readFile(filePath, 'utf-8');
      const result = JSON.parse(content) as DryRunResult;
      return result;
    } catch (error) {
      logger.error(`Failed to load result: ${fileName}`, { error });
      throw new Error(`Failed to load result: ${(error as Error).message}`);
    }
  }

  /**
   * Get all results for a specific scenario
   * @param scenarioId - The scenario ID
   * @returns Array of results sorted by completion time (most recent first)
   */
  async loadResults(scenarioId: string): Promise<DryRunResult[]> {
    try {
      const files = await fs.promises.readdir(this.resultsPath);
      const matchingFiles = files.filter(
        (f) => f.startsWith(`${scenarioId}_`) && f.endsWith('.json')
      );

      const results: DryRunResult[] = [];
      for (const file of matchingFiles) {
        const result = await this.loadResult(file);
        if (result) {
          results.push(result);
        }
      }

      // Sort by completedAt descending
      results.sort((a, b) => 
        new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );

      logger.info(`Loaded ${results.length} results for scenario: ${scenarioId}`);
      return results;
    } catch (error) {
      logger.error(`Failed to load results for scenario: ${scenarioId}`, { error });
      throw new Error(`Failed to load results: ${(error as Error).message}`);
    }
  }

  /**
   * List all results with optional filtering
   * @param filter - Optional filter criteria
   * @returns Array of matching results
   */
  async listAllResults(filter?: ResultFilter): Promise<DryRunResult[]> {
    try {
      const files = await fs.promises.readdir(this.resultsPath);
      const jsonFiles = files.filter((f) => f.endsWith('.json'));

      const results: DryRunResult[] = [];
      for (const file of jsonFiles) {
        const result = await this.loadResult(file);
        if (!result) continue;

        // Apply filters
        if (filter) {
          if (filter.status && result.overallStatus !== filter.status) continue;
          if (filter.fromDate && result.completedAt < filter.fromDate) continue;
          if (filter.toDate && result.completedAt > filter.toDate) continue;
        }

        results.push(result);
      }

      // Sort by completedAt descending
      results.sort((a, b) => 
        new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );

      logger.info(`Listed ${results.length} results`, { filter });
      return results;
    } catch (error) {
      logger.error('Failed to list all results', { error });
      throw new Error(`Failed to list results: ${(error as Error).message}`);
    }
  }

  /**
   * Get the latest result for a scenario
   * @param scenarioId - The scenario ID
   * @returns The most recent result or null if none exist
   */
  async getLatestResult(scenarioId: string): Promise<DryRunResult | null> {
    const results = await this.loadResults(scenarioId);
    return results.length > 0 ? results[0] : null;
  }

  /**
   * Delete a result file
   * @param fileName - The result filename to delete
   * @returns true if deleted, false if not found
   */
  async deleteResult(fileName: string): Promise<boolean> {
    const filePath = path.join(this.resultsPath, fileName);
    
    try {
      if (!fs.existsSync(filePath)) {
        return false;
      }

      await fs.promises.unlink(filePath);
      logger.info(`Deleted result: ${fileName}`);
      return true;
    } catch (error) {
      logger.error(`Failed to delete result: ${fileName}`, { error });
      throw new Error(`Failed to delete result: ${(error as Error).message}`);
    }
  }

  /**
   * Clean up old results beyond retention limit
   * @param scenarioId - The scenario ID
   * @param keepCount - Number of most recent results to keep (default 10)
   */
  async cleanupOldResults(scenarioId: string, keepCount: number = 10): Promise<number> {
    const results = await this.loadResults(scenarioId);
    
    if (results.length <= keepCount) {
      return 0;
    }

    const toDelete = results.slice(keepCount);
    let deletedCount = 0;

    for (const result of toDelete) {
      const timestamp = result.completedAt.replace(/[:.]/g, '-');
      const fileName = `${result.scenarioId}_${timestamp}.json`;
      const deleted = await this.deleteResult(fileName);
      if (deleted) deletedCount++;
    }

    logger.info(`Cleaned up ${deletedCount} old results for scenario: ${scenarioId}`);
    return deletedCount;
  }
}

// Singleton instance
export const dataStore = new DataStore();
export default dataStore;
