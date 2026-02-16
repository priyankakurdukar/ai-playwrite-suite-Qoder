import { TestScenario, TestStep } from '../agent/types';
import { logger } from '../config/logger';
import { config } from '../config/config';
import path from 'path';
import fs from 'fs';

/**
 * StepGenerator - Generates Cucumber step definitions from test scenarios
 * 
 * Creates TypeScript step definition files that integrate with Playwright
 * and Glue42 for test execution.
 */
export class StepGenerator {
  private outputDir: string;

  constructor() {
    this.outputDir = path.join(config.paths.generatedTests, 'step-definitions');
    this.ensureDirectory();
  }

  private ensureDirectory(): void {
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Generate step definitions for a scenario
   * @param scenario - The test scenario
   * @returns The generated TypeScript content
   */
  generateStepDefinitions(scenario: TestScenario): string {
    const lines: string[] = [];

    // Imports
    lines.push("import { Given, When, Then, Before, After, setDefaultTimeout } from '@cucumber/cucumber';");
    lines.push("import { expect } from '@playwright/test';");
    lines.push("import { Page, Browser, chromium } from '@playwright/test';");
    lines.push("import { GlueBridge } from '../../glue/glue-bridge';");
    lines.push("import { config } from '../../config/config';");
    lines.push('');

    // Timeout
    lines.push('// Set default timeout for Cucumber steps (2 minutes)');
    lines.push('setDefaultTimeout(120000);');
    lines.push('');

    // World interface
    lines.push('// Cucumber World with Playwright and Glue42');
    lines.push('interface TestWorld {');
    lines.push('  browser: Browser;');
    lines.push('  page: Page;');
    lines.push('  glueBridge: GlueBridge;');
    lines.push('  testData: Record<string, string>;');
    lines.push('}');
    lines.push('');

    // Before hook
    lines.push('// Setup before each scenario');
    lines.push('Before(async function (this: TestWorld) {');
    lines.push('  this.browser = await chromium.launch({');
    lines.push('    headless: config.playwright.headless,');
    lines.push('    slowMo: config.playwright.slowMo,');
    lines.push('  });');
    lines.push('  const context = await this.browser.newContext();');
    lines.push('  this.page = await context.newPage();');
    lines.push('  this.glueBridge = new GlueBridge();');
    lines.push('  await this.glueBridge.initialize();');
    lines.push('  this.testData = {};');
    lines.push('});');
    lines.push('');

    // After hook
    lines.push('// Cleanup after each scenario');
    lines.push('After(async function (this: TestWorld) {');
    lines.push('  await this.glueBridge.disconnect();');
    lines.push('  await this.browser.close();');
    lines.push('});');
    lines.push('');

    // Common step definitions
    lines.push('// ============== Common Steps ==============');
    lines.push('');
    lines.push(...this.generateCommonSteps());
    lines.push('');

    // Playwright action steps
    lines.push('// ============== Playwright Action Steps ==============');
    lines.push('');
    lines.push(...this.generatePlaywrightSteps());
    lines.push('');

    // Glue42 steps
    lines.push('// ============== Glue42 Steps ==============');
    lines.push('');
    lines.push(...this.generateGlue42Steps());
    lines.push('');

    // Scenario-specific steps
    lines.push(`// ============== Steps for Scenario: ${scenario.id} ==============`);
    lines.push('');
    lines.push(...this.generateScenarioSpecificSteps(scenario));

    return lines.join('\n');
  }

  /**
   * Generate common step definitions
   */
  private generateCommonSteps(): string[] {
    return [
      "Given('the test data is initialized', async function (this: TestWorld) {",
      "  // Test data initialized in Before hook",
      "});",
      "",
      "Given('the user is on the {word} page', async function (this: TestWorld, pageName: string) {",
      "  await this.page.goto(`${config.playwright.baseURL}/${pageName}`);",
      "});",
      "",
      "Given('the following preconditions are met:', async function (this: TestWorld, dataTable: any) {",
      "  const conditions = dataTable.raw().flat();",
      "  for (const condition of conditions) {",
      "    // Log precondition check",
      "    console.log(`Checking precondition: ${condition}`);",
      "  }",
      "});",
      "",
      "Given('the following referential data is loaded:', async function (this: TestWorld, dataTable: any) {",
      "  const rows = dataTable.hashes();",
      "  for (const row of rows) {",
      "    this.testData[row.field] = row.description;",
      "  }",
      "});",
      "",
      "Then('the stage {string} completes successfully', async function (this: TestWorld, stageName: string) {",
      "  // Stage completion verification",
      "  console.log(`Stage completed: ${stageName}`);",
      "});",
    ];
  }

  /**
   * Generate Playwright action step definitions
   */
  private generatePlaywrightSteps(): string[] {
    return [
      "When('the user clicks on {string}', async function (this: TestWorld, selector: string) {",
      "  await this.page.click(selector);",
      "});",
      "",
      "When('the user double-clicks on {string}', async function (this: TestWorld, selector: string) {",
      "  await this.page.dblclick(selector);",
      "});",
      "",
      "When('the user enters {string} into {string}', async function (this: TestWorld, value: string, selector: string) {",
      "  await this.page.fill(selector, value);",
      "});",
      "",
      "When('the user selects {string} from {string}', async function (this: TestWorld, value: string, selector: string) {",
      "  await this.page.selectOption(selector, value);",
      "});",
      "",
      "When('the user checks {string}', async function (this: TestWorld, selector: string) {",
      "  await this.page.check(selector);",
      "});",
      "",
      "When('the user unchecks {string}', async function (this: TestWorld, selector: string) {",
      "  await this.page.uncheck(selector);",
      "});",
      "",
      "When('the user hovers over {string}', async function (this: TestWorld, selector: string) {",
      "  await this.page.hover(selector);",
      "});",
      "",
      "When('the user navigates to {string}', async function (this: TestWorld, url: string) {",
      "  await this.page.goto(url);",
      "});",
      "",
      "When('the user waits for {string} to be visible', async function (this: TestWorld, selector: string) {",
      "  await this.page.waitForSelector(selector, { state: 'visible' });",
      "});",
      "",
      "When('the user reads the text from {string}', async function (this: TestWorld, selector: string) {",
      "  const text = await this.page.textContent(selector);",
      "  this.testData.lastReadText = text || '';",
      "});",
      "",
      "When('the user performs {string} on {string}', async function (this: TestWorld, action: string, selector: string) {",
      "  // Generic action handler",
      "  await this.page.click(selector);",
      "});",
      "",
      "When('the user performs {string} on {string} with value {string}', async function (this: TestWorld, action: string, selector: string, value: string) {",
      "  await this.page.fill(selector, value);",
      "});",
      "",
      "Then('the element {string} should be visible', async function (this: TestWorld, selector: string) {",
      "  await expect(this.page.locator(selector)).toBeVisible();",
      "});",
      "",
      "Then('the element {string} should contain {string}', async function (this: TestWorld, selector: string, text: string) {",
      "  await expect(this.page.locator(selector)).toContainText(text);",
      "});",
      "",
      "Then('the page URL should contain {string}', async function (this: TestWorld, urlPart: string) {",
      "  await expect(this.page).toHaveURL(new RegExp(urlPart));",
      "});",
    ];
  }

  /**
   * Generate Glue42 step definitions
   */
  private generateGlue42Steps(): string[] {
    return [
      "When('the Glue42 method {string} is invoked with {string}', async function (this: TestWorld, method: string, argsJson: string) {",
      "  const args = JSON.parse(argsJson);",
      "  await this.glueBridge.invokeMethod({ name: method, args });",
      "});",
      "",
      "When('the Glue42 context {string} is set to {string}', async function (this: TestWorld, contextName: string, dataJson: string) {",
      "  const data = JSON.parse(dataJson);",
      "  await this.glueBridge.setContext(contextName, data);",
      "});",
      "",
      "When('the Glue42 context {string} is retrieved', async function (this: TestWorld, contextName: string) {",
      "  const context = await this.glueBridge.getContext(contextName);",
      "  this.testData.lastGlue42Context = JSON.stringify(context);",
      "});",
      "",
      "When('data is published to Glue42 channel {string}', async function (this: TestWorld, channelName: string) {",
      "  await this.glueBridge.publishToChannel(channelName, {});",
      "});",
      "",
      "When('the user joins Glue42 channel {string}', async function (this: TestWorld, channelName: string) {",
      "  await this.glueBridge.joinChannel(channelName);",
      "});",
      "",
      "When('the user leaves the current Glue42 channel', async function (this: TestWorld) {",
      "  await this.glueBridge.leaveChannel();",
      "});",
      "",
      "When('the Glue42 application {string} is launched', async function (this: TestWorld, appName: string) {",
      "  await this.glueBridge.launchApp(appName);",
      "});",
      "",
      "When('the Glue42 application {string} is focused', async function (this: TestWorld, appName: string) {",
      "  await this.glueBridge.focusApp(appName);",
      "});",
      "",
      "When('the Glue42 application {string} is closed', async function (this: TestWorld, appName: string) {",
      "  await this.glueBridge.closeApp(appName);",
      "});",
      "",
      "Then('the Glue42 context {string} should contain {string}', async function (this: TestWorld, contextName: string, key: string) {",
      "  const context = await this.glueBridge.getContext(contextName);",
      "  expect(context).toHaveProperty(key);",
      "});",
      "",
      "Then('the Glue42 connection should be {string}', async function (this: TestWorld, expectedStatus: string) {",
      "  const status = this.glueBridge.getStatus();",
      "  expect(status).toBe(expectedStatus);",
      "});",
    ];
  }

  /**
   * Generate scenario-specific step definitions
   */
  private generateScenarioSpecificSteps(scenario: TestScenario): string[] {
    const lines: string[] = [];
    const uniqueSteps = new Set<string>();

    // Collect unique custom steps that aren't covered by common steps
    for (const stage of scenario.stages) {
      for (const step of stage.steps) {
        const stepKey = `${step.action}_${step.target}`;
        if (!uniqueSteps.has(stepKey)) {
          uniqueSteps.add(stepKey);
          
          // Generate custom step if needed
          const customStep = this.generateCustomStep(step);
          if (customStep) {
            lines.push(...customStep);
            lines.push('');
          }
        }
      }
    }

    // Generate steps from acceptance criteria
    for (const criteria of scenario.acceptanceCriteria) {
      lines.push(`// Acceptance Criteria: ${criteria.id}`);
      lines.push(`Given('${this.escapeQuotes(criteria.given)}', async function (this: TestWorld) {`);
      lines.push(`  // ${criteria.id} - Given step`);
      lines.push(`});`);
      lines.push('');
      lines.push(`When('${this.escapeQuotes(criteria.when)}', async function (this: TestWorld) {`);
      lines.push(`  // ${criteria.id} - When step`);
      lines.push(`});`);
      lines.push('');
      lines.push(`Then('${this.escapeQuotes(criteria.then)}', async function (this: TestWorld) {`);
      lines.push(`  // ${criteria.id} - Then step`);
      lines.push(`});`);
      lines.push('');
    }

    return lines;
  }

  /**
   * Generate a custom step definition for complex steps
   */
  private generateCustomStep(step: TestStep): string[] | null {
    // Only generate custom steps for complex scenarios
    if (step.waitCondition && step.waitCondition.type === 'glue42Event') {
      return [
        `When('waiting for Glue42 event on ${step.target}', async function (this: TestWorld) {`,
        `  // Custom wait for Glue42 event`,
        `  await new Promise(resolve => setTimeout(resolve, ${step.waitCondition?.timeout || 5000}));`,
        `});`,
      ];
    }

    return null;
  }

  /**
   * Escape quotes in strings for step definitions
   */
  private escapeQuotes(str: string): string {
    return str.replace(/'/g, "\\'");
  }

  /**
   * Save step definitions to disk
   * @param scenario - The scenario
   * @returns Path to the saved file
   */
  async saveStepDefinitions(scenario: TestScenario): Promise<string> {
    const content = this.generateStepDefinitions(scenario);
    const fileName = `${scenario.id}.steps.ts`;
    const filePath = path.join(this.outputDir, fileName);

    await fs.promises.writeFile(filePath, content, 'utf-8');
    logger.info(`Step definitions generated: ${fileName}`);

    return filePath;
  }

  /**
   * Generate common step definitions file
   * @returns Path to the saved file
   */
  async saveCommonSteps(): Promise<string> {
    const content = this.generateCommonStepsFile();
    const filePath = path.join(this.outputDir, 'common.steps.ts');

    await fs.promises.writeFile(filePath, content, 'utf-8');
    logger.info('Common step definitions generated');

    return filePath;
  }

  /**
   * Generate the common steps file content
   */
  private generateCommonStepsFile(): string {
    const lines: string[] = [];

    lines.push("import { Given, When, Then, Before, After, setDefaultTimeout } from '@cucumber/cucumber';");
    lines.push("import { expect } from '@playwright/test';");
    lines.push("import { Page, Browser, chromium } from '@playwright/test';");
    lines.push("import { GlueBridge } from '../../glue/glue-bridge';");
    lines.push("import { config } from '../../config/config';");
    lines.push('');
    lines.push('setDefaultTimeout(120000);');
    lines.push('');
    lines.push('// Common step definitions for all scenarios');
    lines.push('');
    lines.push(...this.generateCommonSteps());
    lines.push('');
    lines.push(...this.generatePlaywrightSteps());
    lines.push('');
    lines.push(...this.generateGlue42Steps());

    return lines.join('\n');
  }
}

// Singleton instance
export const stepGenerator = new StepGenerator();
export default StepGenerator;
