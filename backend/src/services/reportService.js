import ExcelJS from 'exceljs';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  formatBillingMonthLabel,
  formatToDDMMYYYY,
  getTodayIsoDate,
  parseBillingMonth
} from '../utils/dateUtils.js';
import { partitionFeesByDueDate } from './feeService.js';

/**
 * Pure report builder using Asia/Kolkata asOfDate (YYYY-MM-DD).
 * Separates officially due/paid records from future scheduled Upcoming Fees
 * so future months never inflate Total Billed, Total Pending, or Month-Wise Collection.
 */
export function buildReportsFromData({
  feeRecords = [],
  students = [],
  paymentHistory = [],
  month = '',
  asOfDate = getTodayIsoDate()
}) {
  const monthFilter = month && /^\d{4}-\d{2}$/.test(month) ? month : '';

  const filteredFeeRecords = monthFilter
    ? feeRecords.filter((r) => r.billing_month === monthFilter)
    : feeRecords;

  const { eligible: eligibleRecords, upcoming: rawUpcomingRecords } =
    partitionFeesByDueDate(filteredFeeRecords, asOfDate);

  const upcomingRecords = [...rawUpcomingRecords].sort((a, b) =>
    String(a.due_date).localeCompare(String(b.due_date))
  );

  const paidRecords = eligibleRecords.filter((r) => r.payment_status === 'Paid');
  const partiallyPaidRecords = eligibleRecords.filter(
    (r) => r.payment_status === 'Partially Paid'
  );
  const pendingRecords = eligibleRecords.filter(
    (r) => r.payment_status === 'Pending'
  );

  const totals = eligibleRecords.reduce(
    (acc, r) => {
      acc.totalBilled += Number(r.total_fee || 0);
      acc.totalCollected += Number(r.paid_amount || 0);
      acc.totalPending += Number(r.outstanding_balance || 0);
      return acc;
    },
    { totalBilled: 0, totalCollected: 0, totalPending: 0 }
  );

  const upcomingTotals = upcomingRecords.reduce(
    (acc, r) => {
      acc.count += 1;
      acc.totalScheduled += Number(r.outstanding_balance || 0);
      return acc;
    },
    { count: 0, totalScheduled: 0 }
  );

  // Month-wise collection built strictly from ALL eligible (due or paid) records
  const { eligible: allEligible } = partitionFeesByDueDate(feeRecords, asOfDate);
  const monthMap = new Map();
  for (const r of allEligible) {
    if (!monthMap.has(r.billing_month)) {
      monthMap.set(r.billing_month, {
        billing_month: r.billing_month,
        total_students: 0,
        total_billed: 0,
        total_collected: 0,
        total_pending: 0,
        paid_count: 0,
        partial_count: 0,
        pending_count: 0
      });
    }
    const entry = monthMap.get(r.billing_month);
    entry.total_students += 1;
    entry.total_billed += Number(r.total_fee || 0);
    entry.total_collected += Number(r.paid_amount || 0);
    entry.total_pending += Number(r.outstanding_balance || 0);
    if (r.payment_status === 'Paid') entry.paid_count += 1;
    else if (r.payment_status === 'Partially Paid') entry.partial_count += 1;
    else entry.pending_count += 1;
  }

  const monthWise = Array.from(monthMap.values()).sort((a, b) =>
    b.billing_month.localeCompare(a.billing_month)
  );

  // Student-wise summary using ONLY eligible records (respecting monthFilter if chosen)
  const studentTotalsMap = new Map();
  for (const r of eligibleRecords) {
    if (!studentTotalsMap.has(r.student_id)) {
      studentTotalsMap.set(r.student_id, {
        total_billed: 0,
        total_paid: 0,
        total_outstanding: 0
      });
    }
    const st = studentTotalsMap.get(r.student_id);
    st.total_billed += Number(r.total_fee || 0);
    st.total_paid += Number(r.paid_amount || 0);
    st.total_outstanding += Number(r.outstanding_balance || 0);
  }

  const studentSummary = students.map((s) => {
    const agg = studentTotalsMap.get(s.id) || {
      total_billed: 0,
      total_paid: 0,
      total_outstanding: 0
    };
    return {
      ...s,
      ...agg
    };
  });

  const filteredPayments = monthFilter
    ? paymentHistory.filter((p) => p.billing_month === monthFilter)
    : paymentHistory;

  return {
    asOfDate,
    selectedMonth: monthFilter || 'ALL',
    totals: {
      ...totals,
      paidCount: paidRecords.length,
      partiallyPaidCount: partiallyPaidRecords.length,
      pendingCount: pendingRecords.length
    },
    monthWise,
    paidRecords,
    partiallyPaidRecords,
    pendingRecords,
    upcomingRecords,
    upcomingTotals,
    studentSummary,
    paymentHistory: filteredPayments
  };
}

