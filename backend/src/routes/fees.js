import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { getTodayIsoDate } from '../utils/dateUtils.js';
import {
  adjustMonthlyFee,
  generateMissingMonthlyFees,
  listPendingFees
} from '../services/feeService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const {
      status = 'Unpaid',
      billingMonth = '',
      search = '',
      includeUpcoming = 'false'
    } = req.query;
    const fees = await listPendingFees({
      status,
      billingMonth,
      search,
      includeUpcoming: includeUpcoming === 'true'
    });
    res.json({ success: true, data: { fees } });
  } catch (error) {
    next(error);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const currentIstMonth = getTodayIsoDate().slice(0, 7);
    const requestedMonth = req.body?.billing_month || req.body?.billingMonth || null;
    if (requestedMonth && String(requestedMonth) > currentIstMonth) {
      throw new AppError(
        `Cannot generate future month fees (${requestedMonth}) ahead of current month (${currentIstMonth}).`,
        400
      );
    }
    const result = await generateMissingMonthlyFees(requestedMonth || currentIstMonth);
    res.json({
      success: true,
      message: `Checked ${result.studentsChecked} active students; created ${result.feesCreated} new monthly fee record(s).`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/adjust', async (req, res, next) => {
  try {
    const updated = await adjustMonthlyFee(
      Number(req.params.id),
      req.body || {},
      req.admin?.id
    );
    res.json({
      success: true,
      message: 'Fee record adjusted and change logged.',
      data: { fee: updated }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
