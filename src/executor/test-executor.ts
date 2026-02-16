import { Browser, BrowserContext, Page, chromium } from '@playwright/test';
import { config } from '../config/config';
import { logger } from '../config/logger';
import { GlueBridge } from '../glue/glue-bridge';
import { mockDataGenerator } from '../data/mock-generator';
import { referentialStore } from '../data/referential-data';
import {
  TestScenario,
  TestStep,
  WorkflowStage,
  DryRunResult,
  StageResult,
  StepResult,
  RunSummary,
  WaitCondition,
} from '../agent/types';
import path from 'path';
import fs from 'fs';
import Handlebars from 'handlebars';

/**
 * Options for test execution
 */
export interface ExecuteOptions {
  headless?: boolean;
  slowMo?: number;
  dataOverrides?: Record<string, string>;
  mockGlue?: boolean;
  screenshotDir?: string;
  onStageStart?: (stageName: string, order: number) => void;
  onStageComplete?: (stageName: string, result: StageResult) => void;
  onStepStart?: (step: TestStep) => void;
  onStepComplete?: (step: TestStep, result: StepResult) => void;
}

/**
 * TestExecutor - Core test execution engine
 * 
 * Executes test scenarios using Playwright for browser automation
 * and GlueBridge for Glue42 interactions.
 */
export class TestExecutor {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private glueBridge: GlueBridge;
  private testData: Record<string, string> = {};
  private screenshotDir: string;
  private startTime: Date = new Date();

  constructor() {
    this.glueBridge = new GlueBridge();
    this.screenshotDir = config.paths.results;
  }

  /**
   * Execute a test scenario
   * @param scenario - The scenario to execute
   * @param options - Execution options
   * @returns The dry run result
   */
  async execute(
    scenario: TestScenario,
    options: ExecuteOptions = {}
  ): Promise<DryRunResult> {
    this.startTime = new Date();
    logger.info(`Starting test execution for scenario: ${scenario.id}`, {
      title: scenario.title,
      stages: scenario.stages.length,
    });

    if (options.screenshotDir) {
      this.screenshotDir = options.screenshotDir;
    }

    // Ensure screenshot directory exists
    if (!fs.existsSync(this.screenshotDir)) {
      fs.mkdirSync(this.screenshotDir, { recursive: true });
    }

    // Initialize test data
    await this.initializeTestData(scenario, options.dataOverrides);

    // Initialize browser
    await this.initializeBrowser(options);

    // Initialize Glue42
    await this.initializeGlue(options.mockGlue);

    const stageResults: StageResult[] = [];
    let overallStatus: DryRunResult['overallStatus'] = 'pass';

    try {
      // Execute each stage
      for (const stage of scenario.stages.sort((a, b) => a.order - b.order)) {
        options.onStageStart?.(stage.name, stage.order);
        
        const stageResult = await this.executeStage(stage, scenario.id, options);
        stageResults.push(stageResult);

        options.onStageComplete?.(stage.name, stageResult);

        if (stageResult.status === 'fail') {
          overallStatus = 'fail';
          logger.error(`Stage "${stage.name}" failed, stopping execution`);
          break;
        }
      }

      // Check if any stages passed but some had issues
      if (
        overallStatus !== 'fail' &&
        stageResults.some((r) => r.status !== 'pass')
      ) {
        overallStatus = 'partial';
      }
    } catch (error) {
      logger.error('Test execution failed with unexpected error', { error });
      overallStatus = 'fail';
    } finally {
      await this.cleanup();
    }

    const endTime = new Date();
    const result: DryRunResult = {
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      startedAt: this.startTime.toISOString(),
      completedAt: endTime.toISOString(),
      overallStatus,
      stageResults,
      summary: this.buildSummary(stageResults, endTime.getTime() - this.startTime.getTime()),
    };

    logger.info(`Test execution completed: ${result.overallStatus}`, {
      duration: result.summary.duration,
      passedStages: result.summary.passedStages,
      failedStages: result.summary.failedStages,
    });

    return result;
  }

