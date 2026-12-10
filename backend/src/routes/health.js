import { Router } from 'express';
import { testConnection } from '../config/db.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    await testConnection();
    res.json({
      success: true,
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      status: 'degraded',
      database: 'disconnected',
      message: error.message
    });
  }
});

export default router;
