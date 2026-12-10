import { pool, withTransaction } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  calculateIndividualDueDate,
  getTodayIsoDate,
  listBillingMonthsBetween,
  normalizeToIsoDate,
  parseBillingMonth
} from '../utils/dateUtils.js';

/**
 * Pure planner function: determines which monthly fee records should exist for a student
 * up to targetBillingMonth (YYYY-MM), strictly respecting individual due dates and leaving_date.
 */
export function planMonthlyFeesForStudent(student, targetBillingMonth = null) {
  const endMonth = targetBillingMonth || getTodayIsoDate().slice(0, 7);
  parseBillingMonth(endMonth);

  // Active fee cycle starts from latest rejoining_date if rejoined, else original joining_date
  const cycleStartDate = student.rejoining_date
    ? normalizeToIsoDate(String(student.rejoining_date).slice(0, 10))
    : normalizeToIsoDate(String(student.joining_date).slice(0, 10));
  const startMonth = cycleStartDate.slice(0, 7);

  if (startMonth > endMonth) {
    return [];
  }

  // If marked Left without an explicit leaving_date, do not generate new fees
  if (student.status === 'Left' && !student.leaving_date) {
    return [];
  }

  const leavingDate = student.leaving_date
    ? normalizeToIsoDate(String(student.leaving_date).slice(0, 10))
    : null;

  const monthlyFee = Math.round(Number(student.monthly_fee) * 100) / 100;
  const candidateMonths = listBillingMonthsBetween(startMonth, endMonth);
  const planned = [];

  for (const billingMonth of candidateMonths) {
    const dueDate = calculateIndividualDueDate(cycleStartDate, billingMonth);

    // Rule 7: Never generate fee records after effective leaving date
    if (leavingDate && dueDate > leavingDate) {
      continue;
    }

    planned.push({
      student_id: student.id,
      billing_month: billingMonth,
      due_date: dueDate,
      total_fee: monthlyFee,
      paid_amount: 0,
      outstanding_balance: monthlyFee,
      payment_status: 'Pending'
    });
  }

  return planned;
}

/**
 * Computes payment_status and outstanding_balance consistently from total_fee and paid_amount.
 */
export function computeFeeBalances(totalFee, paidAmount) {
  const total = Math.round(Number(totalFee) * 100) / 100;
  const paid = Math.round(Number(paidAmount) * 100) / 100;
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);

  let status = 'Pending';
  if (balance === 0 && total >= 0) {
    status = 'Paid';
  } else if (paid > 0) {
    status = 'Partially Paid';
  }

  return {
    total_fee: total,
    paid_amount: paid,
    outstanding_balance: balance,
    payment_status: status
  };
}

/**
 * Generates missing monthly_fees records for a single student inside an existing DB connection.
 * Uses INSERT IGNORE so existing records are NEVER overwritten or duplicated.
 */
