import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { formatBillingMonthLabel, getTodayIsoDate } from '../utils/dateUtils.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const VOICE_STORAGE_DIR = path.resolve(__dirname, '../../storage/voice');
export const MAX_VOICE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const MIME_TO_EXT = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'audio/x-wav': 'wav',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac'
};

export function normalizeAudioMime(mimeType) {
  return String(mimeType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function validateAudioUpload(file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('Recorded audio file is empty.', 400);
  }
  if (file.buffer.length > MAX_VOICE_FILE_BYTES) {
    throw new AppError('Audio file is too large. Maximum allowed size is 10 MB.', 400);
  }

  const baseMime = normalizeAudioMime(file.mimetype);
  const ext = MIME_TO_EXT[baseMime];
  if (!ext) {
    throw new AppError(
      `Unsupported audio format "${file.mimetype}". Allowed: WebM, OGG, MP3, WAV, M4A.`,
      400
    );
  }

  // Basic magic-byte check for common audio containers
  const buf = file.buffer;
  const headerAscii = buf.subarray(0, 12).toString('ascii');
  const isWebm = buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  const isOgg = headerAscii.startsWith('OggS');
  const isWav = headerAscii.startsWith('RIFF');
  const isMp3 =
    headerAscii.startsWith('ID3') ||
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  const isMp4 = buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  const isAacAdts = buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0;

  const validHeader = isWebm || isOgg || isWav || isMp3 || isMp4 || isAacAdts;
  if (!validHeader) {
    throw new AppError('Uploaded file does not appear to be valid audio data.', 400);
  }

  return { baseMime, ext };
}

export function isExotelConfigured() {
  return Boolean(
    env.voice.exotelSid.trim() &&
      env.voice.exotelApiKey.trim() &&
      env.voice.exotelApiToken.trim() &&
      env.voice.exotelCallerId.trim()
  );
}

export function isLiveVoiceMode() {
  return env.voice.providerMode === 'exotel' && env.voice.liveEnabled === true;
}

export function getVoiceProviderStatus() {
  const mode = env.voice.providerMode === 'exotel' ? 'exotel' : 'mock';
  const liveEnabled = Boolean(env.voice.liveEnabled);
  const liveActive = isLiveVoiceMode();
  const verifiedDigits = String(env.voice.adminVerifiedPhone || '').replace(/\D/g, '');
  const maskedAdminPhone =
    verifiedDigits.length >= 4
      ? `${'*'.repeat(Math.max(4, verifiedDigits.length - 4))}${verifiedDigits.slice(-4)}`
      : null;

  return {
    providerMode: mode,
    liveEnabled,
    isLiveActive: liveActive,
    providerName: liveActive
      ? 'Exotel (India — LIVE MODE)'
      : mode === 'exotel'
      ? 'Exotel Configured (Safe Mock Mode — VOICE_LIVE_ENABLED=false)'
      : 'Mock Mode (Development Safe)',
    configured: liveActive ? isExotelConfigured() : true,
    exotelConfigured: isExotelConfigured(),
    hasPublicBaseUrl: Boolean(env.voice.publicBaseUrl.trim() || env.voice.exotelAppUrl.trim()),
    hasAdminVerifiedPhone: verifiedDigits.length >= 10,
    maskedAdminPhone,
    maxRetries: env.voice.maxRetries,
    missingCredentials: [
      !env.voice.exotelSid.trim() && 'EXOTEL_SID',
      !env.voice.exotelApiKey.trim() && 'EXOTEL_API_KEY',
      !env.voice.exotelApiToken.trim() && 'EXOTEL_API_TOKEN',
      !env.voice.exotelCallerId.trim() && 'EXOTEL_CALLER_ID'
    ].filter(Boolean)
  };
}

/**
 * Verifies Exotel credentials using Exotel's read-only IncomingPhoneNumbers API.
 * Never places calls, incurs charges, or logs API secrets.
 */
export async function testExotelConnection() {
  const status = getVoiceProviderStatus();
  if (!isExotelConfigured()) {
    return {
      ok: false,
      configured: false,
      providerMode: status.providerMode,
      liveEnabled: status.liveEnabled,
      missingCredentials: status.missingCredentials,
      message: `Missing Exotel credentials in backend/.env: ${status.missingCredentials.join(', ')}.`
    };
  }

  const { exotelSubdomain, exotelSid, exotelApiKey, exotelApiToken, exotelCallerId } =
    env.voice;
  const endpoint = `https://${exotelSubdomain}/v1/Accounts/${encodeURIComponent(exotelSid)}/IncomingPhoneNumbers.json`;
  const auth = Buffer.from(`${exotelApiKey}:${exotelApiToken}`).toString('base64');

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(8000)
    });

    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiErr =
        json?.RestException?.Message ||
        json?.message ||
        `Exotel authentication failed (HTTP ${response.status})`;
      return {
        ok: false,
        configured: true,
        providerMode: status.providerMode,
        liveEnabled: status.liveEnabled,
        message: apiErr
      };
    }

    const numbers = Array.isArray(json?.IncomingPhoneNumbers)
      ? json.IncomingPhoneNumbers
      : [];
    const normalizedCaller = String(exotelCallerId).replace(/\D/g, '').slice(-10);
    const callerIdVerified =
      numbers.length === 0 ||
      numbers.some((item) =>
        String(item?.PhoneNumber || item?.FriendlyName || '')
          .replace(/\D/g, '')
          .endsWith(normalizedCaller)
      );

    return {
      ok: true,
      configured: true,
      callerIdVerified,
      providerMode: status.providerMode,
      liveEnabled: status.liveEnabled,
      message: callerIdVerified
        ? 'Exotel credentials verified successfully (zero calls placed).'
        : 'Exotel credentials verified, but EXOTEL_CALLER_ID did not match an ExoPhone on this account.'
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      providerMode: status.providerMode,
      liveEnabled: status.liveEnabled,
      message: `Could not reach Exotel API: ${err.message}`
    };
  }
}

