import { pool } from '../config/db.js';
import { getTodayIsoDate } from '../utils/dateUtils.js';
import { generateMissingMonthlyFees } from './feeService.js';

export async function getDashboardSummary() {
  const today = getTodayIsoDate();
  const currentMonth = today.slice(0, 7); // YYYY-MM

  // Ensure current month fee records exist for active students without duplicates
  await generateMissingMonthlyFees(currentMonth);

  // Upcoming window: today through +7 days
  const [yr, mo, dy] = today.split('-').map(Number);
  const upcomingEndDt = new Date(Date.UTC(yr, mo - 1, dy + 7));
  const upcomingEnd = upcomingEndDt.toISOString().slice(0, 10);

  const [
    [activeStudentRows],
    [collectedMonthRows],
    [pendingRows],
    [partialRows],
    [upcomingList],
    [overdueList]
  ] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) AS total_active_students
       FROM students
       WHERE status = 'Active'`
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_collected_this_month
       FROM payments
       WHERE DATE_FORMAT(payment_date, '%Y-%m') = ?`,
      [currentMonth]
    ),
    pool.query(
      `SELECT
         COUNT(*) AS pending_records_count,
         COALESCE(SUM(outstanding_balance), 0) AS total_pending_fees
       FROM monthly_fees
       WHERE payment_status IN ('Pending', 'Partially Paid')
         AND due_date <= ?`,
      [today]
    ),
    pool.query(
      `SELECT
         COUNT(*) AS partially_paid_count,
         COALESCE(SUM(outstanding_balance), 0) AS partially_paid_balance,
         COALESCE(SUM(paid_amount), 0) AS partially_paid_collected
       FROM monthly_fees
       WHERE payment_status = 'Partially Paid'
         AND due_date <= ?`,
      [today]
    ),
    pool.query(
      `SELECT
         mf.id AS fee_id,
         mf.student_id,
         s.student_code,
         s.full_name,
         s.mobile_number,
         s.room_number,
         mf.billing_month,
         mf.due_date,
         mf.total_fee,
         mf.paid_amount,
         mf.outstanding_balance,
         mf.payment_status
       FROM monthly_fees mf
       INNER JOIN students s ON s.id = mf.student_id
       WHERE mf.payment_status IN ('Pending', 'Partially Paid')
         AND s.status = 'Active'
         AND mf.due_date > ?
         AND mf.due_date <= ?
       ORDER BY mf.due_date ASC, s.full_name ASC
       LIMIT 20`,
      [today, upcomingEnd]
    ),
    pool.query(
      `SELECT
         mf.id AS fee_id,
         mf.student_id,
         s.student_code,
         s.full_name,
         s.mobile_number,
         s.room_number,
         mf.billing_month,
         mf.due_date,
         mf.total_fee,
         mf.paid_amount,
         mf.outstanding_balance,
         mf.payment_status
       FROM monthly_fees mf
       INNER JOIN students s ON s.id = mf.student_id
       WHERE mf.payment_status IN ('Pending', 'Partially Paid')
         AND mf.due_date < ?
       ORDER BY mf.due_date ASC, s.full_name ASC
       LIMIT 20`,
      [today]
    )
  ]);

  const upcomingTotal = upcomingList.reduce(
    (sum, item) => sum + Number(item.outstanding_balance || 0),
    0
  );

  return {
    asOfDate: today,
    currentMonth,
    stats: {
      totalActiveStudents: Number(activeStudentRows[0]?.total_active_students || 0),
      totalCollectedThisMonth: Number(
        collectedMonthRows[0]?.total_collected_this_month || 0
      ),
      totalPendingFees: Number(pendingRows[0]?.total_pending_fees || 0),
      pendingRecordsCount: Number(pendingRows[0]?.pending_records_count || 0),
      partiallyPaidFees: Number(partialRows[0]?.partially_paid_balance || 0),
      partiallyPaidCount: Number(partialRows[0]?.partially_paid_count || 0),
      partiallyPaidCollected: Number(partialRows[0]?.partially_paid_collected || 0),
      upcomingPaymentsCount: upcomingList.length,
      upcomingPaymentsTotal: upcomingTotal,
      overduePaymentsCount: overdueList.length
    },
    upcomingPayments: upcomingList,
    overduePayments: overdueList
  };
}
