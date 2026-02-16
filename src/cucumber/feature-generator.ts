import { TestScenario, TestStep, WorkflowStage, AcceptanceCriteria } from '../agent/types';
import { logger } from '../config/logger';
import { config } from '../config/config';
import path from 'path';
import fs from 'fs';

/**
 * FeatureGenerator - Generates Gherkin .feature files from test scenarios
 * 
 * Converts TestScenario objects into Cucumber-compatible Gherkin syntax
 * for BDD-style test execution.
 */
export class FeatureGenerator {
  private outputDir: string;

  constructor() {
    this.outputDir = path.join(config.paths.generatedTests, 'features');
    this.ensureDirectory();
  }

  private ensureDirectory(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Generate a complete .feature file from a test scenario
   * @param scenario - The test scenario to convert
   * @returns The generated Gherkin content
   */
  generateFeatureFile(scenario: TestScenario): string {
    const lines: string[] = [];

    // Feature tags
    lines.push(`@scenario:${scenario.id}`);
    lines.push(`@workflow:${scenario.workflowName}`);
    lines.push(`@status:${scenario.status}`);
    lines.push('');

    // Feature header
    lines.push(`Feature: ${scenario.title}`);
    lines.push(`  ${scenario.description}`);
    lines.push('');

    // Background (common setup)
    if (scenario.dataRequirements.length > 0) {
      lines.push('  Background:');
      lines.push('    Given the test data is initialized');
      
      const referentialData = scenario.dataRequirements.filter(r => r.type === 'referential');
      if (referentialData.length > 0) {
        lines.push('    And the following referential data is loaded:');
        lines.push('      | field | description |');
        for (const req of referentialData) {
          lines.push(`      | ${req.field} | ${req.description} |`);
        }
      }
      lines.push('');
    }

    // Generate scenario for each stage
    for (const stage of scenario.stages.sort((a, b) => a.order - b.order)) {
      lines.push(...this.generateStageScenario(stage, scenario.workflowName));
      lines.push('');
    }

    // Generate scenarios from acceptance criteria
    lines.push('  # Acceptance Criteria Scenarios');
    for (const criteria of scenario.acceptanceCriteria) {
      lines.push(...this.generateCriteriaScenario(criteria));
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Generate a Gherkin scenario for a workflow stage
   */
  private generateStageScenario(stage: WorkflowStage, workflowName: string): string[] {
    const lines: string[] = [];
    const tagPriority = stage.order === 1 ? 'critical' : 'high';

    lines.push(`  @stage:${stage.order} @priority:${tagPriority}`);
    lines.push(`  Scenario: ${workflowName} - ${stage.name}`);
    lines.push(`    # ${stage.description}`);

    // Entry conditions as Given statements
    if (stage.entryConditions && stage.entryConditions.length > 0) {
      lines.push(`    Given the following preconditions are met:`);
      for (const condition of stage.entryConditions) {
        lines.push(`      | ${condition} |`);
      }
    } else {
      lines.push(`    Given the user is on the ${workflowName} page`);
    }

    // Steps as When/And statements
    for (let i = 0; i < stage.steps.length; i++) {
      const step = stage.steps[i];
      const keyword = i === 0 ? 'When' : 'And';
      lines.push(`    ${keyword} ${this.stepToGherkin(step)}`);
    }

    // Exit conditions as Then statements
    if (stage.exitConditions && stage.exitConditions.length > 0) {
      for (let i = 0; i < stage.exitConditions.length; i++) {
        const keyword = i === 0 ? 'Then' : 'And';
        lines.push(`    ${keyword} ${stage.exitConditions[i]}`);
      }
    } else {
      lines.push(`    Then the stage "${stage.name}" completes successfully`);
    }

    return lines;
  }

  /**
   * Generate a Gherkin scenario from an acceptance criteria
   */
  private generateCriteriaScenario(criteria: AcceptanceCriteria): string[] {
    const lines: string[] = [];

    lines.push(`  @criteria:${criteria.id} @priority:${criteria.priority}`);
    lines.push(`  Scenario: ${criteria.id} - Acceptance Criteria`);
    lines.push(`    Given ${criteria.given}`);
    lines.push(`    When ${criteria.when}`);
    lines.push(`    Then ${criteria.then}`);

    return lines;
  }

  /**
   * Convert a test step to Gherkin statement
   */
  private stepToGherkin(step: TestStep): string {
    const action = step.action.toLowerCase();
    const target = step.target;
    const value = step.value || '';

    if (step.isGlue42Action) {
      return this.glue42StepToGherkin(step);
    }

    switch (action) {
      case 'click':
        return `the user clicks on "${target}"`;
      case 'dblclick':
      case 'doubleclick':
        return `the user double-clicks on "${target}"`;
      case 'fill':
      case 'type':
        return `the user enters "${value}" into "${target}"`;
      case 'select':
        return `the user selects "${value}" from "${target}"`;
      case 'check':
        return `the user checks "${target}"`;
      case 'uncheck':
        return `the user unchecks "${target}"`;
      case 'hover':
        return `the user hovers over "${target}"`;
      case 'navigate':
      case 'goto':
        return `the user navigates to "${target}"`;
      case 'wait':
        return `the user waits for "${target}" to be visible`;
      case 'assert':
      case 'verify':
        return `the element "${target}" should be visible`;
      case 'gettext':
        return `the user reads the text from "${target}"`;
      default:
        return `the user performs "${action}" on "${target}"${value ? ` with value "${value}"` : ''}`;
    }
  }

  /**
   * Convert a Glue42 step to Gherkin statement
   */
  private glue42StepToGherkin(step: TestStep): string {
    const action = step.action.toLowerCase();
    const method = step.glue42Method || step.target;
    const args = step.glue42Args ? JSON.stringify(step.glue42Args) : '{}';

    switch (action) {
      case 'invoke':
      case 'invokemethod':
      case 'method':
        return `the Glue42 method "${method}" is invoked with ${args}`;
      case 'setcontext':
      case 'context':
        return `the Glue42 context "${method}" is set to ${args}`;
      case 'getcontext':
        return `the Glue42 context "${method}" is retrieved`;
      case 'publish':
      case 'publishchannel':
        return `data is published to Glue42 channel "${method}"`;
      case 'joinchannel':
        return `the user joins Glue42 channel "${method}"`;
      case 'leavechannel':
        return `the user leaves the current Glue42 channel`;
      case 'launchapp':
        return `the Glue42 application "${method}" is launched`;
      case 'focusapp':
        return `the Glue42 application "${method}" is focused`;
      case 'closeapp':
        return `the Glue42 application "${method}" is closed`;
      default:
        return `a Glue42 action "${action}" is performed on "${method}"`;
    }
  }

  /**
   * Save the feature file to disk
   * @param scenario - The scenario to save
   * @returns The path to the saved file
   */
  async saveFeatureFile(scenario: TestScenario): Promise<string> {
    const content = this.generateFeatureFile(scenario);
    const fileName = `${scenario.id}.feature`;
    const filePath = path.join(this.outputDir, fileName);

    await fs.promises.writeFile(filePath, content, 'utf-8');
    logger.info(`Feature file generated: ${fileName}`);

    return filePath;
  }

  /**
   * Generate feature files for multiple scenarios
   * @param scenarios - Array of scenarios
   * @returns Array of generated file paths
   */
  async generateMultiple(scenarios: TestScenario[]): Promise<string[]> {
    const paths: string[] = [];
    
    for (const scenario of scenarios) {
      const filePath = await this.saveFeatureFile(scenario);
      paths.push(filePath);
    }

    return paths;
  }
}

// Singleton instance
export const featureGenerator = new FeatureGenerator();
export default FeatureGenerator;