export function assertVerifiedAdminPhone(
  requestedPhone,
  configuredVerifiedPhone = env.voice.adminVerifiedPhone
) {
  const verified = formatExotelPhone(configuredVerifiedPhone);
  if (!verified || verified.replace(/\D/g, '').length < 10) {
    throw new AppError(
      'Admin verified phone number is not configured. Set ADMIN_VERIFIED_PHONE in backend/.env.',
      400
    );
  }

  if (requestedPhone !== undefined && String(requestedPhone).trim() !== '') {
    const candidate = formatExotelPhone(requestedPhone);
    if (candidate !== verified) {
      throw new AppError(
        'Test calls are restricted strictly to the admin verified phone number in ADMIN_VERIFIED_PHONE.',
        403
      );
    }
  }

  return verified;
}

/**
 * Formats Indian phone numbers for Exotel (10-digit Indian mobile or 0-prefixed local).
 */
export function formatExotelPhone(mobile) {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return `0${digits.slice(2)}`;
  }
  if (digits.length === 10) {
    return `0${digits}`;
  }
  return digits;
}

export function createSignedMediaToken(purpose, ttlSeconds = 600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${purpose}:${exp}`;
  const sig = crypto
    .createHmac('sha256', env.jwtSecret)
    .update(payload)
    .digest('base64url');
  return { exp, sig };
}

export function verifySignedMediaToken(purpose, exp, sig) {
  const numericExp = Number(exp);
  if (!Number.isFinite(numericExp) || numericExp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`${purpose}:${numericExp}`)
    .digest('base64url');
  if (typeof sig !== 'string' || sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

async function ensureStorageDir() {
  await fs.mkdir(VOICE_STORAGE_DIR, { recursive: true });
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore missing file on cleanup
  }
}

async function tryTranscodeForTelephony(sourcePath, baseName) {
  const mp3Path = path.join(VOICE_STORAGE_DIR, `${baseName}.mp3`);
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      sourcePath,
      '-ac',
      '1',
      '-ar',
      '8000',
      '-b:a',
      '32k',
      mp3Path
    ]);
    return { playbackFormat: 'mp3', playbackPath: mp3Path };
  } catch {
    await safeUnlink(mp3Path);
    return null;
  }
}

export async function getVoiceSettings() {
  await pool.query(
    `INSERT IGNORE INTO voice_settings (id, voice_calls_enabled, recording_status)
     VALUES (1, 0, 'Not Recorded')`
  );
  const [rows] = await pool.query('SELECT * FROM voice_settings WHERE id = 1 LIMIT 1');
  const row = rows[0];
  return {
    voice_calls_enabled: Boolean(row.voice_calls_enabled),
    recording_status: row.recording_status,
    file_name: row.file_name,
    mime_type: row.mime_type,
    file_size_bytes: row.file_size_bytes,
    duration_seconds: row.duration_seconds !== null ? Number(row.duration_seconds) : null,
    playback_format: row.playback_format,
    max_retries: Number(row.max_retries ?? env.voice.maxRetries),
    last_call_status: row.last_call_status,
    last_call_at: row.last_call_at,
    last_call_error: row.last_call_error,
    updated_at: row.updated_at
  };
}

export async function getVoiceAudioFileInfo({ preferTelephony = false } = {}) {
  const [rows] = await pool.query('SELECT * FROM voice_settings WHERE id = 1 LIMIT 1');
  const row = rows[0];
  if (!row || row.recording_status !== 'Saved' || !row.storage_path) {
    throw new AppError('No voice recording has been saved yet.', 404);
  }

  if (
    preferTelephony &&
    row.playback_storage_path &&
    fsSync.existsSync(row.playback_storage_path)
  ) {
    return {
      filePath: row.playback_storage_path,
      mimeType: row.playback_format === 'mp3' ? 'audio/mpeg' : row.mime_type
    };
  }

  if (!fsSync.existsSync(row.storage_path)) {
    throw new AppError('Saved recording file is missing from disk. Please re-record.', 404);
  }

  return {
    filePath: row.storage_path,
    mimeType: row.mime_type || 'audio/webm'
  };
}

export async function saveVoiceRecording(file, durationSeconds = null, adminId = null) {
  const { baseMime, ext } = validateAudioUpload(file);
  await ensureStorageDir();

  const [existingRows] = await pool.query(
    'SELECT storage_path, playback_storage_path FROM voice_settings WHERE id = 1 LIMIT 1'
  );
  const oldPaths = existingRows[0] || {};

  const stamp = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const fileName = `voice-reminder-${stamp}.${ext}`;
  const fullPath = path.join(VOICE_STORAGE_DIR, fileName);

  await fs.writeFile(fullPath, file.buffer);

  // Convert WebM/OGG to telephony-ready MP3 if ffmpeg is installed; otherwise keep original
  let playbackFormat = ext;
  let playbackStoragePath = fullPath;
  if (ext !== 'mp3' && ext !== 'wav') {
    const converted = await tryTranscodeForTelephony(fullPath, `voice-reminder-${stamp}`);
    if (converted) {
      playbackFormat = converted.playbackFormat;
      playbackStoragePath = converted.playbackPath;
    }
  }

  const parsedDuration =
    durationSeconds !== null && durationSeconds !== undefined && Number.isFinite(Number(durationSeconds))
      ? Math.max(0, Math.round(Number(durationSeconds) * 100) / 100)
      : null;

  await pool.query(
    `INSERT INTO voice_settings (
       id, recording_status, file_name, storage_path, mime_type,
       file_size_bytes, duration_seconds, playback_format, playback_storage_path, updated_by
     ) VALUES (1, 'Saved', ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       recording_status = 'Saved',
       file_name = VALUES(file_name),
       storage_path = VALUES(storage_path),
       mime_type = VALUES(mime_type),
       file_size_bytes = VALUES(file_size_bytes),
       duration_seconds = VALUES(duration_seconds),
       playback_format = VALUES(playback_format),
       playback_storage_path = VALUES(playback_storage_path),
       updated_by = VALUES(updated_by)`,
    [
      fileName,
      fullPath,
      baseMime,
      file.buffer.length,
      parsedDuration,
      playbackFormat,
      playbackStoragePath,
      adminId
    ]
  );

  if (oldPaths.storage_path && oldPaths.storage_path !== fullPath) {
    await safeUnlink(oldPaths.storage_path);
  }
  if (
    oldPaths.playback_storage_path &&
    oldPaths.playback_storage_path !== oldPaths.storage_path &&
    oldPaths.playback_storage_path !== playbackStoragePath
  ) {
    await safeUnlink(oldPaths.playback_storage_path);
  }

  return getVoiceSettings();
}

export async function deleteVoiceRecording(adminId = null) {
  const [rows] = await pool.query(
    'SELECT storage_path, playback_storage_path FROM voice_settings WHERE id = 1 LIMIT 1'
  );
  const existing = rows[0];

  await pool.query(
    `UPDATE voice_settings
     SET recording_status = 'Not Recorded',
         voice_calls_enabled = 0,
         file_name = NULL,
         storage_path = NULL,
         mime_type = NULL,
         file_size_bytes = NULL,
         duration_seconds = NULL,
         playback_format = NULL,
         playback_storage_path = NULL,
         updated_by = ?
     WHERE id = 1`,
    [adminId]
  );

  if (existing) {
    await safeUnlink(existing.storage_path);
    if (existing.playback_storage_path !== existing.storage_path) {
      await safeUnlink(existing.playback_storage_path);
    }
  }

  return getVoiceSettings();
}

export async function updateVoiceCallsEnabled(enabled, adminId = null) {
  const settings = await getVoiceSettings();
  if (enabled && settings.recording_status !== 'Saved') {
    throw new AppError(
      'Please record and save a voice message before enabling automated voice calls.',
      400
    );
  }

  await pool.query(
    `UPDATE voice_settings SET voice_calls_enabled = ?, updated_by = ? WHERE id = 1`,
    [enabled ? 1 : 0, adminId]
  );

  return getVoiceSettings();
}

/**
 * Pure eligibility + duplicate/retry guard for automated voice calls.
 */
export function evaluateVoiceCallEligibility({
  voiceCallsEnabled,
  recordingStatus,
  student,
  fee,
  todayLogs = [],
  maxRetries = 2
}) {
  if (!voiceCallsEnabled) {
    return { eligible: false, reason: 'Automated voice calls are disabled in Settings.' };
  }
  if (recordingStatus !== 'Saved') {
    return { eligible: false, reason: 'No saved voice recording found.' };
  }
  if (student.status && student.status !== 'Active') {
    return { eligible: false, reason: 'Student is inactive (Left). Voice calls are stopped.' };
  }
  if (!student.voice_call_reminder) {
    return { eligible: false, reason: 'Voice call reminders are OFF for this student.' };
  }
  if (!student.voice_call_consent) {
    return { eligible: false, reason: 'Student voice call consent/DND clearance is OFF.' };
  }
  if (!fee || fee.payment_status === 'Paid' || Number(fee.outstanding_balance) <= 0) {
    return { eligible: false, reason: 'Outstanding balance is zero for this month.' };
  }

  const alreadySucceeded = todayLogs.some((log) =>
    ['Completed', 'Sent', 'Queued', 'Ringing'].includes(log.status)
  );
  if (alreadySucceeded) {
    return {
      eligible: false,
      reason: 'A voice reminder call was already placed/completed for this fee today.'
    };
  }

  const retryAttemptsToday = todayLogs.filter((log) =>
    ['Failed', 'No Answer', 'Busy'].includes(log.status)
  ).length;
  if (retryAttemptsToday > maxRetries) {
    return {
      eligible: false,
      reason: `Maximum retry limit (${maxRetries}) reached for today.`
    };
  }

  return { eligible: true, retryCount: retryAttemptsToday };
}

export async function getEligibleFeesForVoiceCalls() {
  const today = getTodayIsoDate();
  const [rows] = await pool.query(
    `SELECT
       mf.*,
       s.student_code,
       s.full_name,
       s.mobile_number,
       s.room_number,
       s.voice_call_reminder,
       s.voice_call_consent,
       s.status AS student_status,
       EXISTS(
         SELECT 1 FROM reminder_logs rl
         WHERE rl.monthly_fee_id = mf.id
           AND rl.channel = 'voice'
           AND rl.reminder_date = ?
           AND rl.status IN ('Completed', 'Sent', 'Queued', 'Ringing')
       ) AS already_called_today,
       (
         SELECT COUNT(*) FROM reminder_logs rl
         WHERE rl.monthly_fee_id = mf.id
           AND rl.channel = 'voice'
           AND rl.reminder_date = ?
           AND rl.status IN ('Failed', 'No Answer', 'Busy')
       ) AS failed_attempts_today
     FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     WHERE mf.payment_status IN ('Pending', 'Partially Paid')
       AND mf.outstanding_balance > 0
       AND s.status = 'Active'
       AND s.voice_call_reminder = 1
       AND s.voice_call_consent = 1
       AND mf.due_date <= ?
     ORDER BY mf.due_date ASC, s.full_name ASC`,
    [today, today, today]
  );
  return rows;
}

async function placeExotelOutboundCall({ toMobile, logId }) {
  if (!isLiveVoiceMode()) {
    throw new AppError(
      'Live Exotel calling is disabled (set VOICE_PROVIDER_MODE=exotel and VOICE_LIVE_ENABLED=true in backend/.env to enable).',
      403
    );
  }

  const { exotelSubdomain, exotelSid, exotelApiKey, exotelApiToken, exotelCallerId, exotelAppUrl, publicBaseUrl } =
    env.voice;

  if (!isExotelConfigured()) {
    throw new AppError(
      'Exotel credentials are not configured in backend/.env.',
      503
    );
  }

  const baseUrl = publicBaseUrl.trim().replace(/\/+$/, '');
  if (!exotelAppUrl.trim() && !baseUrl) {
    throw new AppError(
      'Set VOICE_PUBLIC_BASE_URL (or EXOTEL_APP_URL) in backend/.env so Exotel can stream your saved recording.',
      503
    );
  }

  const flowToken = createSignedMediaToken('exoml', 600);
  const statusToken = createSignedMediaToken(`status:${logId}`, 3600);

  const flowUrl =
    exotelAppUrl.trim() ||
    `${baseUrl}/api/voice-reminders/provider/exoml?exp=${flowToken.exp}&sig=${encodeURIComponent(flowToken.sig)}`;
  const statusCallbackUrl = baseUrl
    ? `${baseUrl}/api/voice-reminders/provider/exotel-status?logId=${logId}&exp=${statusToken.exp}&sig=${encodeURIComponent(statusToken.sig)}`
    : '';

  const endpoint = `https://${exotelSubdomain}/v1/Accounts/${encodeURIComponent(exotelSid)}/Calls/connect.json`;
  const auth = Buffer.from(`${exotelApiKey}:${exotelApiToken}`).toString('base64');

  const form = new URLSearchParams({
    From: formatExotelPhone(toMobile),
    CallerId: exotelCallerId,
    Url: flowUrl,
    CallType: 'trans'
  });
  if (statusCallbackUrl) {
    form.set('StatusCallback', statusCallbackUrl);
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= 1; attempt += 1) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString()
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = json?.RestException?.Message || json?.message || `Exotel error (${response.status})`;
        throw new Error(msg);
      }
      return {
        callSid: json?.Call?.Sid || null,
        status: 'Queued'
      };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr;
}

