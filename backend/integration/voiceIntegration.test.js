import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fsSync from 'node:fs';
import { initializeDatabase } from '../src/db/initDb.js';
import { pool } from '../src/config/db.js';
import { createStudent, toggleStudentVoiceCall } from '../src/services/studentService.js';
import { generateFeesForStudentConnection } from '../src/services/feeService.js';
import {
  deleteVoiceRecording,
  getVoiceAudioFileInfo,
  getVoiceSettings,
  listVoiceCallLogs,
  placeVoiceCallForFee,
  saveVoiceRecording,
  triggerTestVoiceCall,
  updateVoiceCallsEnabled
} from '../src/services/voiceService.js';

const TEST_CODE = 'TEST_VOICE_001';

async function cleanupVoiceTestData() {
  await pool.query(
    `DELETE rl FROM reminder_logs rl
     LEFT JOIN students s ON s.id = rl.student_id
     WHERE s.student_code = ? OR (rl.channel = 'voice' AND rl.reminder_type = 'Test')`,
    [TEST_CODE]
  );
  await pool.query(
    `DELETE h FROM student_status_history h
     INNER JOIN students s ON s.id = h.student_id
     WHERE s.student_code = ?`,
    [TEST_CODE]
  );
  await pool.query(
    `DELETE mf FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     WHERE s.student_code = ?`,
    [TEST_CODE]
  );
  await pool.query(`DELETE FROM students WHERE student_code = ?`, [TEST_CODE]);
}

describe('Voice Recorder & Automated Voice Call MySQL Integration', () => {
  before(async () => {
    await initializeDatabase();
    await cleanupVoiceTestData();
    await deleteVoiceRecording();
  });

  after(async () => {
    await cleanupVoiceTestData();
    await deleteVoiceRecording();
    await pool.end();
  });

  it('saves, previews, replaces, deletes audio and runs mock calls with duplicate/OFF safety', async () => {
    // 1. Save initial WebM recording
    const webmBuf1 = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);
    const saved1 = await saveVoiceRecording(
      { mimetype: 'audio/webm;codecs=opus', buffer: webmBuf1 },
      12
    );
    assert.equal(saved1.recording_status, 'Saved');
    assert.equal(saved1.duration_seconds, 12);

    const fileInfo1 = await getVoiceAudioFileInfo();
    assert.equal(fsSync.existsSync(fileInfo1.filePath), true);

    // 2. Replace recording -> verifies old file removed and metadata updated
    const oggBuf2 = Buffer.from('OggS\x00\x02\x00\x00\x00\x00\x00\x00', 'binary');
    const saved2 = await saveVoiceRecording(
      { mimetype: 'audio/ogg', buffer: oggBuf2 },
      18
    );
    assert.equal(saved2.recording_status, 'Saved');
    assert.equal(saved2.duration_seconds, 18);
    assert.equal(fsSync.existsSync(fileInfo1.filePath), false);

    // 3. Enable voice calls and verify Test Call only allows verified admin phone + prevents rapid duplicates
    const enabled = await updateVoiceCallsEnabled(true);
    assert.equal(enabled.voice_calls_enabled, true);

    await assert.rejects(
      () =>
        triggerTestVoiceCall('9999999999', {
          verifiedPhoneOverride: '9876543210'
        }),
      (err) => err.statusCode === 403
    );

    const testCallRes = await triggerTestVoiceCall('', {
      verifiedPhoneOverride: '9876543210'
    });
    assert.equal(testCallRes.mode, 'mock');
    assert.equal(testCallRes.status, 'Completed');

    // Immediate duplicate test call blocked (60s cooldown)
    await assert.rejects(
      () =>
        triggerTestVoiceCall('9876543210', {
          verifiedPhoneOverride: '9876543210'
        }),
      (err) => err.statusCode === 409
    );

    // 4. Create student with unpaid fee, place mock call, block duplicate same day
    const student = await createStudent(
      {
        student_code: TEST_CODE,
        full_name: 'Voice Test Student',
        mobile_number: '9876543210',
        room_number: '201',
        joining_date: '2026-11-05',
        monthly_fee: 5000,
        voice_call_reminder: true,
        voice_call_consent: true
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-11');
      }
    );

    const [feeRows] = await pool.query(
      'SELECT * FROM monthly_fees WHERE student_id = ? LIMIT 1',
      [student.id]
    );
    const fee = feeRows[0];

    const callRes = await placeVoiceCallForFee(fee.id, { reminderType: 'Due Today' });
    assert.equal(callRes.mode, 'mock');
    assert.equal(callRes.status, 'Completed');

    // Duplicate call same day must be rejected
    await assert.rejects(() =>
      placeVoiceCallForFee(fee.id, { reminderType: 'Due Today' })
    );

    // Turning Voice Call OFF blocks calling
    await toggleStudentVoiceCall(student.id, { enabled: false });
    await assert.rejects(() =>
      placeVoiceCallForFee(fee.id, { reminderType: 'Manual' })
    );

    // Logs recorded cleanly under channel='voice'
    const logs = await listVoiceCallLogs(10);
    assert.ok(logs.length >= 2);
    assert.ok(logs.every((l) => l.channel === 'voice'));

    // Delete recording -> resets status and disables voice calls
    const afterDelete = await deleteVoiceRecording();
    assert.equal(afterDelete.recording_status, 'Not Recorded');
    assert.equal(afterDelete.voice_calls_enabled, false);
    const current = await getVoiceSettings();
    assert.equal(current.recording_status, 'Not Recorded');
  });
});
