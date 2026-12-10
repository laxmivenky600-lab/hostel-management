import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/initDb.js';
import { pool } from '../src/config/db.js';
import { createStudent } from '../src/services/studentService.js';
import { generateFeesForStudentConnection } from '../src/services/feeService.js';
import { recordPayment } from '../src/services/paymentService.js';
import {
  exportMonthWisePaymentsWorkbook,
  exportReportsWorkbook,
  getMonthWisePaymentTransactions,
  getReportsSummary
} from '../src/services/reportService.js';

const TEST_CODE = 'TEST_REP_001';

async function cleanupReportTestData() {
  await pool.query(
    `DELETE p FROM payments p
     INNER JOIN students s ON s.id = p.student_id
     WHERE s.student_code = ?`,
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

describe('MySQL Reports & Excel Export: Current vs Future Upcoming Fees', () => {
  before(async () => {
    await initializeDatabase();
    await cleanupReportTestData();
  });

  after(async () => {
    await cleanupReportTestData();
    await pool.end();
  });

  it('keeps Dec Paid, Nov Pending, and Jan/Feb in Upcoming Fees only (including Excel export)', async () => {
    const student = await createStudent(
      {
        student_code: TEST_CODE,
        full_name: 'Report Cycle Student',
        mobile_number: '9876543299',
        room_number: '305',
        joining_date: '2026-11-10',
        monthly_fee: 5000
      },
      async (conn, created) => {
        // Seed Nov, Dec, plus scheduled Jan/Feb
        await generateFeesForStudentConnection(conn, created, '2027-02');
      }
    );

    const [fees] = await pool.query(
      'SELECT * FROM monthly_fees WHERE student_id = ? ORDER BY billing_month',
      [student.id]
    );
    const decFee = fees.find((f) => f.billing_month === '2026-12');

    // Pay December fee
    await recordPayment({
      student_id: student.id,
      monthly_fee_id: decFee.id,
      amount: 5000,
      payment_date: '2026-12-10',
      payment_method: 'UPI',
      idempotency_key: 'TEST_REP_DEC_PAY'
    });

    const report = await getReportsSummary({ asOfDate: '2026-12-10' });

    const studentPaid = report.paidRecords.filter((r) => r.student_id === student.id);
    const studentPending = report.pendingRecords.filter((r) => r.student_id === student.id);
    const studentUpcoming = report.upcomingRecords.filter((r) => r.student_id === student.id);

    assert.deepEqual(
      studentPaid.map((r) => r.billing_month),
      ['2026-12']
    );
    assert.deepEqual(
      studentPending.map((r) => r.billing_month),
      ['2026-11']
    );
    assert.deepEqual(
      studentUpcoming.map((r) => r.billing_month),
      ['2027-01', '2027-02']
    );

    const stSummary = report.studentSummary.find((s) => s.id === student.id);
    assert.equal(stSummary.total_billed, 10000);
    assert.equal(stSummary.total_paid, 5000);
    assert.equal(stSummary.total_outstanding, 5000);

    // Excel export keeps Upcoming separate from Due Status
    const workbook = await exportReportsWorkbook({ asOfDate: '2026-12-10' });
    const dueSheet = workbook.getWorksheet('Fee Status (Due)');
    const upcomingSheet = workbook.getWorksheet('Upcoming Fees (Scheduled)');
    assert.ok(dueSheet);
    assert.ok(upcomingSheet);

    const dueMonthsForTest = [];
    dueSheet.eachRow((row, idx) => {
      if (idx > 1 && row.getCell(1).value === 'Report Cycle Student') {
        dueMonthsForTest.push(row.getCell(3).value);
      }
    });
    const upcomingMonthsForTest = [];
    upcomingSheet.eachRow((row, idx) => {
      if (idx > 1 && row.getCell(1).value === 'Report Cycle Student') {
        upcomingMonthsForTest.push(row.getCell(3).value);
      }
    });

    assert.deepEqual(dueMonthsForTest, ['November 2026', 'December 2026']);
    assert.deepEqual(upcomingMonthsForTest, ['January 2027', 'February 2027']);
  });

  it('exports month-wise payment transactions strictly by billing_month with partial payments & cross-month dates', async () => {
    await cleanupReportTestData();

    const student = await createStudent(
      {
        student_code: TEST_CODE,
        full_name: 'Month Export Student',
        mobile_number: '9876543288',
        room_number: '401',
        joining_date: '2026-11-05',
        monthly_fee: 5000
      },
      async (conn, created) => {
        await generateFeesForStudentConnection(conn, created, '2026-12');
      }
    );

    const [fees] = await pool.query(
      'SELECT * FROM monthly_fees WHERE student_id = ? ORDER BY billing_month',
      [student.id]
    );
    const novFee = fees.find((f) => f.billing_month === '2026-11');
    const decFee = fees.find((f) => f.billing_month === '2026-12');

    // Two partial payments for November: one in Nov (Cash), one in Dec (UPI)
    await recordPayment({
      student_id: student.id,
      monthly_fee_id: novFee.id,
      amount: 2000,
      payment_date: '2026-11-15',
      payment_method: 'Cash',
      idempotency_key: 'TEST_EXP_NOV_1'
    });
    await recordPayment({
      student_id: student.id,
      monthly_fee_id: novFee.id,
      amount: 3000,
      payment_date: '2026-12-02',
      payment_method: 'UPI',
      idempotency_key: 'TEST_EXP_NOV_2'
    });

    // Partial payment for December
    await recordPayment({
      student_id: student.id,
      monthly_fee_id: decFee.id,
      amount: 1500,
      payment_date: '2026-12-10',
      payment_method: 'Bank Transfer',
      idempotency_key: 'TEST_EXP_DEC_1'
    });

    const novTx = (await getMonthWisePaymentTransactions('2026-11')).filter(
      (t) => t.student_name === 'Month Export Student'
    );
    assert.equal(novTx.length, 2);
    // Newest payment date first (02-12-2026 before 15-11-2026)
    assert.equal(novTx[0].payment_date, '2026-12-02');
    assert.equal(Number(novTx[0].paid_amount), 3000);
    assert.equal(Number(novTx[0].remaining_balance), 0);
    assert.equal(novTx[0].payment_status, 'Paid');
    assert.equal(novTx[1].payment_date, '2026-11-15');
    assert.equal(Number(novTx[1].paid_amount), 2000);

    const decTx = (await getMonthWisePaymentTransactions('2026-12')).filter(
      (t) => t.student_name === 'Month Export Student'
    );
    assert.equal(decTx.length, 1);
    assert.equal(Number(decTx[0].paid_amount), 1500);
    assert.equal(Number(decTx[0].remaining_balance), 3500);
    assert.equal(decTx[0].payment_status, 'Partially Paid');

    const wbNov = await exportMonthWisePaymentsWorkbook('2026-11');
    assert.ok(wbNov.getWorksheet('November 2026 Payments'));

    // Month with zero payments must throw 404 instead of empty Excel
    await assert.rejects(
      () => exportMonthWisePaymentsWorkbook('2025-01'),
      (err) => err.statusCode === 404
    );
  });
});
