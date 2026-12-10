import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/initDb.js';
import { pool } from '../src/config/db.js';
import {
  createStudent,
  getStudentFeeHistory,
  markStudentLeft,
  rejoinStudent,
  toggleStudentVoiceCall,
  toggleStudentWhatsapp
} from '../src/services/studentService.js';
import { generateFeesForStudentConnection } from '../src/services/feeService.js';
import { getEligibleUnpaidFeesForReminders } from '../src/services/whatsappService.js';
import {
  evaluateVoiceCallEligibility,
  getEligibleFeesForVoiceCalls
} from '../src/services/voiceService.js';

const TEST_CODE = 'TEST_LR_001';

async function cleanupLeaveRejoinTestData() {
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

describe('Student Leave & Rejoin MySQL Integration (Scenarios 1-7)', () => {
  before(async () => {
    await initializeDatabase();
    await cleanupLeaveRejoinTestData();
  });

  after(async () => {
    await cleanupLeaveRejoinTestData();
    await pool.end();
  });

  it('handles join, leave, 5-day rejoin, multi-cycle history, preserved balances, no duplicates, and reminder guards', async () => {
    // 1. Student joins for the first time on 10-10-2026
    const student = await createStudent(
      {
        student_code: TEST_CODE,
        full_name: 'Leave Rejoin Student',
        mobile_number: '9876543255',
        room_number: '210',
        joining_date: '2026-10-10',
        monthly_fee: 5000,
        whatsapp_reminder: true,
        voice_call_reminder: true,
        voice_call_consent: true
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-10');
      }
    );

    const originalId = student.id;
    let hist = await getStudentFeeHistory(originalId);
    assert.equal(hist.statusHistory.length, 1);
    assert.equal(hist.statusHistory[0].event_type, 'Joined');
    assert.equal(hist.monthlyFees.length, 1);
    assert.equal(hist.monthlyFees[0].billing_month, '2026-10');

    // 2. Student leaves on 20-10-2026 (2026-10 remains unpaid ₹5,000; reminders disabled)
    const left1 = await markStudentLeft(originalId, {
      leaving_date: '2026-10-20',
      reason: 'Festival break'
    });
    assert.equal(left1.status, 'Left');
    assert.equal(left1.whatsapp_reminder, 0);
    assert.equal(left1.voice_call_reminder, 0);

    // 7a. While Left, WhatsApp & voice call reminders must be stopped
    const waEligibleWhileLeft = await getEligibleUnpaidFeesForReminders();
    assert.equal(
      waEligibleWhileLeft.some((f) => f.student_id === originalId),
      false
    );
    const voiceEligibleWhileLeft = await getEligibleFeesForVoiceCalls();
    assert.equal(
      voiceEligibleWhileLeft.some((f) => f.student_id === originalId),
      false
    );
    assert.equal(
      evaluateVoiceCallEligibility({
        voiceCallsEnabled: true,
        recordingStatus: 'Saved',
        student: left1,
        fee: hist.monthlyFees[0],
        todayLogs: []
      }).eligible,
      false
    );

    // 3. Rejoin after 5 days (25-10-2026) without enabling reminders -> same ID, no duplicate Oct fee
    const rejoined1 = await rejoinStudent(
      originalId,
      { rejoining_date: '2026-10-25', reason: 'Returned after break' },
      null,
      async (conn, updated) => {
        await generateFeesForStudentConnection(conn, updated, '2026-10');
      }
    );
    assert.equal(rejoined1.id, originalId);
    assert.equal(rejoined1.status, 'Active');
    assert.equal(rejoined1.joining_date, '2026-10-10');
    assert.equal(rejoined1.rejoining_date, '2026-10-25');
    // Reminders stay OFF until explicitly enabled
    assert.equal(rejoined1.whatsapp_reminder, 0);
    assert.equal(rejoined1.voice_call_reminder, 0);

    // 4. Leave again on 10-11-2026 (before Nov 25th due date -> no Nov fee) & rejoin on 10-12-2026
    await markStudentLeft(originalId, {
      leaving_date: '2026-11-10',
      reason: 'Internship'
    });
    const rejoined2 = await rejoinStudent(
      originalId,
      {
        rejoining_date: '2026-12-10',
        reason: 'New semester',
        whatsapp_reminder: true,
        voice_call_reminder: true
      },
      null,
      async (conn, updated) => {
        await generateFeesForStudentConnection(conn, updated, '2026-12');
      }
    );

    assert.equal(rejoined2.id, originalId);
    assert.equal(rejoined2.status, 'Active');
    assert.equal(rejoined2.whatsapp_reminder, 1);
    assert.equal(rejoined2.voice_call_reminder, 1);

    hist = await getStudentFeeHistory(originalId);

    // Full multi-cycle history recorded: Joined -> Left -> Rejoined -> Left -> Rejoined
    assert.deepEqual(
      hist.statusHistory.map((h) => h.event_type),
      ['Joined', 'Left', 'Rejoined', 'Left', 'Rejoined']
    );

    // 5 & 6. Oct fee preserved (Before Rejoin), Nov gap NOT generated, Dec fee created (After Rejoin)
    assert.deepEqual(
      hist.monthlyFees.map((f) => [f.billing_month, f.stay_period, Number(f.outstanding_balance)]),
      [
        ['2026-12', 'After Rejoin', 5000],
        ['2026-10', 'Before Rejoin', 5000]
      ]
    );
    assert.equal(hist.totals.previousStayOutstanding, 5000);
    assert.equal(hist.totals.currentStayOutstanding, 5000);
    assert.equal(hist.totals.totalOutstanding, 10000);

    // 7b. Once Active AND enabled, reminders resume; toggling OFF stops again
    const waEligibleAfterRejoin = await getEligibleUnpaidFeesForReminders();
    assert.ok(waEligibleAfterRejoin.some((f) => f.student_id === originalId));

    await toggleStudentWhatsapp(originalId, false);
    await toggleStudentVoiceCall(originalId, { enabled: false });
    const waAfterToggleOff = await getEligibleUnpaidFeesForReminders();
    assert.equal(
      waAfterToggleOff.some((f) => f.student_id === originalId),
      false
    );
  });
});
