import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createApp } from '../src/app.js';
import {
  assertVerifiedAdminPhone,
  createSignedMediaToken,
  evaluateVoiceCallEligibility,
  formatExotelPhone,
  isLiveVoiceMode,
  testExotelConnection,
  validateAudioUpload,
  verifySignedMediaToken
} from '../src/services/voiceService.js';

function invokeApp(app, { method = 'GET', url = '/' }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = {};
    req.cookies = {};
    req.socket = { remoteAddress: '127.0.0.1' };

    const resHeaders = {};
    let statusCode = 200;
    const res = {
      statusCode: 200,
      locals: {},
      setHeader(k, v) {
        resHeaders[k.toLowerCase()] = v;
      },
      getHeader(k) {
        return resHeaders[k.toLowerCase()];
      },
      removeHeader(k) {
        delete resHeaders[k.toLowerCase()];
      },
      status(code) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(obj) {
        resolve({ status: statusCode, body: obj });
        return this;
      },
      send(chunk) {
        resolve({ status: statusCode, body: chunk });
        return this;
      },
      end() {
        resolve({ status: statusCode });
      }
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else resolve({ status: res.statusCode });
    });
  });
}

describe('Voice Reminder Validation, Security & Call Eligibility', () => {
  it('validates real WebM/OGG/WAV audio headers and rejects empty or spoofed files', () => {
    const validWebm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]);
    const parsed = validateAudioUpload({
      mimetype: 'audio/webm;codecs=opus',
      buffer: validWebm
    });
    assert.equal(parsed.baseMime, 'audio/webm');
    assert.equal(parsed.ext, 'webm');

    const validWav = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary');
    assert.equal(
      validateAudioUpload({ mimetype: 'audio/wav', buffer: validWav }).ext,
      'wav'
    );

    assert.throws(() =>
      validateAudioUpload({ mimetype: 'audio/webm', buffer: Buffer.alloc(0) })
    );
    assert.throws(() =>
      validateAudioUpload({
        mimetype: 'audio/webm',
        buffer: Buffer.from('NOT_AUDIO_DATA')
      })
    );
    assert.throws(() =>
      validateAudioUpload({ mimetype: 'text/plain', buffer: validWebm })
    );
  });

  it('requires admin auth for voice settings, upload, playback, and test-call routes', async () => {
    const app = createApp();
    for (const [method, url] of [
      ['GET', '/api/voice-reminders/settings'],
      ['POST', '/api/voice-reminders/recording'],
      ['GET', '/api/voice-reminders/recording/audio'],
      ['POST', '/api/voice-reminders/test-connection'],
      ['POST', '/api/voice-reminders/test-call']
    ]) {
      const res = await invokeApp(app, { method, url });
      assert.equal(res.status, 401);
    }
  });

  it('keeps Mock Mode default, validates verified admin phone, and reports missing Exotel creds safely', async () => {
    assert.equal(isLiveVoiceMode(), false);

    assert.throws(
      () => assertVerifiedAdminPhone('9876543210', ''),
      (err) => err.statusCode === 400
    );
    assert.throws(
      () => assertVerifiedAdminPhone('9999999999', '9876543210'),
      (err) => err.statusCode === 403
    );
    assert.equal(
      assertVerifiedAdminPhone('+91 98765 43210', '9876543210'),
      '09876543210'
    );
    assert.equal(assertVerifiedAdminPhone('', '9876543210'), '09876543210');

    const connRes = await testExotelConnection();
    if (!connRes.configured) {
      assert.equal(connRes.ok, false);
      assert.ok(Array.isArray(connRes.missingCredentials));
    }
  });

  it('verifies HMAC signed ExoML/media tokens and rejects tampered or expired tokens', () => {
    const { exp, sig } = createSignedMediaToken('media', 300);
    assert.equal(verifySignedMediaToken('media', exp, sig), true);
    assert.equal(verifySignedMediaToken('exoml', exp, sig), false);
    assert.equal(verifySignedMediaToken('media', exp - 1000, sig), false);
    assert.equal(verifySignedMediaToken('media', exp, `${sig}x`), false);
  });

  it('formats Indian mobile numbers for Exotel', () => {
    assert.equal(formatExotelPhone('9876543210'), '09876543210');
    assert.equal(formatExotelPhone('+91 98765 43210'), '09876543210');
  });

  it('enforces outstanding balance, Voice Call OFF, consent, duplicate & retry rules', () => {
    const baseStudent = { voice_call_reminder: 1, voice_call_consent: 1 };
    const unpaidFee = { payment_status: 'Pending', outstanding_balance: 5000 };

    // Eligible
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: baseStudent,
        fee: unpaidFee,
        todayLogs: []
      }).eligible,
      true
    );

    // Zero balance / Paid
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: baseStudent,
        fee: { payment_status: 'Paid', outstanding_balance: 0 },
        todayLogs: []
      }).eligible,
      false
    );

    // Student Voice Call OFF
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: { voice_call_reminder: 0, voice_call_consent: 1 },
        fee: unpaidFee,
        todayLogs: []
      }).eligible,
      false
    );

    // Duplicate call prevention
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: baseStudent,
        fee: unpaidFee,
        todayLogs: [{ status: 'Completed' }]
      }).eligible,
      false
    );

    // Retry limit check (maxRetries = 2 -> 3rd failure blocks further calls)
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: baseStudent,
        fee: unpaidFee,
        todayLogs: [{ status: 'Failed' }, { status: 'No Answer' }],
        maxRetries: 2
      }).eligible,
      true
    );
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: baseStudent,
        fee: unpaidFee,
        todayLogs: [
          { status: 'Failed' },
          { status: 'No Answer' },
          { status: 'Busy' }
        ],
        maxRetries: 2
      }).eligible,
      false
    );
  });
});
