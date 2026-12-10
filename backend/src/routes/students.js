import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  createStudent,
  getStudentById,
  getStudentFeeHistory,
  listStudents,
  markStudentLeft,
  rejoinStudent,
  toggleStudentVoiceCall,
  toggleStudentWhatsapp,
  updateStudent
} from '../services/studentService.js';
import { generateFeesForStudentConnection } from '../services/feeService.js';

const router = Router();

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const { search = '', status = 'All', limit = null } = req.query;
    const students = await listStudents({ search, status, limit });
    res.json({ success: true, data: { students } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const student = await getStudentById(Number(req.params.id));
    res.json({ success: true, data: { student } });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/history', async (req, res, next) => {
  try {
    const history = await getStudentFeeHistory(Number(req.params.id));
    res.json({ success: true, data: history });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const student = await createStudent(
      req.body,
      async (connection, created) => {
        if (created.status === 'Active') {
          await generateFeesForStudentConnection(connection, created);
        }
      },
      req.admin?.id
    );
    res.status(201).json({
      success: true,
      message: 'Student added successfully and monthly fees initialized.',
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const student = await updateStudent(Number(req.params.id), req.body);
    res.json({
      success: true,
      message: 'Student updated successfully.',
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/leave', async (req, res, next) => {
  try {
    const student = await markStudentLeft(
      Number(req.params.id),
      {
        leaving_date: req.body?.leaving_date || req.body?.leavingDate || null,
        reason: req.body?.reason || null
      },
      req.admin?.id
    );
    res.json({
      success: true,
      message:
        'Student marked as Left. Future fees and reminders stopped; past records preserved.',
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/rejoin', async (req, res, next) => {
  try {
    const student = await rejoinStudent(
      Number(req.params.id),
      req.body || {},
      req.admin?.id,
      async (connection, updated) => {
        await generateFeesForStudentConnection(connection, updated);
      }
    );
    res.json({
      success: true,
      message:
        'Student reactivated and monthly fee cycle resumed from rejoining date.',
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/whatsapp', async (req, res, next) => {
  try {
    const student = await toggleStudentWhatsapp(
      Number(req.params.id),
      Boolean(req.body?.enabled)
    );
    res.json({
      success: true,
      message: `WhatsApp reminders ${student.whatsapp_reminder ? 'enabled' : 'disabled'}.`,
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/voice-call', async (req, res, next) => {
  try {
    const student = await toggleStudentVoiceCall(Number(req.params.id), {
      enabled: req.body?.enabled,
      consent: req.body?.consent
    });
    res.json({
      success: true,
      message: `Voice call reminders ${student.voice_call_reminder ? 'enabled' : 'disabled'}.`,
      data: { student }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
