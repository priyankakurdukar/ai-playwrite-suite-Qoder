import { logger } from '../config/logger';
import { config } from '../config/config';
import { featureGenerator } from './feature-generator';
import { stepGenerator } from './step-generator';
import { dataStore } from '../data/data-store';
import { DryRunResult, StageResult, StepResult, RunSummary } from '../agent/types';
import path from 'path';
import fs from 'fs';
import { spawn } from 'child_process';

/**
 * Cucumber test execution result
 */
export interface CucumberResult {
  success: boolean;
  passed: number;
  failed: number;
  skipped: number;
  duration: number;
  output: string;
  jsonReport?: any;
}

/**
 * CucumberRunner - Executes Cucumber tests with Playwright integration
 * 
 * Coordinates feature file generation, step definition generation,
 * and test execution using the Cucumber CLI.
 */
export class CucumberRunner {
  private featuresDir: string;
  private stepsDir: string;
  private reportsDir: string;

  constructor() {
    this.featuresDir = path.join(config.paths.generatedTests, 'features');
    this.stepsDir = path.join(config.paths.generatedTests, 'step-definitions');
    this.reportsDir = path.join(config.paths.results, 'cucumber-reports');
    this.ensureDirectories();
  }

  private ensureDirectories(): void {
    const dirs = [this.featuresDir, this.stepsDir, this.reportsDir];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  /**
   * Generate all Cucumber files for a scenario
   * @param scenarioId - The scenario ID
   * @returns Paths to generated files
   */
  async generateFiles(scenarioId: string): Promise<{
    featurePath: string;
    stepsPath: string;
  }> {
    const scenario = await dataStore.loadScenario(scenarioId);
    if (!scenario) {
      throw new Error(`Scenario not found: ${scenarioId}`);
    }

    logger.info(`Generating Cucumber files for scenario: ${scenarioId}`);

    // Generate feature file
    const featurePath = await featureGenerator.saveFeatureFile(scenario);

    // Generate step definitions
    const stepsPath = await stepGenerator.saveStepDefinitions(scenario);

    // Ensure common steps exist
    await stepGenerator.saveCommonSteps();

    logger.info('Cucumber files generated successfully', {
      featurePath,
      stepsPath,
    });

    return { featurePath, stepsPath };
  }

  /**
   * Run Cucumber tests for a scenario
   * @param scenarioId - The scenario ID
   * @returns The test execution result
   */
  async runScenario(scenarioId: string): Promise<CucumberResult> {
    // Ensure files are generated
    const { featurePath } = await this.generateFiles(scenarioId);

    return this.runFeature(featurePath);
  }

  /**
   * Run a specific feature file
   * @param featurePath - Path to the .feature file
   * @returns The test execution result
   */
  async runFeature(featurePath: string): Promise<CucumberResult> {
    logger.info(`Running Cucumber feature: ${featurePath}`);

    const startTime = Date.now();
    const jsonReportPath = path.join(
      this.reportsDir,
      `report_${Date.now()}.json`
    );

    return new Promise((resolve) => {
      const args = [
        featurePath,
        '--require-module', 'ts-node/register',
        '--require', `${this.stepsDir}/**/*.ts`,
        '--format', `json:${jsonReportPath}`,
        '--format', 'progress',
      ];

      const cucumberProcess = spawn('npx', ['cucumber-js', ...args], {
        cwd: process.cwd(),
        shell: true,
        env: { ...process.env, TS_NODE_PROJECT: 'tsconfig.json' },
      });

      let output = '';

      cucumberProcess.stdout.on('data', (data) => {
        output += data.toString();
        logger.debug(`Cucumber: ${data.toString()}`);
      });

      cucumberProcess.stderr.on('data', (data) => {
        output += data.toString();
        logger.warn(`Cucumber error: ${data.toString()}`);
      });

      cucumberProcess.on('close', (code) => {
        const duration = Date.now() - startTime;
        const success = code === 0;

        let jsonReport: any = null;
        let passed = 0;
        let failed = 0;
        let skipped = 0;

        // Parse JSON report if exists
        if (fs.existsSync(jsonReportPath)) {
          try {
            const reportContent = fs.readFileSync(jsonReportPath, 'utf-8');
            jsonReport = JSON.parse(reportContent);
            
            // Count results from JSON report
            for (const feature of jsonReport) {
              for (const element of feature.elements || []) {
                const stepStatuses = (element.steps || []).map(
                  (s: any) => s.result?.status
                );
                
                if (stepStatuses.every((s: string) => s === 'passed')) {
                  passed++;
                } else if (stepStatuses.some((s: string) => s === 'failed')) {
                  failed++;
                } else {
                  skipped++;
                }
              }
            }
          } catch (error) {
            logger.warn('Failed to parse Cucumber JSON report', { error });
          }
        }

        logger.info(`Cucumber execution completed`, {
          success,
          duration,
          passed,
          failed,
          skipped,
        });

        resolve({
          success,
          passed,
          failed,
          skipped,
          duration,
          output,
          jsonReport,
        });
      });
    });
  }

  /**
   * Run all feature files in the features directory
   * @returns Aggregated test results
   */
  async runAll(): Promise<CucumberResult> {
    logger.info('Running all Cucumber features');

    const featureFiles = fs.readdirSync(this.featuresDir)
      .filter((f) => f.endsWith('.feature'));

    if (featureFiles.length === 0) {
      logger.warn('No feature files found');
      return {
        success: true,
        passed: 0,
        failed: 0,
        skipped: 0,
        duration: 0,
        output: 'No feature files to run',
      };
    }

    return this.runFeature(this.featuresDir);
  }

  /**
   * Convert Cucumber result to DryRunResult format
   * @param cucumberResult - The Cucumber execution result
   * @param scenarioId - The scenario ID
   * @returns A DryRunResult compatible with the rest of the system
   */
  async convertToDryRunResult(
    cucumberResult: CucumberResult,
    scenarioId: string
  ): Promise<DryRunResult> {
    const scenario = await dataStore.loadScenario(scenarioId);
    const title = scenario?.title || scenarioId;

    const stageResults: StageResult[] = [];
    
    if (cucumberResult.jsonReport) {
      // Parse stages from JSON report
      for (const feature of cucumberResult.jsonReport) {
        for (const element of feature.elements || []) {
          const stepResults: StepResult[] = [];
          let stageDuration = 0;

          for (let i = 0; i < (element.steps || []).length; i++) {
            const step = element.steps[i];
            const stepDuration = step.result?.duration
              ? Math.round(step.result.duration / 1000000) // nanoseconds to ms
              : 0;
            stageDuration += stepDuration;

            stepResults.push({
              stepOrder: i + 1,
              action: step.keyword?.trim() || 'unknown',
              expectedResult: step.name || '',
              actualResult: step.result?.status || 'unknown',
              status: this.mapCucumberStatus(step.result?.status),
              error: step.result?.error_message,
              duration: stepDuration,
            });
          }

          stageResults.push({
            stageName: element.name || 'Unnamed Scenario',
            status: this.getStageStatus(stepResults),
            stepResults,
            duration: stageDuration,
            screenshots: [],
          });
        }
      }
    }

    const overallStatus: DryRunResult['overallStatus'] = cucumberResult.success
      ? 'pass'
      : cucumberResult.failed > 0
      ? 'fail'
      : 'partial';

    const summary: RunSummary = {
      totalStages: stageResults.length,
      passedStages: stageResults.filter((s) => s.status === 'pass').length,
      failedStages: stageResults.filter((s) => s.status === 'fail').length,
      totalSteps: cucumberResult.passed + cucumberResult.failed + cucumberResult.skipped,
      passedSteps: cucumberResult.passed,
      failedSteps: cucumberResult.failed,
      duration: cucumberResult.duration,
      dataUsed: {},
    };

    return {
      scenarioId,
      scenarioTitle: title,
      startedAt: new Date(Date.now() - cucumberResult.duration).toISOString(),
      completedAt: new Date().toISOString(),
      overallStatus,
      stageResults,
      summary,
    };
  }

  /**
   * Map Cucumber status to our status format
   */
  private mapCucumberStatus(status?: string): StepResult['status'] {
    switch (status) {
      case 'passed':
        return 'pass';
      case 'failed':
        return 'fail';
      case 'skipped':
      case 'pending':
      case 'undefined':
      default:
        return 'warning';
    }
  }

  /**
   * Determine stage status from step results
   */
  private getStageStatus(stepResults: StepResult[]): StageResult['status'] {
    if (stepResults.some((s) => s.status === 'fail')) {
      return 'fail';
    }
    if (stepResults.every((s) => s.status === 'pass')) {
      return 'pass';
    }
    return 'skipped';
  }

  /**
   * Generate Cucumber configuration file
   */
  async generateConfig(): Promise<string> {
    const configContent = `
module.exports = {
  default: {
    requireModule: ['ts-node/register'],
    require: ['${this.stepsDir}/**/*.ts'],
    paths: ['${this.featuresDir}/**/*.feature'],
    format: [
      'progress',
      ['json', '${this.reportsDir}/cucumber-report.json'],
      ['html', '${this.reportsDir}/cucumber-report.html'],
    ],
    formatOptions: {
      snippetInterface: 'async-await',
    },
    publishQuiet: true,
  },
};
`.trim();

    const configPath = path.join(process.cwd(), 'cucumber.js');
    await fs.promises.writeFile(configPath, configContent, 'utf-8');
    logger.info('Cucumber configuration generated');

    return configPath;
  }
}

// Singleton instance
export const cucumberRunner = new CucumberRunner();
export default CucumberRunner;