export async function getReportsSummary({ month = '', asOfDate = null } = {}) {
  const effectiveDate = asOfDate || getTodayIsoDate();

  const [[feeRecords], [students], [paymentHistory]] = await Promise.all([
    pool.query(
      `SELECT
         mf.*,
         s.student_code,
         s.full_name,
         s.mobile_number,
         s.room_number,
         s.status AS student_status
       FROM monthly_fees mf
       INNER JOIN students s ON s.id = mf.student_id
       ORDER BY mf.billing_month DESC, s.full_name ASC`
    ),
    pool.query(
      `SELECT
         s.id,
         s.student_code,
         s.full_name,
         s.mobile_number,
         s.room_number,
         s.joining_date,
         s.status
       FROM students s
       ORDER BY s.status ASC, s.full_name ASC`
    ),
    pool.query(
      `SELECT
         p.*,
         s.student_code,
         s.full_name,
         s.room_number,
         mf.billing_month
       FROM payments p
       INNER JOIN students s ON s.id = p.student_id
       INNER JOIN monthly_fees mf ON mf.id = p.monthly_fee_id
       ORDER BY p.payment_date DESC, p.id DESC
       LIMIT 500`
    )
  ]);

  return buildReportsFromData({
    feeRecords,
    students,
    paymentHistory,
    month,
    asOfDate: effectiveDate
  });
}

