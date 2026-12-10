import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';
import { initializeDatabase } from '../src/db/initDb.js';
import { pool } from '../src/config/db.js';
import {
  createStudent,
  getStudentFeeHistory,
  listStudents,
  markStudentLeft
} from '../src/services/studentService.js';
import {
  generateFeesForStudentConnection,
  generateMissingMonthlyFees
} from '../src/services/feeService.js';
import { recordPayment } from '../src/services/paymentService.js';

const TEST_PREFIX = 'TEST_INT_';

async function cleanupTestRows() {
  const isLocalHost = env.db.host === '127.0.0.1' || env.db.host === 'localhost';
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.database,
    ...(env.db.ssl
      ? { ssl: { rejectUnauthorized: true } }
      : isLocalHost
      ? { allowPublicKeyRetrieval: true }
      : {})
  });
  try {
    await conn.query(
      `DELETE p FROM payments p
       INNER JOIN students s ON s.id = p.student_id
       WHERE s.student_code LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
    await conn.query(
      `DELETE rl FROM reminder_logs rl
       INNER JOIN students s ON s.id = rl.student_id
       WHERE s.student_code LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
    await conn.query(
      `DELETE fa FROM fee_adjustments fa
       INNER JOIN students s ON s.id = fa.student_id
       WHERE s.student_code LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
    await conn.query(
      `DELETE h FROM student_status_history h
       INNER JOIN students s ON s.id = h.student_id
       WHERE s.student_code LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
    await conn.query(
      `DELETE mf FROM monthly_fees mf
       INNER JOIN students s ON s.id = mf.student_id
       WHERE s.student_code LIKE ?`,
      [`${TEST_PREFIX}%`]
    );
    await conn.query(`DELETE FROM students WHERE student_code LIKE ?`, [
      `${TEST_PREFIX}%`
    ]);
  } finally {
    await conn.end();
  }
}

describe('MySQL End-to-End Integration Scenarios (Tests 1-7)', () => {
  before(async () => {
    await initializeDatabase();
    await cleanupTestRows();
  });

  after(async () => {
    await cleanupTestRows();
    await pool.end();
  });

  it('Runs Tests 1-7 end-to-end against MySQL', async () => {
    // Test 1: Joined 5 Nov -> due date 5th every month
    const studentA = await createStudent(
      {
        student_code: `${TEST_PREFIX}001`,
        full_name: 'Ramesh Test',
        mobile_number: '9876543210',
        room_number: '101',
        joining_date: '2026-11-05',
        monthly_fee: 5000
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-11');
      }
    );

    // Test 2: Joined 12 Nov -> due date 12th every month
    const studentB = await createStudent(
      {
        student_code: `${TEST_PREFIX}002`,
        full_name: 'Suresh Test',
        mobile_number: '9876543211',
        room_number: '102',
        joining_date: '2026-11-12',
        monthly_fee: 6000
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-12');
      }
    );

    let histA = await getStudentFeeHistory(studentA.id);
    assert.equal(histA.monthlyFees[0].due_date, '2026-11-05');

    const histB = await getStudentFeeHistory(studentB.id);
    assert.deepEqual(
      histB.monthlyFees.map((f) => f.due_date).sort(),
      ['2026-11-12', '2026-12-12']
    );

    // Test 3: Nov partially paid (₹2,000), then Dec generated separately -> Nov balance ₹3,000 remains pending
    const novFeeA = histA.monthlyFees.find((f) => f.billing_month === '2026-11');
    await recordPayment({
      student_id: studentA.id,
      monthly_fee_id: novFeeA.id,
      amount: 2000,
      payment_date: '2026-11-06',
      payment_method: 'Cash',
      idempotency_key: `${TEST_PREFIX}pay_1`
    });

    await generateMissingMonthlyFees('2026-12');
    histA = await getStudentFeeHistory(studentA.id);

    const novAfterGen = histA.monthlyFees.find((f) => f.billing_month === '2026-11');
    const decAfterGen = histA.monthlyFees.find((f) => f.billing_month === '2026-12');
    assert.equal(Number(novAfterGen.outstanding_balance), 3000);
    assert.equal(novAfterGen.payment_status, 'Partially Paid');
    assert.equal(Number(decAfterGen.outstanding_balance), 5000);
    assert.equal(decAfterGen.payment_status, 'Pending');

    // Test 4: Total outstanding = ₹3,000 + ₹5,000 = ₹8,000
    assert.equal(histA.totals.totalOutstanding, 8000);

    // Test 5: Pay ₹3,000 towards Nov -> ONLY Nov becomes Paid, Dec stays Pending
    await recordPayment({
      student_id: studentA.id,
      monthly_fee_id: novAfterGen.id,
      amount: 3000,
      payment_date: '2026-12-02',
      payment_method: 'UPI',
      idempotency_key: `${TEST_PREFIX}pay_2`
    });
    histA = await getStudentFeeHistory(studentA.id);
    const novFinal = histA.monthlyFees.find((f) => f.billing_month === '2026-11');
    const decFinal = histA.monthlyFees.find((f) => f.billing_month === '2026-12');
    assert.equal(novFinal.payment_status, 'Paid');
    assert.equal(Number(novFinal.outstanding_balance), 0);
    assert.equal(decFinal.payment_status, 'Pending');
    assert.equal(Number(decFinal.outstanding_balance), 5000);

    // Test 6: Joined 31 Jan -> Feb due date is 28th (2026)
    const student31 = await createStudent(
      {
        student_code: `${TEST_PREFIX}003`,
        full_name: 'Jan31 Test',
        mobile_number: '9876543212',
        room_number: '103',
        joining_date: '2026-01-31',
        monthly_fee: 4500
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-04');
      }
    );
    const hist31 = await getStudentFeeHistory(student31.id);
    const feb31 = hist31.monthlyFees.find((f) => f.billing_month === '2026-02');
    const apr31 = hist31.monthlyFees.find((f) => f.billing_month === '2026-04');
    assert.equal(feb31.due_date, '2026-02-28');
    assert.equal(apr31.due_date, '2026-04-30');

    // Test 7: Student leaves on 10 Dec -> no Jan 2027 fee generated
    const leftStudentB = await markStudentLeft(studentB.id, '2026-12-10');
    const conn7 = await pool.getConnection();
    try {
      await generateFeesForStudentConnection(conn7, leftStudentB, '2027-02');
    } finally {
      conn7.release();
    }
    const histBAfterLeave = await getStudentFeeHistory(studentB.id);
    assert.equal(
      histBAfterLeave.monthlyFees.some((f) => f.billing_month === '2027-01'),
      false
    );

    // Search verification by name, mobile (including spaces), and room number
    const byName = await listStudents({ search: 'Ramesh Test' });
    assert.ok(byName.some((s) => s.id === studentA.id));

    const byPhone = await listStudents({ search: '98765 43210' });
    assert.ok(byPhone.some((s) => s.id === studentA.id));

    const byRoom = await listStudents({ search: 'Room 102' });
    assert.ok(byRoom.some((s) => s.id === studentB.id));
  });
});
