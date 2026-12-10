import { Router } from 'express';
import fs from 'node:fs';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';
import {
  createSignedMediaToken,
  deleteVoiceRecording,
  getEligibleFeesForVoiceCalls,
  getVoiceAudioFileInfo,
  getVoiceProviderStatus,
  getVoiceSettings,
  handleExotelStatusWebhook,
  listVoiceCallLogs,
  MAX_VOICE_FILE_BYTES,
  placeVoiceCallForFee,
  runDueVoiceCallsJob,
  saveVoiceRecording,
  testExotelConnection,
  triggerTestVoiceCall,
  updateVoiceCallsEnabled,
  verifySignedMediaToken
} from '../services/voiceService.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VOICE_FILE_BYTES }
});

function streamAudioFile(req, res, { filePath, mimeType }) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Content-Type', mimeType || 'audio/webm');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-store');

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      return res.status(416).end();
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : fileSize - 1;
    if (start >= fileSize || end >= fileSize || start > end) {
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', end - start + 1);
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.setHeader('Content-Length', fileSize);
  return fs.createReadStream(filePath).pipe(res);
}

// Signed provider endpoints (never expose raw storage publicly without valid HMAC signature)
router.get('/provider/exoml', async (req, res, next) => {
  try {
    const { exp, sig } = req.query;
    if (!verifySignedMediaToken('exoml', exp, sig)) {
      return res.status(403).type('text/plain').send('Forbidden');
    }

    const baseUrl = env.voice.publicBaseUrl.trim().replace(/\/+$/, '');
    const mediaToken = createSignedMediaToken('media', 600);
    const mediaUrl = `${baseUrl}/api/voice-reminders/provider/media?exp=${mediaToken.exp}&sig=${encodeURIComponent(mediaToken.sig)}`;

    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Play>${mediaUrl}</Play>\n</Response>`
    );
  } catch (error) {
    next(error);
  }
});

router.get('/provider/media', async (req, res, next) => {
  try {
    const { exp, sig } = req.query;
    if (!verifySignedMediaToken('media', exp, sig)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    const fileInfo = await getVoiceAudioFileInfo({ preferTelephony: true });
    return streamAudioFile(req, res, fileInfo);
  } catch (error) {
    next(error);
  }
});

router.post('/provider/exotel-status', async (req, res, next) => {
  try {
    const { logId, exp, sig } = req.query;
    if (!logId || !verifySignedMediaToken(`status:${logId}`, exp, sig)) {
      return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    await handleExotelStatusWebhook({
      logId: Number(logId),
      callStatus: req.body?.Status || req.body?.CallStatus,
      duration: req.body?.ConversationDuration || req.body?.Duration,
      callSid: req.body?.CallSid
    });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

// All admin endpoints below strictly require admin authentication
router.use(requireAuth);

router.get('/settings', async (_req, res, next) => {
  try {
    const [settings, provider, eligibleFees, logs] = await Promise.all([
      getVoiceSettings(),
      Promise.resolve(getVoiceProviderStatus()),
      getEligibleFeesForVoiceCalls(),
      listVoiceCallLogs(50)
    ]);

    res.json({
      success: true,
      data: {
        settings,
        provider,
        eligibleFees,
        logs
      }
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/settings/toggle', async (req, res, next) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const settings = await updateVoiceCallsEnabled(enabled, req.admin?.id);
    res.json({
      success: true,
      message: `Automated voice reminder calls ${settings.voice_calls_enabled ? 'enabled' : 'disabled'}.`,
      data: { settings }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/recording', upload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) {
      throw new AppError('Please record or upload an audio file.', 400);
    }
    const settings = await saveVoiceRecording(
      req.file,
      req.body?.duration_seconds,
      req.admin?.id
    );
    res.status(201).json({
      success: true,
      message: 'Voice reminder recording saved securely.',
      data: { settings }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/recording/audio', async (req, res, next) => {
  try {
    const fileInfo = await getVoiceAudioFileInfo({ preferTelephony: false });
    return streamAudioFile(req, res, fileInfo);
  } catch (error) {
    next(error);
  }
});

router.delete('/recording', async (req, res, next) => {
  try {
    const settings = await deleteVoiceRecording(req.admin?.id);
    res.json({
      success: true,
      message: 'Saved voice recording deleted.',
      data: { settings }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/test-connection', async (_req, res, next) => {
  try {
    const result = await testExotelConnection();
    res.status(result.ok ? 200 : 400).json({
      success: result.ok,
      message: result.message,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.post('/test-call', async (req, res, next) => {
  try {
    const result = await triggerTestVoiceCall(
      req.body?.mobile_number ?? req.body?.mobileNumber ?? ''
    );
    res.json({
      success: true,
      message: result.message,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.post('/call/:feeId', async (req, res, next) => {
  try {
    const result = await placeVoiceCallForFee(Number(req.params.feeId), {
      reminderType: 'Manual',
      ignoreGlobalToggle: false
    });
    res.json({
      success: true,
      message:
        result.mode === 'mock'
          ? 'Mock voice reminder call simulated successfully.'
          : 'Voice reminder call queued via Exotel.',
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.post('/run-due', async (_req, res, next) => {
  try {
    const result = await runDueVoiceCallsJob();
    res.json({
      success: true,
      message: result.message,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

export default router;