export async function generateFeesForStudentConnection(
  connection,
  student,
  targetBillingMonth = null
) {
  const planned = planMonthlyFeesForStudent(student, targetBillingMonth);
  let insertedCount = 0;

  for (const item of planned) {
    const [result] = await connection.query(
      `INSERT IGNORE INTO monthly_fees (
         student_id, billing_month, due_date, total_fee,
         paid_amount, outstanding_balance, payment_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        item.student_id,
        item.billing_month,
        item.due_date,
        item.total_fee,
        item.paid_amount,
        item.outstanding_balance,
        item.payment_status
      ]
    );
    if (result.affectedRows > 0) {
      insertedCount += 1;
    }
  }

  return { plannedCount: planned.length, insertedCount };
}

/**
 * Generates missing monthly fee records for all active students (and respects leaving dates).
 * Safe to call daily via cron, on dashboard load, or manually by admin.
 */
export async function generateMissingMonthlyFees(targetBillingMonth = null) {
  const targetMonth = targetBillingMonth || getTodayIsoDate().slice(0, 7);
  parseBillingMonth(targetMonth);

  return withTransaction(async (connection) => {
    const [students] = await connection.query(
      `SELECT id, joining_date, leaving_date, rejoining_date, monthly_fee, status
       FROM students
       WHERE status = 'Active'`
    );

    let totalInserted = 0;
    for (const student of students) {
      const { insertedCount } = await generateFeesForStudentConnection(
        connection,
        student,
        targetMonth
      );
      totalInserted += insertedCount;
    }

    return {
      targetMonth,
      studentsChecked: students.length,
      feesCreated: totalInserted
    };
  });
}

/**
 * Determines whether a monthly fee record is officially due/issued or already paid as of a date (IST).
 * Future scheduled unpaid records (due_date > asOfDate) are separated into Upcoming Fees.
 */
export function isFeeUpcomingAsOf(fee, asOfDate = getTodayIsoDate()) {
  const dueDate = String(fee.due_date || '').slice(0, 10);
  if (!dueDate) return false;
  return dueDate > asOfDate && fee.payment_status !== 'Paid';
}

export function partitionFeesByDueDate(feeRows, asOfDate = getTodayIsoDate()) {
  const eligible = [];
  const upcoming = [];
  for (const row of feeRows) {
    if (isFeeUpcomingAsOf(row, asOfDate)) {
      upcoming.push(row);
    } else {
      eligible.push(row);
    }
  }
  return { eligible, upcoming };
}

export async function listPendingFees({
  status = 'Unpaid',
  billingMonth = '',
  search = '',
  includeUpcoming = false,
  asOfDate = getTodayIsoDate()
} = {}) {
  const conditions = [];
  const params = [];

  if (status === 'Unpaid') {
    conditions.push("mf.payment_status IN ('Pending', 'Partially Paid')");
    if (!includeUpcoming) {
      conditions.push('mf.due_date <= ?');
      params.push(asOfDate);
    }
  } else if (status === 'Pending' || status === 'Partially Paid') {
    conditions.push('mf.payment_status = ?');
    params.push(status);
    if (!includeUpcoming) {
      conditions.push('mf.due_date <= ?');
      params.push(asOfDate);
    }
  } else if (status === 'Paid') {
    conditions.push('mf.payment_status = ?');
    params.push('Paid');
  } else if (status === 'Upcoming') {
    conditions.push("mf.payment_status IN ('Pending', 'Partially Paid')");
    conditions.push('mf.due_date > ?');
    params.push(asOfDate);
  }

  if (billingMonth) {
    conditions.push('mf.billing_month = ?');
    params.push(billingMonth);
  }

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push(
      '(s.full_name LIKE ? OR s.mobile_number LIKE ? OR s.room_number LIKE ? OR s.student_code LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [rows] = await pool.query(
    `SELECT
       mf.*,
       s.student_code,
       s.full_name,
       s.mobile_number,
       s.room_number,
       s.status AS student_status,
       s.whatsapp_reminder
     FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     ${whereClause}
     ORDER BY mf.due_date ASC, mf.billing_month ASC, s.full_name ASC`,
    params
  );

  return rows;
}

/**
 * Admin correction of a monthly fee record with validation and full audit trail.
 */
export async function adjustMonthlyFee(feeId, { total_fee, due_date, reason }, adminId) {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    throw new AppError('Please provide a reason for adjusting this fee record.', 400);
  }

  return withTransaction(async (connection) => {
    const [rows] = await connection.query(
      'SELECT * FROM monthly_fees WHERE id = ? FOR UPDATE',
      [feeId]
    );
    if (rows.length === 0) {
      throw new AppError('Monthly fee record not found.', 404);
    }

    const current = rows[0];
    const newTotalFee =
      total_fee !== undefined && total_fee !== null
        ? Math.round(Number(total_fee) * 100) / 100
        : Number(current.total_fee);

    if (!Number.isFinite(newTotalFee) || newTotalFee <= 0) {
      throw new AppError('Total fee must be greater than 0.', 400);
    }

    const paidAmount = Number(current.paid_amount);
    if (newTotalFee < paidAmount) {
      throw new AppError(
        `Total fee (₹${newTotalFee}) cannot be less than already paid amount (₹${paidAmount}).`,
        400
      );
    }

    const newDueDate = due_date
      ? normalizeToIsoDate(String(due_date))
      : String(current.due_date).slice(0, 10);

    const balances = computeFeeBalances(newTotalFee, paidAmount);

    await connection.query(
      `UPDATE monthly_fees
       SET total_fee = ?, due_date = ?, outstanding_balance = ?, payment_status = ?
       WHERE id = ?`,
      [
        balances.total_fee,
        newDueDate,
        balances.outstanding_balance,
        balances.payment_status,
        feeId
      ]
    );

    await connection.query(
      `INSERT INTO fee_adjustments (
         monthly_fee_id, student_id, old_total_fee, new_total_fee,
         old_due_date, new_due_date, reason, changed_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        feeId,
        current.student_id,
        current.total_fee,
        balances.total_fee,
        String(current.due_date).slice(0, 10),
        newDueDate,
        cleanReason.slice(0, 500),
        adminId || null
      ]
    );

    const [updatedRows] = await connection.query(
      'SELECT * FROM monthly_fees WHERE id = ? LIMIT 1',
      [feeId]
    );
    return updatedRows[0];
  });
}