async function updateLastCallStatus(statusText, errorText = null) {
  await pool.query(
    `UPDATE voice_settings
     SET last_call_status = ?, last_call_at = NOW(), last_call_error = ?
     WHERE id = 1`,
    [statusText, errorText ? String(errorText).slice(0, 500) : null]
  );
}

export async function triggerTestVoiceCall(
  mobileInput = '',
  { verifiedPhoneOverride = null } = {}
) {
  const recipient = assertVerifiedAdminPhone(
    mobileInput,
    verifiedPhoneOverride ?? env.voice.adminVerifiedPhone
  );

  const settings = await getVoiceSettings();
  if (settings.recording_status !== 'Saved') {
    throw new AppError('Please record and save a voice message first.', 400);
  }

  const today = getTodayIsoDate();
  const providerStatus = getVoiceProviderStatus();
  const preview = `[Test Voice Call] Play saved recording (${settings.file_name})`;

  // Duplicate test call cooldown (60 seconds)
  const [recentTest] = await pool.query(
    `SELECT id FROM reminder_logs
     WHERE channel = 'voice' AND reminder_type = 'Test' AND recipient_mobile = ?
       AND status IN ('Completed', 'Queued', 'Ringing')
       AND sent_at >= (NOW() - INTERVAL 60 SECOND)
     LIMIT 1`,
    [recipient]
  );
  if (recentTest.length > 0) {
    throw new AppError(
      'A test call to your verified number was just placed. Please wait 60 seconds before trying again.',
      409
    );
  }

  if (!isLiveVoiceMode()) {
    const mockSid = `MOCK_TEST_${Date.now()}`;
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, provider_message_id,
         call_duration_seconds, reminder_date
       ) VALUES ('voice', NULL, NULL, ?, 'Test', 'common_voice_recording', ?, 'Completed', ?, ?, ?)`,
      [
        recipient,
        `[MOCK CALL] ${preview}`,
        mockSid,
        Math.round(settings.duration_seconds || 10),
        today
      ]
    );
    await updateLastCallStatus('Completed (Mock Test)');
    return {
      mode: 'mock',
      status: 'Completed',
      providerCallId: mockSid,
      recipient,
      message: `Mock test call simulated to admin verified number (${providerStatus.maskedAdminPhone || recipient}). No real call or charge occurred.`
    };
  }

  if (!isExotelConfigured()) {
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, error_message, reminder_date
       ) VALUES ('voice', NULL, NULL, ?, 'Test', 'common_voice_recording', ?, 'Not Configured', ?, ?)`,
      [
        recipient,
        preview,
        `Missing Exotel credentials: ${providerStatus.missingCredentials.join(', ')}`,
        today
      ]
    );
    await updateLastCallStatus('Not Configured', 'Missing Exotel credentials');
    throw new AppError(
      `Exotel credentials are missing (${providerStatus.missingCredentials.join(', ')}). Update backend/.env or keep Mock Mode enabled.`,
      503
    );
  }

  const [insertRes] = await pool.query(
    `INSERT INTO reminder_logs (
       channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
       template_name, message_preview, status, reminder_date
     ) VALUES ('voice', NULL, NULL, ?, 'Test', 'common_voice_recording', ?, 'Queued', ?)`,
    [recipient, preview, today]
  );

  try {
    const res = await placeExotelOutboundCall({ toMobile: recipient, logId: insertRes.insertId });
    await pool.query(
      `UPDATE reminder_logs SET provider_message_id = ?, status = ? WHERE id = ?`,
      [res.callSid, res.status, insertRes.insertId]
    );
    await updateLastCallStatus('Queued (Test Call)');
    return {
      mode: 'exotel',
      status: res.status,
      providerCallId: res.callSid,
      recipient,
      message: `Test voice call queued via Exotel to ${recipient}.`
    };
  } catch (err) {
    await pool.query(
      `UPDATE reminder_logs SET status = 'Failed', error_message = ? WHERE id = ?`,
      [err.message, insertRes.insertId]
    );
    await updateLastCallStatus('Failed', err.message);
    throw new AppError(`Exotel test call failed: ${err.message}`, 502);
  }
}

