import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  exportMonthWisePaymentsWorkbook,
  exportReportsWorkbook,
  getReportsSummary
} from '../services/reportService.js';

const router = Router();
router.use(requireAuth);

router.get('/summary', async (req, res, next) => {
  try {
    const month = String(req.query.month || '').trim();
    const summary = await getReportsSummary({ month });
    res.json({ success: true, data: summary });
  } catch (error) {
    next(error);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const month = String(req.query.month || '').trim();
    const workbook = await exportReportsWorkbook({ month });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="hostel-report-${month || 'all'}.xlsx"`
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    next(error);
  }
});

router.get('/export-payments', async (req, res, next) => {
  try {
    const month = String(req.query.month || '').trim();
    const workbook = await exportMonthWisePaymentsWorkbook(month);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="hostel-payments-${month}.xlsx"`
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    next(error);
  }
});

export default router;
