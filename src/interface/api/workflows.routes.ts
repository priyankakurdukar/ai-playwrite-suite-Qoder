import { Router, Request, Response } from 'express';
import { workflowLoader } from '../../workflows/loader';
import { logger } from '../../config/logger';

const router = Router();

/**
 * GET /api/workflows
 * List all workflow definitions
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const workflows = await workflowLoader.getAll();

    res.json({
      success: true,
      count: workflows.length,
      data: workflows.map((w) => ({
        name: w.name,
        description: w.description,
        stageCount: w.stages.length,
        stages: w.stages.map((s) => s.name),
      })),
    });
  } catch (error) {
    logger.error('Failed to list workflows', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to list workflows',
    });
  }
});

/**
 * GET /api/workflows/:name
 * Get a specific workflow definition
 */
router.get('/:name', async (req: Request, res: Response) => {
  try {
    const { name } = req.params;
    const workflow = await workflowLoader.getWorkflow(name);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        error: 'Workflow not found',
      });
    }

    res.json({
      success: true,
      data: workflow,
    });
  } catch (error) {
    logger.error('Failed to get workflow', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get workflow',
    });
  }
});

/**
 * POST /api/workflows
 * Create a new workflow definition
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    const workflow = req.body;

    if (!workflow.name || !workflow.stages || !Array.isArray(workflow.stages)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid workflow: name and stages are required',
      });
    }

    await workflowLoader.saveWorkflow(workflow);

    res.status(201).json({
      success: true,
      data: workflow,
    });
  } catch (error) {
    logger.error('Failed to create workflow', { error });
    res.status(500).json({
      success: false,
      error: `Failed to create workflow: ${(error as Error).message}`,
    });
  }
});

/**
 * DELETE /api/workflows/:name
 * Delete a workflow definition
 */
router.delete('/:name', async (req: Request, res: Response) => {
  try {
    const { name } = req.params;
    const deleted = await workflowLoader.deleteWorkflow(name);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Workflow not found',
      });
    }

    res.json({
      success: true,
      message: 'Workflow deleted',
    });
  } catch (error) {
    logger.error('Failed to delete workflow', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to delete workflow',
    });
  }
});

/**
 * GET /api/workflows/:name/ui-elements
 * Get all UI elements for a workflow
 */
router.get('/:name/ui-elements', async (req: Request, res: Response) => {
  try {
    const { name } = req.params;
    const elements = await workflowLoader.getUIElements(name);

    if (elements.length === 0) {
      const workflow = await workflowLoader.getWorkflow(name);
      if (!workflow) {
        return res.status(404).json({
          success: false,
          error: 'Workflow not found',
        });
      }
    }

    res.json({
      success: true,
      count: elements.length,
      data: elements,
    });
  } catch (error) {
    logger.error('Failed to get UI elements', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get UI elements',
    });
  }
});

/**
 * GET /api/workflows/:name/glue42-interactions
 * Get all Glue42 interactions for a workflow
 */
router.get('/:name/glue42-interactions', async (req: Request, res: Response) => {
  try {
    const { name } = req.params;
    const interactions = await workflowLoader.getGlue42Interactions(name);

    if (interactions.length === 0) {
      const workflow = await workflowLoader.getWorkflow(name);
      if (!workflow) {
        return res.status(404).json({
          success: false,
          error: 'Workflow not found',
        });
      }
    }

    res.json({
      success: true,
      count: interactions.length,
      data: interactions,
    });
  } catch (error) {
    logger.error('Failed to get Glue42 interactions', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get Glue42 interactions',
    });
  }
});

/**
 * POST /api/workflows/reload
 * Reload all workflow definitions from disk
 */
router.post('/reload', async (req: Request, res: Response) => {
  try {
    const workflows = await workflowLoader.reload();

    res.json({
      success: true,
      message: `Reloaded ${workflows.length} workflows`,
      data: workflows.map((w) => w.name),
    });
  } catch (error) {
    logger.error('Failed to reload workflows', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to reload workflows',
    });
  }
});

export default router;