export async function placeVoiceCallForFee(feeId, { reminderType = 'Manual', ignoreGlobalToggle = false } = {}) {
  const today = getTodayIsoDate();
  const settings = await getVoiceSettings();

  const [rows] = await pool.query(
    `SELECT
       mf.*,
       s.full_name,
       s.mobile_number,
       s.status,
       s.voice_call_reminder,
       s.voice_call_consent
     FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     WHERE mf.id = ? LIMIT 1`,
    [feeId]
  );

  if (rows.length === 0) {
    throw new AppError('Monthly fee record not found.', 404);
  }

  const row = rows[0];
  const [todayLogs] = await pool.query(
    `SELECT id, status, retry_count
     FROM reminder_logs
     WHERE channel = 'voice' AND monthly_fee_id = ? AND reminder_date = ?`,
    [row.id, today]
  );

  const check = evaluateVoiceCallEligibility({
    voiceCallsEnabled: ignoreGlobalToggle ? true : settings.voice_calls_enabled,
    recordingStatus: settings.recording_status,
    student: row,
    fee: row,
    todayLogs,
    maxRetries: settings.max_retries
  });

  if (!check.eligible) {
    throw new AppError(check.reason, 400);
  }

  const recipient = formatExotelPhone(row.mobile_number);
  const monthLabel = formatBillingMonthLabel(row.billing_month);
  const preview = `Voice call reminder for ${row.full_name} (${monthLabel}, balance ₹${Number(row.outstanding_balance).toLocaleString('en-IN')})`;
  const providerStatus = getVoiceProviderStatus();

  if (!isLiveVoiceMode()) {
    const mockSid = `MOCK_CALL_${row.id}_${Date.now()}`;
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, provider_message_id,
         retry_count, call_duration_seconds, reminder_date
       ) VALUES ('voice', ?, ?, ?, ?, 'common_voice_recording', ?, 'Completed', ?, ?, ?, ?)`,
      [
        row.student_id,
        row.id,
        recipient,
        reminderType,
        `[MOCK CALL] ${preview}`,
        mockSid,
        check.retryCount,
        Math.round(settings.duration_seconds || 12),
        today
      ]
    );
    await updateLastCallStatus('Completed (Mock)');
    return {
      mode: 'mock',
      status: 'Completed',
      providerCallId: mockSid,
      recipient
    };
  }

  if (!isExotelConfigured()) {
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, error_message, retry_count, reminder_date
       ) VALUES ('voice', ?, ?, ?, ?, 'common_voice_recording', ?, 'Not Configured', ?, ?, ?)`,
      [
        row.student_id,
        row.id,
        recipient,
        reminderType,
        preview,
        `Missing Exotel credentials: ${providerStatus.missingCredentials.join(', ')}`,
        check.retryCount,
        today
      ]
    );
    await updateLastCallStatus('Not Configured', 'Missing Exotel credentials');
    throw new AppError('Exotel credentials are not configured in backend/.env.', 503);
  }

  const [insertRes] = await pool.query(
    `INSERT INTO reminder_logs (
       channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
       template_name, message_preview, status, retry_count, reminder_date
     ) VALUES ('voice', ?, ?, ?, ?, 'common_voice_recording', ?, 'Queued', ?, ?)`,
    [
      row.student_id,
      row.id,
      recipient,
      reminderType,
      preview,
      check.retryCount,
      today
    ]
  );

  try {
    const res = await placeExotelOutboundCall({ toMobile: row.mobile_number, logId: insertRes.insertId });
    await pool.query(
      `UPDATE reminder_logs SET provider_message_id = ?, status = ? WHERE id = ?`,
      [res.callSid, res.status, insertRes.insertId]
    );
    await updateLastCallStatus('Queued');
    return {
      mode: 'exotel',
      status: res.status,
      providerCallId: res.callSid,
      recipient
    };
  } catch (err) {
    await pool.query(
      `UPDATE reminder_logs SET status = 'Failed', error_message = ? WHERE id = ?`,
      [err.message, insertRes.insertId]
    );
    await updateLastCallStatus('Failed', err.message);
    throw new AppError(`Exotel call failed: ${err.message}`, 502);
  }
}