  /**
   * Initialize test data from requirements
   */
  private async initializeTestData(
    scenario: TestScenario,
    overrides?: Record<string, string>
  ): Promise<void> {
    logger.info('Initializing test data...');

    // Generate mock data for mock requirements
    const mockRequirements = scenario.dataRequirements.filter(
      (r) => r.type === 'mock'
    );
    const mockData = mockDataGenerator.generate(mockRequirements);

    // Load referential data
    const referentialRequirements = scenario.dataRequirements.filter(
      (r) => r.type === 'referential'
    );
    const referentialData: Record<string, string> = {};

    for (const req of referentialRequirements) {
      // Try to get from referential store if available
      try {
        const dataSets = referentialStore.getAll();
        for (const ds of dataSets) {
          const fieldDef = ds.fields.find((f) => f.name === req.field);
          if (fieldDef && ds.records.length > 0) {
            const record = ds.records[0];
            referentialData[req.field] = String(record[req.field] || req.defaultValue || '');
            break;
          }
        }
      } catch {
        // Fall back to default value
        if (req.defaultValue) {
          referentialData[req.field] = req.defaultValue;
        }
      }
    }

    // Merge all data sources
    this.testData = {
      ...referentialData,
      ...mockData,
      ...(overrides || {}),
    };

    logger.info(`Initialized ${Object.keys(this.testData).length} test data fields`);
  }

  /**
   * Initialize browser and page
   */
  private async initializeBrowser(options: ExecuteOptions): Promise<void> {
    logger.info('Initializing Playwright browser...');

    this.browser = await chromium.launch({
      headless: options.headless ?? config.playwright.headless,
      slowMo: options.slowMo ?? config.playwright.slowMo,
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      ignoreHTTPSErrors: true,
    });

    this.page = await this.context.newPage();

    // Navigate to base URL if configured
    if (config.playwright.baseURL) {
      await this.page.goto(config.playwright.baseURL);
    }

    logger.info('Browser initialized successfully');
  }

  /**
   * Initialize Glue42 bridge
   */
  private async initializeGlue(mockMode?: boolean): Promise<void> {
    logger.info('Initializing Glue42 bridge...');

    if (mockMode) {
      this.glueBridge.enableMockMode();
      logger.info('Glue42 running in mock mode');
    } else {
      try {
        await this.glueBridge.initialize();
      } catch (error) {
        logger.warn('Failed to connect to Glue42, falling back to mock mode', {
          error,
        });
        this.glueBridge.enableMockMode();
      }
    }
  }

  /**
   * Execute a single workflow stage
   */
  private async executeStage(
    stage: WorkflowStage,
    scenarioId: string,
    options: ExecuteOptions
  ): Promise<StageResult> {
    logger.info(`Executing stage: ${stage.name} (order: ${stage.order})`);

    const stageStartTime = Date.now();
    const stepResults: StepResult[] = [];
    const screenshots: string[] = [];
    let stageStatus: StageResult['status'] = 'pass';

    // Check entry conditions
    if (stage.entryConditions && stage.entryConditions.length > 0) {
      const entryValid = await this.checkConditions(stage.entryConditions);
      if (!entryValid) {
        logger.warn(`Entry conditions not met for stage: ${stage.name}`);
        return {
          stageName: stage.name,
          status: 'skipped',
          stepResults: [],
          duration: 0,
          screenshots: [],
        };
      }
    }

    // Execute each step in the stage
    for (const step of stage.steps.sort((a, b) => a.order - b.order)) {
      options.onStepStart?.(step);

      const stepResult = await this.executeStep(step, scenarioId, screenshots);
      stepResults.push(stepResult);

      options.onStepComplete?.(step, stepResult);

      if (stepResult.status === 'fail') {
        stageStatus = 'fail';
        // Capture failure screenshot
        const failScreenshot = await this.captureScreenshot(
          scenarioId,
          step.order,
          `failure_${stage.name}`
        );
        if (failScreenshot) {
          screenshots.push(failScreenshot);
        }
        break;
      }
    }

    // Check exit conditions if all steps passed
    if (stageStatus === 'pass' && stage.exitConditions && stage.exitConditions.length > 0) {
      const exitValid = await this.checkConditions(stage.exitConditions);
      if (!exitValid) {
        logger.warn(`Exit conditions not met for stage: ${stage.name}`);
        stageStatus = 'fail';
      }
    }

    const duration = Date.now() - stageStartTime;

    logger.info(`Stage "${stage.name}" completed with status: ${stageStatus}`, {
      duration,
      stepsPassed: stepResults.filter((r) => r.status === 'pass').length,
      stepsFailed: stepResults.filter((r) => r.status === 'fail').length,
    });

    return {
      stageName: stage.name,
      status: stageStatus,
      stepResults,
      duration,
      screenshots,
    };
  }

