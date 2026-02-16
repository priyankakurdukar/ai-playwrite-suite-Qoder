import { Router, Request, Response } from 'express';
import { referentialStore } from '../../data/referential-data';
import { mockDataGenerator } from '../../data/mock-generator';
import { logger } from '../../config/logger';
import { DataRequirement } from '../../agent/types';

const router = Router();

/**
 * GET /api/data/referential
 * List all referential data sets
 */
router.get('/referential', async (req: Request, res: Response) => {
  try {
    // Ensure data is loaded
    await referentialStore.loadAll();
    const dataSets = referentialStore.getAll();

    res.json({
      success: true,
      count: dataSets.length,
      data: dataSets.map((ds) => ({
        id: ds.id,
        name: ds.name,
        description: ds.description,
        category: ds.category,
        fieldCount: ds.fields.length,
        recordCount: ds.records.length,
        lastUpdated: ds.lastUpdated,
      })),
    });
  } catch (error) {
    logger.error('Failed to list referential data', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to list referential data',
    });
  }
});

/**
 * GET /api/data/referential/:id
 * Get a specific referential data set
 */
router.get('/referential/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await referentialStore.loadAll();
    const dataSet = referentialStore.getDataSet(id);

    if (!dataSet) {
      return res.status(404).json({
        success: false,
        error: 'Data set not found',
      });
    }

    res.json({
      success: true,
      data: dataSet,
    });
  } catch (error) {
    logger.error('Failed to get referential data', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get referential data',
    });
  }
});

/**
 * GET /api/data/referential/category/:category
 * Get referential data sets by category
 */
router.get('/referential/category/:category', async (req: Request, res: Response) => {
  try {
    const { category } = req.params;
    await referentialStore.loadAll();
    const dataSets = referentialStore.getByCategory(category);

    res.json({
      success: true,
      count: dataSets.length,
      data: dataSets,
    });
  } catch (error) {
    logger.error('Failed to get data by category', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to get data by category',
    });
  }
});

/**
 * POST /api/data/mock
 * Generate mock data based on requirements
 */
router.post('/mock', async (req: Request, res: Response) => {
  try {
    const { requirements, overrides } = req.body;

    if (!requirements || !Array.isArray(requirements)) {
      return res.status(400).json({
        success: false,
        error: 'requirements array is required',
      });
    }

    const mockData = mockDataGenerator.generate(requirements as DataRequirement[]);
    const finalData = overrides 
      ? mockDataGenerator.applyOverrides(mockData, overrides)
      : mockData;

    res.json({
      success: true,
      data: finalData,
    });
  } catch (error) {
    logger.error('Failed to generate mock data', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate mock data',
    });
  }
});

/**
 * GET /api/data/mock/instrument
 * Generate a mock instrument
 */
router.get('/mock/instrument', async (req: Request, res: Response) => {
  try {
    const instrument = mockDataGenerator.generateInstrument();

    res.json({
      success: true,
      data: instrument,
    });
  } catch (error) {
    logger.error('Failed to generate mock instrument', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate mock instrument',
    });
  }
});

/**
 * GET /api/data/mock/order
 * Generate a mock order
 */
router.get('/mock/order', async (req: Request, res: Response) => {
  try {
    const order = mockDataGenerator.generateOrder();

    res.json({
      success: true,
      data: order,
    });
  } catch (error) {
    logger.error('Failed to generate mock order', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate mock order',
    });
  }
});

/**
 * GET /api/data/mock/trade
 * Generate a mock trade
 */
router.get('/mock/trade', async (req: Request, res: Response) => {
  try {
    const trade = mockDataGenerator.generateTrade();

    res.json({
      success: true,
      data: trade,
    });
  } catch (error) {
    logger.error('Failed to generate mock trade', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate mock trade',
    });
  }
});

/**
 * GET /api/data/mock/holdings
 * Generate mock portfolio holdings
 */
router.get('/mock/holdings', async (req: Request, res: Response) => {
  try {
    const count = parseInt(req.query.count as string, 10) || 5;
    const holdings = mockDataGenerator.generateHoldings(count);

    res.json({
      success: true,
      count: holdings.length,
      data: holdings,
    });
  } catch (error) {
    logger.error('Failed to generate mock holdings', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to generate mock holdings',
    });
  }
});

/**
 * POST /api/data/referential/reload
 * Reload all referential data from disk
 */
router.post('/referential/reload', async (req: Request, res: Response) => {
  try {
    await referentialStore.loadAll();
    const dataSets = referentialStore.getAll();

    res.json({
      success: true,
      message: `Reloaded ${dataSets.length} data sets`,
      data: dataSets.map((ds) => ds.name),
    });
  } catch (error) {
    logger.error('Failed to reload referential data', { error });
    res.status(500).json({
      success: false,
      error: 'Failed to reload referential data',
    });
  }
});

export default router;
