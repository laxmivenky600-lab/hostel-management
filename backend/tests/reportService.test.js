import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getTodayIsoDate } from '../src/utils/dateUtils.js';
import {
  buildMonthWisePaymentsWorkbook,
  buildReportsFromData
} from '../src/services/reportService.js';

describe('Reports & Accounts: Due vs Upcoming Future Fees (Asia/Kolkata)', () => {
  it('computes today in Asia/Kolkata timezone regardless of UTC day boundary', () => {
    // 2026-12-10T20:00:00Z is 2026-12-11 01:30 AM IST
    assert.equal(getTodayIsoDate(new Date('2026-12-10T20:00:00Z')), '2026-12-11');
    // 2026-12-10T07:00:00Z is 2026-12-10 12:30 PM IST
    assert.equal(getTodayIsoDate(new Date('2026-12-10T07:00:00Z')), '2026-12-10');
  });

  it('excludes future months (Jan/Feb 2027) from pending & totals on Dec 10, 2026', () => {
    const students = [
      {
        id: 1,
        student_code: 'HST-001',
        full_name: 'Ramesh',
        mobile_number: '9876543210',
        room_number: '101',
        joining_date: '2026-11-10',
        status: 'Active'
      }
    ];

    const feeRecords = [
      {
        id: 1,
        student_id: 1,
        full_name: 'Ramesh',
        room_number: '101',
        billing_month: '2026-11',
        due_date: '2026-11-10',
        total_fee: 5000,
        paid_amount: 0,
        outstanding_balance: 5000,
        payment_status: 'Pending'
      },
      {
        id: 2,
        student_id: 1,
        full_name: 'Ramesh',
        room_number: '101',
        billing_month: '2026-12',
        due_date: '2026-12-10',
        total_fee: 5000,
        paid_amount: 5000,
        outstanding_balance: 0,
        payment_status: 'Paid'
      },
      {
        id: 3,
        student_id: 1,
        full_name: 'Ramesh',
        room_number: '101',
        billing_month: '2027-01',
        due_date: '2027-01-10',
        total_fee: 5000,
        paid_amount: 0,
        outstanding_balance: 5000,
        payment_status: 'Pending'
      },
      {
        id: 4,
        student_id: 1,
        full_name: 'Ramesh',
        room_number: '101',
        billing_month: '2027-02',
        due_date: '2027-02-10',
        total_fee: 5000,
        paid_amount: 0,
        outstanding_balance: 5000,
        payment_status: 'Pending'
      }
    ];

    const decReport = buildReportsFromData({
      feeRecords,
      students,
      paymentHistory: [],
      asOfDate: '2026-12-10'
    });

    assert.deepEqual(
      decReport.paidRecords.map((r) => r.billing_month),
      ['2026-12']
    );
    assert.deepEqual(
      decReport.pendingRecords.map((r) => r.billing_month),
      ['2026-11']
    );
    assert.deepEqual(
      decReport.upcomingRecords.map((r) => r.billing_month),
      ['2027-01', '2027-02']
    );
    assert.deepEqual(
      decReport.monthWise.map((m) => m.billing_month),
      ['2026-12', '2026-11']
    );

    assert.equal(decReport.totals.totalBilled, 10000);
    assert.equal(decReport.totals.totalCollected, 5000);
    assert.equal(decReport.totals.totalPending, 5000);
    assert.equal(decReport.upcomingTotals.count, 2);
    assert.equal(decReport.upcomingTotals.totalScheduled, 10000);
    assert.equal(decReport.studentSummary[0].total_outstanding, 5000);

    // Calendar moves forward to 2027-01-15 -> Jan 2027 automatically becomes Pending, Feb stays Upcoming
    const janReport = buildReportsFromData({
      feeRecords,
      students,
      paymentHistory: [],
      asOfDate: '2027-01-15'
    });
    assert.deepEqual(
      janReport.pendingRecords.map((r) => r.billing_month),
      ['2026-11', '2027-01']
    );
    assert.deepEqual(
      janReport.upcomingRecords.map((r) => r.billing_month),
      ['2027-02']
    );
    assert.equal(janReport.totals.totalPending, 10000);
  });

  it('builds month-wise payment Excel with exact columns, partial rows, DD-MM-YYYY, INR, newest first, and empty-month error', () => {
    const transactions = [
      {
        id: 1,
        student_name: 'Ramesh',
        phone_number: '9876543210',
        room_number: '101',
        billing_month: '2026-11',
        total_fee: 5000,
        paid_amount: 2000,
        payment_date: '2026-11-15',
        payment_mode: 'Cash',
        remaining_balance: 0,
        payment_status: 'Paid'
      },
      {
        id: 2,
        student_name: 'Ramesh',
        phone_number: '9876543210',
        room_number: '101',
        billing_month: '2026-11',
        total_fee: 5000,
        paid_amount: 3000,
        payment_date: '2026-12-02',
        payment_mode: 'UPI',
        remaining_balance: 0,
        payment_status: 'Paid'
      },
      {
        id: 3,
        student_name: 'Suresh',
        phone_number: '9876543211',
        room_number: '102',
        billing_month: '2026-12',
        total_fee: 5000,
        paid_amount: 1500,
        payment_date: '2026-12-10',
        payment_mode: 'Bank Transfer',
        remaining_balance: 3500,
        payment_status: 'Partially Paid'
      }
    ];

    const wb = buildMonthWisePaymentsWorkbook('2026-11', transactions);
    const sheet = wb.getWorksheet('November 2026 Payments');
    assert.ok(sheet);

    const headers = [];
    sheet.getRow(1).eachCell((cell) => headers.push(cell.value));
    assert.deepEqual(headers, [
      'Student Name',
      'Phone Number',
      'Room Number',
      'Billing Month',
      'Total Fee',
      'Paid Amount',
      'Payment Date',
      'Payment Mode',
      'Remaining Balance',
      'Payment Status'
    ]);

    // Only 2 rows for November (sorted newest payment date first: 02-12-2026 then 15-11-2026)
    assert.equal(sheet.rowCount, 3);
    assert.equal(sheet.getRow(2).getCell(6).value, 3000);
    assert.equal(sheet.getRow(2).getCell(7).value, '02-12-2026');
    assert.equal(sheet.getRow(2).getCell(8).value, 'UPI');
    assert.match(sheet.getRow(2).getCell(6).numFmt, /₹/);
    assert.equal(sheet.getRow(3).getCell(6).value, 2000);
    assert.equal(sheet.getRow(3).getCell(7).value, '15-11-2026');

    // Empty month throws 404 AppError instead of generating empty misleading file
    assert.throws(
      () => buildMonthWisePaymentsWorkbook('2026-10', transactions),
      (err) => err.statusCode === 404 && /October 2026/.test(err.message)
    );
  });
});