export async function runDueVoiceCallsJob() {
  const settings = await getVoiceSettings();
  if (!settings.voice_calls_enabled) {
    return {
      enabled: false,
      eligibleCount: 0,
      calledCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message: 'Automated voice calls are disabled in Settings → Voice Reminder.'
    };
  }
  if (settings.recording_status !== 'Saved') {
    return {
      enabled: true,
      eligibleCount: 0,
      calledCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message: 'No voice recording saved yet. Please record and save an audio message first.'
    };
  }

  const providerStatus = getVoiceProviderStatus();
  if (isLiveVoiceMode() && !isExotelConfigured()) {
    return {
      enabled: true,
      configured: false,
      eligibleCount: 0,
      calledCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message: `Exotel credentials missing (${providerStatus.missingCredentials.join(', ')}). No calls were placed.`
    };
  }

  const today = getTodayIsoDate();
  const eligible = await getEligibleFeesForVoiceCalls();
  let calledCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const fee of eligible) {
    if (fee.already_called_today || Number(fee.failed_attempts_today) > settings.max_retries) {
      skippedCount += 1;
      continue;
    }

    const reminderType = fee.due_date === today ? 'Due Today' : 'Overdue';
    try {
      await placeVoiceCallForFee(fee.id, { reminderType });
      calledCount += 1;
    } catch {
      failedCount += 1;
    }
  }

  return {
    enabled: true,
    configured: true,
    providerMode: isLiveVoiceMode() ? 'exotel' : 'mock',
    eligibleCount: eligible.length,
    calledCount,
    skippedCount,
    failedCount,
    message: `Voice check (${isLiveVoiceMode() ? 'exotel' : 'mock'}): ${calledCount} called, ${skippedCount} skipped, ${failedCount} failed.`
  };
}

