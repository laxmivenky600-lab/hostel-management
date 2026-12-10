import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  exportStudentsWorkbook,
  importStudentsFromBuffer
} from '../services/excelService.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

router.use(requireAuth);

router.get('/students/export', async (_req, res, next) => {
  try {
    const workbook = await exportStudentsWorkbook();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="hostel-students.xlsx"'
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    next(error);
  }
});

router.post('/students/import', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError('Please choose an Excel (.xlsx) file to upload.', 400);
    }
    const result = await importStudentsFromBuffer(req.file.buffer);
    res.json({
      success: true,
      message: `Imported ${result.importedCount} of ${result.totalRows} student(s).${
        result.failedCount > 0 ? ` ${result.failedCount} row(s) skipped.` : ''
      }`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

export default router;
