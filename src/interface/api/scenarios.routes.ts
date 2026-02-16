import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { dataStore } from '../../data/data-store';
import { workflowLoader } from '../../workflows/loader';
import { generateScenario, enhanceScenario } from '../../agent/scenario-generator';
import { generateAcceptanceCriteria, generateGlue42Criteria, mergeAcceptanceCriteria } from '../../agent/acceptance-criteria';
import { TestExecutor } from '../../executor/test-executor';
import { resultAnalyzer } from '../../analyzer/result-analyzer';
import { logger } from '../../config/logger';
import { ScenarioInput, TestScenario } from '../../agent/types';

const router = Router();

/**
 * GET /api/scenarios
 * List all scenarios with optional filtering
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const { status, workflow, search } = req.query;
    
    const scenarios = await dataStore.listScenarios({
      status: status as TestScenario['status'],
      workflowName: workflow as string,
      searchTerm: search as string,
    });

    res.json({
      success: true,
      count: scenarios.length,
      data: scenarios,
    });
  } catch (error) {
    logger.error('Failed to list scenarios', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to list scenarios',
    });
  }
});

/**
 * GET /api/scenarios/:id
 * Get a specific scenario by ID
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    res.json({
      success: true,
      data: scenario,
    });
  } catch (error) {
    logger.error('Failed to get scenario', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get scenario',
    });
  }
});

/**
 * POST /api/scenarios
 * Create a new scenario manually
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const scenario: TestScenario = {
      id: uuidv4(),
      ...req.body,
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await dataStore.saveScenario(scenario);

    res.status(201).json({
      success: true,
      data: scenario,
    });
  } catch (error) {
    logger.error('Failed to create scenario', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to create scenario',
    });
  }
});

/**
 * POST /api/scenarios/generate
 * Generate a scenario using AI from ScenarioInput
 */
router.post('/generate', async (req: Request, res: Response) => {
  try {
    const input: ScenarioInput = req.body;

    if (!input.title || !input.workflowName) {
      return res.status(400).json({
        success: false,
        error: 'title and workflowName are required',
      });
    }

    // Load workflow definition if available
    const workflow = await workflowLoader.getWorkflow(input.workflowName);

    logger.info('Generating scenario via AI', { input, hasWorkflow: !!workflow });

    // Generate the scenario
    const scenario = await generateScenario(input, workflow);

    // Generate acceptance criteria
    const baseCriteria = await generateAcceptanceCriteria(scenario, workflow);

    // Generate Glue42-specific criteria if workflow has Glue42 interactions
    let glue42Criteria: typeof baseCriteria = [];
    if (workflow) {
      const interactions = await workflowLoader.getGlue42Interactions(input.workflowName);
      if (interactions.length > 0) {
        glue42Criteria = await generateGlue42Criteria(scenario, workflow);
      }
    }

    // Merge all criteria
    scenario.acceptanceCriteria = mergeAcceptanceCriteria(baseCriteria, glue42Criteria);

    // Save the scenario
    await dataStore.saveScenario(scenario);

    res.status(201).json({
      success: true,
      data: scenario,
    });
  } catch (error) {
    logger.error('Failed to generate scenario', { error });
    res.status(500).json({
      success: false,
      error: `Failed to generate scenario: ${(error as Error).message}`,
    });
  }
});

/**
 * PUT /api/scenarios/:id
 * Update an existing scenario
 */
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = await dataStore.loadScenario(id);

    if (!existing) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    const updated: TestScenario = {
      ...existing,
      ...req.body,
      id, // Ensure ID isn't changed
      updatedAt: new Date().toISOString(),
    };

    await dataStore.saveScenario(updated);

    res.json({
      success: true,
      data: updated,
    });
  } catch (error) {
    logger.error('Failed to update scenario', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to update scenario',
    });
  }
});

/**
 * DELETE /api/scenarios/:id
 * Delete a scenario
 */
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const deleted = await dataStore.deleteScenario(id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    res.json({
      success: true,
      message: 'Scenario deleted',
    });
  } catch (error) {
    logger.error('Failed to delete scenario', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to delete scenario',
    });
  }
});

/**
 * POST /api/scenarios/:id/enhance
 * Enhance a scenario with additional AI refinement
 */
router.post('/:id/enhance', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    const workflow = await workflowLoader.getWorkflow(scenario.workflowName);
    const enhanced = await enhanceScenario(scenario, workflow);

    await dataStore.saveScenario(enhanced);

    res.json({
      success: true,
      data: enhanced,
    });
  } catch (error) {
    logger.error('Failed to enhance scenario', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to enhance scenario',
    });
  }
});

/**
 * POST /api/scenarios/:id/dry-run
 * Execute a dry run for a scenario
 */
router.post('/:id/dry-run', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { headless = true, slowMo, dataOverrides, mockGlue = true } = req.body;

    const scenario = await dataStore.loadScenario(id);

    if (!scenario) {
      return res.status(404).json({
        success: false,
        error: 'Scenario not found',
      });
    }

    // Update scenario status
    await dataStore.updateScenarioStatus(id, 'running');

    // Execute the test
    const executor = new TestExecutor();
    const result = await executor.execute(scenario, {
      headless,
      slowMo,
      dataOverrides,
      mockGlue,
    });

    // Save the result
    const resultFileName = await dataStore.saveResult(result);

    // Update scenario status
    await dataStore.updateScenarioStatus(
      id,
      result.overallStatus === 'pass' ? 'completed' : 'failed'
    );

    res.json({
      success: true,
      data: result,
      resultFile: resultFileName,
    });
  } catch (error) {
    logger.error('Dry run failed', { error });
    res.status(500).json({
      success: false,
      error: `Dry run failed: ${(error as Error).message}`,
    });
  }
});

/**
 * GET /api/scenarios/:id/results
 * Get all results for a scenario
 */
router.get('/:id/results', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const results = await dataStore.loadResults(id);

    res.json({
      success: true,
      count: results.length,
      data: results,
    });
  } catch (error) {
    logger.error('Failed to get results', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get results',
    });
  }
});

/**
 * POST /api/scenarios/:id/analyze
 * Run AI analysis on the latest result
 */
router.post('/:id/analyze', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const latestResult = await dataStore.getLatestResult(id);

    if (!latestResult) {
      return res.status(404).json({
        success: false,
        error: 'No results found for this scenario',
      });
    }

    const analysis = await resultAnalyzer.analyze(latestResult);

    res.json({
      success: true,
      data: analysis,
    });
  } catch (error) {
    logger.error('Analysis failed', { error });
    res.status(500).json({
      success: false,
      error: 'Analysis failed',
    });
  }
});

/**
 * PATCH /api/scenarios/:id/status
 * Update scenario status
 */
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    const validStatuses = ['draft', 'reviewed', 'approved', 'running', 'completed', 'failed'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid status',
      });
    }

    await dataStore.updateScenarioStatus(id, status);

    res.json({
      success: true,
      message: `Status updated to ${status}`,
    });
  } catch (error) {
    logger.error('Failed to update status', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to update status',
    });
  }
});

export default router;