export async function exportReportsWorkbook({ month = '', asOfDate = null } = {}) {
  const report = await getReportsSummary({ month, asOfDate });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hostel Management System';

  // Sheet 1: Month-Wise Collection (Eligible Due/Paid Months Only)
  const monthSheet = workbook.addWorksheet('Month-Wise Collection');
  monthSheet.columns = [
    { header: 'Billing Month', key: 'month', width: 18 },
    { header: 'Total Billed (INR)', key: 'billed', width: 18 },
    { header: 'Collected (INR)', key: 'collected', width: 18 },
    { header: 'Pending (INR)', key: 'pending', width: 18 },
    { header: 'Paid', key: 'paid_count', width: 10 },
    { header: 'Partial', key: 'partial_count', width: 10 },
    { header: 'Pending', key: 'pending_count', width: 10 }
  ];
  monthSheet.getRow(1).font = { bold: true };
  for (const m of report.monthWise) {
    monthSheet.addRow({
      month: formatBillingMonthLabel(m.billing_month),
      billed: Number(m.total_billed),
      collected: Number(m.total_collected),
      pending: Number(m.total_pending),
      paid_count: Number(m.paid_count),
      partial_count: Number(m.partial_count),
      pending_count: Number(m.pending_count)
    });
  }

  // Sheet 2: Fee Status (Due / Issued Records Only)
  const feeStatusSheet = workbook.addWorksheet('Fee Status (Due)');
  feeStatusSheet.columns = [
    { header: 'Student', key: 'name', width: 22 },
    { header: 'Room', key: 'room', width: 10 },
    { header: 'Billing Month', key: 'month', width: 18 },
    { header: 'Due Date', key: 'due_date', width: 15 },
    { header: 'Total Fee (INR)', key: 'fee', width: 16 },
    { header: 'Paid (INR)', key: 'paid', width: 16 },
    { header: 'Balance (INR)', key: 'balance', width: 16 },
    { header: 'Status', key: 'status', width: 16 }
  ];
  feeStatusSheet.getRow(1).font = { bold: true };
  const allDueRecords = [
    ...report.pendingRecords,
    ...report.partiallyPaidRecords,
    ...report.paidRecords
  ];
  for (const r of allDueRecords) {
    feeStatusSheet.addRow({
      name: r.full_name,
      room: r.room_number,
      month: formatBillingMonthLabel(r.billing_month),
      due_date: formatToDDMMYYYY(r.due_date),
      fee: Number(r.total_fee),
      paid: Number(r.paid_amount),
      balance: Number(r.outstanding_balance),
      status: r.payment_status
    });
  }

  // Sheet 3: Student-Wise Payment Summary (Eligible Records Only)
  const studentSheet = workbook.addWorksheet('Student-Wise Summary');
  studentSheet.columns = [
    { header: 'Student ID', key: 'code', width: 14 },
    { header: 'Name', key: 'name', width: 22 },
    { header: 'Room', key: 'room', width: 10 },
    { header: 'Mobile', key: 'mobile', width: 15 },
    { header: 'Status', key: 'status', width: 10 },
    { header: 'Total Billed (INR)', key: 'billed', width: 18 },
    { header: 'Total Paid (INR)', key: 'paid', width: 18 },
    { header: 'Outstanding (INR)', key: 'outstanding', width: 18 }
  ];
  studentSheet.getRow(1).font = { bold: true };
  for (const s of report.studentSummary) {
    studentSheet.addRow({
      code: s.student_code,
      name: s.full_name,
      room: s.room_number,
      mobile: s.mobile_number,
      status: s.status,
      billed: Number(s.total_billed),
      paid: Number(s.total_paid),
      outstanding: Number(s.total_outstanding)
    });
  }

  // Sheet 4: Payment Transactions
  const paySheet = workbook.addWorksheet('Payment History');
  paySheet.columns = [
    { header: 'Payment Date', key: 'date', width: 15 },
    { header: 'Student', key: 'name', width: 22 },
    { header: 'Room', key: 'room', width: 10 },
    { header: 'For Month', key: 'month', width: 18 },
    { header: 'Amount (INR)', key: 'amount', width: 16 },
    { header: 'Method', key: 'method', width: 15 },
    { header: 'Notes', key: 'notes', width: 28 }
  ];
  paySheet.getRow(1).font = { bold: true };
  for (const p of report.paymentHistory) {
    paySheet.addRow({
      date: formatToDDMMYYYY(p.payment_date),
      name: p.full_name,
      room: p.room_number,
      month: formatBillingMonthLabel(p.billing_month),
      amount: Number(p.amount),
      method: p.payment_method,
      notes: p.notes || ''
    });
  }

  // Sheet 5: Upcoming Fees (Scheduled - Separate from Pending Dues)
  const upcomingSheet = workbook.addWorksheet('Upcoming Fees (Scheduled)');
  upcomingSheet.columns = [
    { header: 'Student', key: 'name', width: 22 },
    { header: 'Room', key: 'room', width: 10 },
    { header: 'Billing Month', key: 'month', width: 18 },
    { header: 'Scheduled Due Date', key: 'due_date', width: 18 },
    { header: 'Scheduled Amount (INR)', key: 'amount', width: 22 },
    { header: 'Label', key: 'label', width: 24 }
  ];
  upcomingSheet.getRow(1).font = { bold: true };
  for (const u of report.upcomingRecords) {
    upcomingSheet.addRow({
      name: u.full_name,
      room: u.room_number,
      month: formatBillingMonthLabel(u.billing_month),
      due_date: formatToDDMMYYYY(u.due_date),
      amount: Number(u.outstanding_balance),
      label: 'Scheduled (Not Pending Yet)'
    });
  }

  return workbook;
}