  /**
   * Execute a single test step
   */
  private async executeStep(
    step: TestStep,
    scenarioId: string,
    screenshots: string[]
  ): Promise<StepResult> {
    const stepStartTime = Date.now();
    logger.debug(`Executing step ${step.order}: ${step.action} on "${step.target}"`);

    let actualResult = '';
    let status: StepResult['status'] = 'pass';
    let error: string | undefined;
    let screenshot: string | undefined;

    try {
      if (step.isGlue42Action) {
        actualResult = await this.performGlue42Action(step);
      } else {
        actualResult = await this.performPlaywrightAction(step);
      }

      // Wait for condition if specified
      if (step.waitCondition) {
        await this.waitForCondition(step.waitCondition);
      }

      // Capture screenshot if label is specified
      if (step.screenshotLabel) {
        screenshot = await this.captureScreenshot(
          scenarioId,
          step.order,
          step.screenshotLabel
        );
        if (screenshot) {
          screenshots.push(screenshot);
        }
      }

      // Compare expected vs actual (fuzzy match)
      if (!this.compareResults(step.expectedResult, actualResult)) {
        status = 'warning';
        logger.warn(`Step ${step.order} result mismatch`, {
          expected: step.expectedResult,
          actual: actualResult,
        });
      }
    } catch (err) {
      status = 'fail';
      error = err instanceof Error ? err.message : String(err);
      actualResult = `ERROR: ${error}`;
      logger.error(`Step ${step.order} failed`, { error });
    }

    const duration = Date.now() - stepStartTime;

    return {
      stepOrder: step.order,
      action: step.action,
      expectedResult: this.interpolateData(step.expectedResult),
      actualResult,
      status,
      screenshot,
      error,
      duration,
    };
  }

  /**
   * Perform a Playwright browser action
   */
  private async performPlaywrightAction(step: TestStep): Promise<string> {
    if (!this.page) {
      throw new Error('Page not initialized');
    }

    const target = this.interpolateData(step.target);
    const value = step.value ? this.interpolateData(step.value) : undefined;

    switch (step.action.toLowerCase()) {
      case 'click':
        await this.page.click(target);
        return `Clicked on "${target}"`;

      case 'dblclick':
      case 'doubleclick':
        await this.page.dblclick(target);
        return `Double-clicked on "${target}"`;

      case 'fill':
      case 'type':
        if (!value) throw new Error('Value required for fill action');
        await this.page.fill(target, value);
        return `Filled "${target}" with "${value}"`;

      case 'select':
        if (!value) throw new Error('Value required for select action');
        await this.page.selectOption(target, value);
        return `Selected "${value}" in "${target}"`;

      case 'check':
        await this.page.check(target);
        return `Checked "${target}"`;

      case 'uncheck':
        await this.page.uncheck(target);
        return `Unchecked "${target}"`;

      case 'hover':
        await this.page.hover(target);
        return `Hovered over "${target}"`;

      case 'navigate':
      case 'goto':
        await this.page.goto(target);
        return `Navigated to "${target}"`;

      case 'press':
        if (!value) throw new Error('Key required for press action');
        await this.page.press(target, value);
        return `Pressed "${value}" on "${target}"`;

      case 'wait':
        await this.page.waitForSelector(target);
        return `Waited for "${target}"`;

      case 'assert':
      case 'verify':
        const element = this.page.locator(target);
        const isVisible = await element.isVisible();
        if (!isVisible) {
          throw new Error(`Element "${target}" is not visible`);
        }
        const text = await element.textContent();
        return text || 'Element visible (no text)';

      case 'gettext':
        const textElement = this.page.locator(target);
        const content = await textElement.textContent();
        return content || '';

      case 'screenshot':
        await this.page.screenshot({
          path: path.join(this.screenshotDir, `manual_${Date.now()}.png`),
        });
        return 'Screenshot captured';

      default:
        logger.warn(`Unknown action: ${step.action}, treating as click`);
        await this.page.click(target);
        return `Clicked on "${target}" (unknown action: ${step.action})`;
    }
  }

