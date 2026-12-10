import { pool, withTransaction } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { getTodayIsoDate, normalizeToIsoDate } from '../utils/dateUtils.js';
import { computeFeeBalances } from './feeService.js';

const ALLOWED_METHODS = new Set(['Cash', 'UPI', 'Bank Transfer']);

export function validatePaymentInput(payload) {
  const studentId = Number(payload.student_id ?? payload.studentId);
  const monthlyFeeId = Number(payload.monthly_fee_id ?? payload.monthlyFeeId);
  const amount = Math.round(Number(payload.amount) * 100) / 100;
  const rawDate = payload.payment_date ?? payload.paymentDate ?? getTodayIsoDate();
  const paymentMethod = String(payload.payment_method ?? payload.paymentMethod ?? '').trim();
  const notes = payload.notes ? String(payload.notes).trim().slice(0, 500) : null;
  const idempotencyKey = payload.idempotency_key ?? payload.idempotencyKey ?? null;

  if (!Number.isInteger(studentId) || studentId <= 0) {
    throw new AppError('Please select a valid student.', 400);
  }
  if (!Number.isInteger(monthlyFeeId) || monthlyFeeId <= 0) {
    throw new AppError('Please select a specific monthly fee record.', 400);
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError('Payment amount must be greater than ₹0.', 400);
  }
  if (!ALLOWED_METHODS.has(paymentMethod)) {
    throw new AppError('Payment method must be Cash, UPI, or Bank Transfer.', 400);
  }

  let paymentDate;
  try {
    paymentDate = normalizeToIsoDate(String(rawDate));
  } catch (err) {
    throw new AppError(`Invalid payment date: ${err.message}`, 400);
  }

  return {
    studentId,
    monthlyFeeId,
    amount,
    paymentDate,
    paymentMethod,
    notes,
    idempotencyKey: idempotencyKey ? String(idempotencyKey).slice(0, 64) : null
  };
}

/**
 * Records a payment strictly inside a MySQL transaction with row-level locking (FOR UPDATE)
 * to prevent race conditions, overpayments, or mixing across billing months.
 */
export async function recordPayment(payload, adminId = null) {
  const data = validatePaymentInput(payload);

  return withTransaction(async (connection) => {
    // 1. Idempotency check to block accidental double-submit
    if (data.idempotencyKey) {
      const [existingByKey] = await connection.query(
        'SELECT id FROM payments WHERE idempotency_key = ? LIMIT 1',
        [data.idempotencyKey]
      );
      if (existingByKey.length > 0) {
        throw new AppError(
          'Duplicate payment submission blocked. This payment was already saved.',
          409
        );
      }
    }

    // 2. Lock the target monthly_fee row
    const [feeRows] = await connection.query(
      'SELECT * FROM monthly_fees WHERE id = ? FOR UPDATE',
      [data.monthlyFeeId]
    );
    if (feeRows.length === 0) {
      throw new AppError('Monthly fee record not found.', 404);
    }

    const fee = feeRows[0];

    // 3. Ensure fee belongs to the selected student
    if (Number(fee.student_id) !== data.studentId) {
      throw new AppError(
        'Selected monthly fee record does not belong to the selected student.',
        400
      );
    }

    const currentBalance = Math.round(Number(fee.outstanding_balance) * 100) / 100;
    if (currentBalance <= 0 || fee.payment_status === 'Paid') {
      throw new AppError(
        `Fee for ${fee.billing_month} is already fully paid.`,
        400
      );
    }

    if (data.amount > currentBalance) {
      throw new AppError(
        `Payment amount (₹${data.amount}) exceeds remaining balance (₹${currentBalance}) for ${fee.billing_month}.`,
        400
      );
    }

    // 4. Short-window duplicate guard (identical amount/method/date/fee within 30s)
    const [recentDup] = await connection.query(
      `SELECT id FROM payments
       WHERE monthly_fee_id = ? AND amount = ? AND payment_date = ? AND payment_method = ?
         AND created_at >= (NOW() - INTERVAL 30 SECOND)
       LIMIT 1`,
      [data.monthlyFeeId, data.amount, data.paymentDate, data.paymentMethod]
    );
    if (recentDup.length > 0) {
      throw new AppError(
        'An identical payment for this month was just recorded seconds ago. Please verify payment history before trying again.',
        409
      );
    }

    // 5. Insert payment record
    const [insertResult] = await connection.query(
      `INSERT INTO payments (
         student_id, monthly_fee_id, amount, payment_date,
         payment_method, notes, idempotency_key, recorded_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.studentId,
        data.monthlyFeeId,
        data.amount,
        data.paymentDate,
        data.paymentMethod,
        data.notes,
        data.idempotencyKey,
        adminId
      ]
    );

    // 6. Recompute & update ONLY this monthly_fee row
    const newPaidAmount = Math.round((Number(fee.paid_amount) + data.amount) * 100) / 100;
    const updatedBalances = computeFeeBalances(fee.total_fee, newPaidAmount);

    await connection.query(
      `UPDATE monthly_fees
       SET paid_amount = ?, outstanding_balance = ?, payment_status = ?
       WHERE id = ?`,
      [
        updatedBalances.paid_amount,
        updatedBalances.outstanding_balance,
        updatedBalances.payment_status,
        fee.id
      ]
    );

    const [[paymentRecord], [updatedFee]] = await Promise.all([
      connection.query('SELECT * FROM payments WHERE id = ? LIMIT 1', [
        insertResult.insertId
      ]),
      connection.query('SELECT * FROM monthly_fees WHERE id = ? LIMIT 1', [fee.id])
    ]);

    return {
      payment: paymentRecord[0],
      monthlyFee: updatedFee[0]
    };
  });
}

export async function listRecentPayments({ limit = 50, studentId = null } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const params = [];
  let whereClause = '';
  if (studentId) {
    whereClause = 'WHERE p.student_id = ?';
    params.push(Number(studentId));
  }
  params.push(safeLimit);

  const [rows] = await pool.query(
    `SELECT
       p.*,
       s.student_code,
       s.full_name,
       s.room_number,
       mf.billing_month,
       mf.total_fee,
       mf.outstanding_balance,
       mf.payment_status
     FROM payments p
     INNER JOIN students s ON s.id = p.student_id
     INNER JOIN monthly_fees mf ON mf.id = p.monthly_fee_id
     ${whereClause}
     ORDER BY p.payment_date DESC, p.id DESC
     LIMIT ?`,
    params
  );

  return rows;
}
