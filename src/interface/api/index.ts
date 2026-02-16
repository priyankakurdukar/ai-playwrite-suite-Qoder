import { Router } from 'express';
import scenariosRouter from './scenarios.routes';
import workflowsRouter from './workflows.routes';
import dataRouter from './data.routes';
import cucumberRouter from './cucumber.routes';

const router = Router();

// Mount route modules
router.use('/scenarios', scenariosRouter);
router.use('/workflows', workflowsRouter);
router.use('/data', dataRouter);
router.use('/cucumber', cucumberRouter);

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

export default router;