  /**
   * Perform a Glue42 action
   */
  private async performGlue42Action(step: TestStep): Promise<string> {
    const methodName = step.glue42Method || step.target;
    const args = step.glue42Args || {};

    // Interpolate data in args
    const interpolatedArgs: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(args)) {
      if (typeof val === 'string') {
        interpolatedArgs[key] = this.interpolateData(val);
      } else {
        interpolatedArgs[key] = val;
      }
    }

    switch (step.action.toLowerCase()) {
      case 'invoke':
      case 'invokemethod':
      case 'method':
        const result = await this.glueBridge.invokeMethod({
          name: methodName,
          args: interpolatedArgs,
        });
        return JSON.stringify(result);

      case 'setcontext':
      case 'context':
        await this.glueBridge.setContext(methodName, interpolatedArgs);
        return `Context "${methodName}" set`;

      case 'getcontext':
        const ctx = await this.glueBridge.getContext(methodName);
        return JSON.stringify(ctx);

      case 'publish':
      case 'publishchannel':
        await this.glueBridge.publishToChannel(methodName, interpolatedArgs);
        return `Published to channel "${methodName}"`;

      case 'joinchannel':
        await this.glueBridge.joinChannel(methodName);
        return `Joined channel "${methodName}"`;

      case 'leavechannel':
        await this.glueBridge.leaveChannel();
        return 'Left current channel';

      case 'launchapp':
        await this.glueBridge.launchApp(methodName, interpolatedArgs);
        return `Launched app "${methodName}"`;

      case 'focusapp':
        await this.glueBridge.focusApp(methodName);
        return `Focused app "${methodName}"`;

      case 'closeapp':
        await this.glueBridge.closeApp(methodName);
        return `Closed app "${methodName}"`;

      default:
        logger.warn(`Unknown Glue42 action: ${step.action}`);
        return `Unknown Glue42 action: ${step.action}`;
    }
  }

  /**
   * Wait for a condition to be met
   */
  private async waitForCondition(condition: WaitCondition): Promise<void> {
    const timeout = condition.timeout || 30000;

    switch (condition.type) {
      case 'selector':
        await this.page?.waitForSelector(condition.value, { timeout });
        break;

      case 'navigation':
        await this.page?.waitForURL(condition.value, { timeout });
        break;

      case 'network':
        await this.page?.waitForResponse(
          (resp) => resp.url().includes(condition.value),
          { timeout }
        );
        break;

      case 'glue42Event':
        // For Glue42 events, we wait a fixed time as the bridge logs events
        await new Promise((resolve) => setTimeout(resolve, Math.min(timeout, 5000)));
        break;

      case 'timeout':
        const ms = parseInt(condition.value, 10) || 1000;
        await new Promise((resolve) => setTimeout(resolve, ms));
        break;

      default:
        logger.warn(`Unknown wait condition type: ${condition.type}`);
    }
  }

  /**
   * Check if conditions are met
   */
  private async checkConditions(conditions: string[]): Promise<boolean> {
    for (const condition of conditions) {
      // Simple condition evaluation - check if element exists or has text
      if (condition.startsWith('selector:')) {
        const selector = condition.substring(9);
        try {
          const visible = await this.page?.locator(selector).isVisible();
          if (!visible) return false;
        } catch {
          return false;
        }
      } else if (condition.startsWith('url:')) {
        const urlPattern = condition.substring(4);
        const currentUrl = this.page?.url() || '';
        if (!currentUrl.includes(urlPattern)) return false;
      } else if (condition.startsWith('glue42:')) {
        // Check Glue42 status
        const status = this.glueBridge.getStatus();
        if (status !== 'connected' && status !== 'mock') return false;
      }
    }
    return true;
  }

  /**
   * Capture a screenshot
   */
  private async captureScreenshot(
    scenarioId: string,
    stepOrder: number,
    label: string
  ): Promise<string | undefined> {
    if (!this.page) return undefined;

    const sanitizedLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `${scenarioId}_step${stepOrder}_${sanitizedLabel}.png`;
    const filePath = path.join(this.screenshotDir, fileName);

    try {
      await this.page.screenshot({ path: filePath, fullPage: false });
      logger.debug(`Screenshot captured: ${fileName}`);
      return fileName;
    } catch (error) {
      logger.warn(`Failed to capture screenshot: ${error}`);
      return undefined;
    }
  }

  /**
   * Interpolate test data into a string using Handlebars syntax
   */
  private interpolateData(template: string): string {
    try {
      const compiled = Handlebars.compile(template);
      return compiled(this.testData);
    } catch {
      return template;
    }
  }

  /**
   * Compare expected and actual results (fuzzy match)
   */
  private compareResults(expected: string, actual: string): boolean {
    // Normalize strings
    const normalizedExpected = expected.toLowerCase().trim();
    const normalizedActual = actual.toLowerCase().trim();

    // Exact match
    if (normalizedActual === normalizedExpected) return true;

    // Contains match
    if (normalizedActual.includes(normalizedExpected)) return true;

    // Expected contains actual
    if (normalizedExpected.includes(normalizedActual)) return true;

    // Success indicators
    const successIndicators = ['success', 'ok', 'passed', 'completed', 'done'];
    if (
      successIndicators.some((s) => normalizedExpected.includes(s)) &&
      successIndicators.some((s) => normalizedActual.includes(s))
    ) {
      return true;
    }

    return false;
  }

  /**
   * Build execution summary
   */
  private buildSummary(stageResults: StageResult[], duration: number): RunSummary {
    const totalStages = stageResults.length;
    const passedStages = stageResults.filter((r) => r.status === 'pass').length;
    const failedStages = stageResults.filter((r) => r.status === 'fail').length;

    const allStepResults = stageResults.flatMap((r) => r.stepResults);
    const totalSteps = allStepResults.length;
    const passedSteps = allStepResults.filter((r) => r.status === 'pass').length;
    const failedSteps = allStepResults.filter((r) => r.status === 'fail').length;

    return {
      totalStages,
      passedStages,
      failedStages,
      totalSteps,
      passedSteps,
      failedSteps,
      duration,
      dataUsed: { ...this.testData },
    };
  }

  /**
   * Cleanup resources
   */
  private async cleanup(): Promise<void> {
    logger.info('Cleaning up test resources...');

    if (this.context) {
      await this.context.close();
      this.context = null;
    }

    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }

    this.page = null;
    await this.glueBridge.disconnect();

    logger.info('Cleanup completed');
  }

  /**
   * Get the current page instance (for external use)
   */
  getPage(): Page | null {
    return this.page;
  }

  /**
   * Get the Glue42 bridge instance
   */
  getGlueBridge(): GlueBridge {
    return this.glueBridge;
  }
}

// Export singleton for convenience
export const testExecutor = new TestExecutor();
export default TestExecutor;