export async function handleExotelStatusWebhook({ logId, callStatus, duration, callSid }) {
  const statusMap = {
    completed: 'Completed',
    'no-answer': 'No Answer',
    busy: 'Busy',
    failed: 'Failed',
    canceled: 'Failed'
  };
  const normalized = statusMap[String(callStatus || '').toLowerCase()] || 'Completed';
  const dur = duration !== undefined ? Math.max(0, Number(duration) || 0) : null;

  await pool.query(
    `UPDATE reminder_logs
     SET status = ?, call_duration_seconds = COALESCE(?, call_duration_seconds),
         provider_message_id = COALESCE(?, provider_message_id)
     WHERE id = ? AND channel = 'voice'`,
    [normalized, dur, callSid || null, logId]
  );

  await updateLastCallStatus(normalized);
}

export async function listVoiceCallLogs(limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const [rows] = await pool.query(
    `SELECT
       rl.*,
       s.full_name,
       s.room_number,
       mf.billing_month,
       mf.outstanding_balance
     FROM reminder_logs rl
     LEFT JOIN students s ON s.id = rl.student_id
     LEFT JOIN monthly_fees mf ON mf.id = rl.monthly_fee_id
     WHERE rl.channel = 'voice'
     ORDER BY rl.sent_at DESC, rl.id DESC
     LIMIT ?`,
    [safeLimit]
  );
  return rows;
}
