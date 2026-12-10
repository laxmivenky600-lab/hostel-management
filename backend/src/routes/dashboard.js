import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getDashboardSummary } from '../services/dashboardService.js';

const router = Router();

router.get('/summary', requireAuth, async (_req, res, next) => {
  try {
    const summary = await getDashboardSummary();
    res.json({
      success: true,
      data: summary
    });
  } catch (error) {
    next(error);
  }
});

export default router;
