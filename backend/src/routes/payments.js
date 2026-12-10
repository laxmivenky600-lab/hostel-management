import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listRecentPayments, recordPayment } from '../services/paymentService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const payments = await listRecentPayments({
      limit: req.query.limit,
      studentId: req.query.studentId
    });
    res.json({ success: true, data: { payments } });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const result = await recordPayment(req.body || {}, req.admin?.id);
    res.status(201).json({
      success: true,
      message: `Payment of ₹${result.payment.amount} saved successfully.`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

export default router;