/**
 * Fetches actual DB payment transactions strictly filtered by the fee's billing_month (YYYY-MM),
 * sorted by payment_date newest first.
 */
export async function getMonthWisePaymentTransactions(billingMonth) {
  try {
    parseBillingMonth(billingMonth);
  } catch {
    throw new AppError('Please select a valid billing month and year (YYYY-MM).', 400);
  }

  const [rows] = await pool.query(
    `SELECT
       p.id,
       p.amount AS paid_amount,
       p.payment_date,
       p.payment_method AS payment_mode,
       s.full_name AS student_name,
       s.mobile_number AS phone_number,
       s.room_number,
       mf.billing_month,
       mf.total_fee,
       mf.outstanding_balance AS remaining_balance,
       mf.payment_status
     FROM payments p
     INNER JOIN monthly_fees mf ON mf.id = p.monthly_fee_id
     INNER JOIN students s ON s.id = p.student_id
     WHERE mf.billing_month = ?
     ORDER BY p.payment_date DESC, p.id DESC`,
    [billingMonth]
  );

  return rows;
}

function formatInrCell(cell, value) {
  const num = Number(value || 0);
  cell.value = num;
  cell.numFmt = Number.isInteger(num) ? '₹#,##,##0' : '₹#,##,##0.00';
}

export function buildMonthWisePaymentsWorkbook(billingMonth, transactions = []) {
  try {
    parseBillingMonth(billingMonth);
  } catch {
    throw new AppError('Please select a valid billing month and year (YYYY-MM).', 400);
  }

  const monthLabel = formatBillingMonthLabel(billingMonth);
  const matching = transactions
    .filter((t) => t.billing_month === billingMonth)
    .sort((a, b) => {
      const dateCmp = String(b.payment_date).localeCompare(String(a.payment_date));
      if (dateCmp !== 0) return dateCmp;
      return Number(b.id || 0) - Number(a.id || 0);
    });

  if (matching.length === 0) {
    throw new AppError(`No payment transactions found for ${monthLabel}.`, 404);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hostel Management System';

  const sheet = workbook.addWorksheet(`${monthLabel} Payments`.slice(0, 31));
  sheet.columns = [
    { header: 'Student Name', key: 'student_name', width: 22 },
    { header: 'Phone Number', key: 'phone_number', width: 16 },
    { header: 'Room Number', key: 'room_number', width: 14 },
    { header: 'Billing Month', key: 'billing_month', width: 18 },
    { header: 'Total Fee', key: 'total_fee', width: 15 },
    { header: 'Paid Amount', key: 'paid_amount', width: 15 },
    { header: 'Payment Date', key: 'payment_date', width: 15 },
    { header: 'Payment Mode', key: 'payment_mode', width: 15 },
    { header: 'Remaining Balance', key: 'remaining_balance', width: 18 },
    { header: 'Payment Status', key: 'payment_status', width: 16 }
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F2544' }
  };

  for (const t of matching) {
    const row = sheet.addRow({
      student_name: t.student_name,
      phone_number: t.phone_number,
      room_number: t.room_number,
      billing_month: formatBillingMonthLabel(t.billing_month),
      total_fee: Number(t.total_fee || 0),
      paid_amount: Number(t.paid_amount || 0),
      payment_date: formatToDDMMYYYY(t.payment_date),
      payment_mode: t.payment_mode,
      remaining_balance: Number(t.remaining_balance || 0),
      payment_status: t.payment_status
    });

    formatInrCell(row.getCell('total_fee'), t.total_fee);
    formatInrCell(row.getCell('paid_amount'), t.paid_amount);
    formatInrCell(row.getCell('remaining_balance'), t.remaining_balance);
  }

  return workbook;
}

export async function exportMonthWisePaymentsWorkbook(billingMonth) {
  const transactions = await getMonthWisePaymentTransactions(billingMonth);
  return buildMonthWisePaymentsWorkbook(billingMonth, transactions);
}
