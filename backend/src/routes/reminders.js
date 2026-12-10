import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  getEligibleUnpaidFeesForReminders,
  getWhatsappConfigStatus,
  listReminderLogs,
  runDueRemindersJob,
  sendReminderForFee
} from '../services/whatsappService.js';

const router = Router();
router.use(requireAuth);

router.get('/status', async (_req, res, next) => {
  try {
    const [config, eligible, logs] = await Promise.all([
      Promise.resolve(getWhatsappConfigStatus()),
      getEligibleUnpaidFeesForReminders(),
      listReminderLogs(50)
    ]);

    res.json({
      success: true,
      data: {
        config,
        eligibleFees: eligible,
        logs
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/send/:feeId', async (req, res, next) => {
  try {
    const result = await sendReminderForFee(Number(req.params.feeId), {
      reminderType: 'Manual'
    });
    res.json({
      success: true,
      message: 'WhatsApp reminder sent successfully.',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.post('/run-due', async (_req, res, next) => {
  try {
    const result = await runDueRemindersJob();
    res.status(result.configured ? 200 : 503).json({
      success: result.configured,
      message: result.message,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

export default router;
