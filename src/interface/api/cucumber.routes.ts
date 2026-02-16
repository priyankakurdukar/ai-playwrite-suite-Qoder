import { Router, Request, Response } from 'express';
import { cucumberRunner } from '../../cucumber/runner';
import { featureGenerator } from '../../cucumber/feature-generator';
import { stepGenerator } from '../../cucumber/step-generator';
import { dataStore } from '../../data/data-store';
import { logger } from '../../config/logger';

const router = Router();

/**
 * POST /api/cucumber/generate/:id
 * Generate feature file and step definitions for a scenario
 */
router.post('/generate/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    const { featurePath, stepsPath } = await cucumberRunner.generateFiles(id);

    res.json({
      success: true,
      data: {
        scenarioId: id,
        featurePath,
        stepsPath,
      },
    });
  } catch (error) {
    logger.error('Failed to generate Cucumber files', { error });
    res.status(500).json({
      success: false,
      error: `Failed to generate files: ${(error as Error).message}`,
    });
  }
});

/**
 * POST /api/cucumber/run/:id
 * Run Cucumber tests for a specific scenario
 */
router.post('/run/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    // Update scenario status
    await dataStore.updateScenarioStatus(id, 'running');

    // Run Cucumber tests
    const cucumberResult = await cucumberRunner.runScenario(id);

    // Convert to DryRunResult format and save
    const dryRunResult = await cucumberRunner.convertToDryRunResult(
      cucumberResult,
      id
    );
    await dataStore.saveResult(dryRunResult);

    // Update scenario status based on result
    await dataStore.updateScenarioStatus(
      id,
      cucumberResult.success ? 'completed' : 'failed'
    );

    res.json({
      success: true,
      data: {
        cucumberResult,
        dryRunResult,
      },
    });
  } catch (error) {
    logger.error('Cucumber test execution failed', { error });
    res.status(500).json({
      success: false,
      error: `Test execution failed: ${(error as Error).message}`,
    });
  }
});

/**
 * POST /api/cucumber/run-all
 * Run all Cucumber feature files
 */
router.post('/run-all', async (req: Request, res: Response) => {
  try {
    const result = await cucumberRunner.runAll();

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    logger.error('Failed to run all Cucumber tests', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to run tests',
    });
  }
});

/**
 * GET /api/cucumber/feature/:id
 * Get the generated feature file content for a scenario
 */
router.get('/feature/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    const featureContent = featureGenerator.generateFeatureFile(scenario);

    res.json({
      success: true,
      data: {
        scenarioId: id,
        content: featureContent,
      },
    });
  } catch (error) {
    logger.error('Failed to get feature content', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get feature content',
    });
  }
});

/**
 * GET /api/cucumber/steps/:id
 * Get the generated step definitions for a scenario
 */
router.get('/steps/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    const stepsContent = stepGenerator.generateStepDefinitions(scenario);

    res.json({
      success: true,
      data: {
        scenarioId: id,
        content: stepsContent,
      },
    });
  } catch (error) {
    logger.error('Failed to get steps content', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get steps content',
    });
  }
});

/**
 * POST /api/cucumber/config
 * Generate Cucumber configuration file
 */
router.post('/config', async (req: Request, res: Response) => {
  try {
    const configPath = await cucumberRunner.generateConfig();

    res.json({
      success: true,
      data: {
        configPath,
      },
    });
  } catch (error) {
    logger.error('Failed to generate Cucumber config', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate config',
    });
  }
});

export default router;
