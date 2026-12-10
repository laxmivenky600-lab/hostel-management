import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  formatBillingMonthLabel,
  formatToDDMMYYYY,
  getTodayIsoDate
} from '../utils/dateUtils.js';

export function isWhatsappConfigured() {
  return Boolean(
    env.whatsapp.accessToken &&
      env.whatsapp.accessToken.trim() &&
      env.whatsapp.phoneNumberId &&
      env.whatsapp.phoneNumberId.trim()
  );
}

export function getWhatsappConfigStatus() {
  return {
    configured: isWhatsappConfigured(),
    apiVersion: env.whatsapp.apiVersion,
    templateName: env.whatsapp.templateName,
    templateLang: env.whatsapp.templateLang,
    useTemplate: env.whatsapp.useTemplate
  };
}

/**
 * Formats Indian mobile number to E.164 digits without '+' (defaults 10-digit numbers to India '91').
 */
export function formatWhatsappRecipient(mobile) {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildReminderMessagePreview({
  studentName,
  billingMonth,
  dueDate,
  outstandingBalance
}) {
  const monthLabel = formatBillingMonthLabel(billingMonth);
  const dueFormatted = formatToDDMMYYYY(dueDate);
  const amountFormatted = `₹${Number(outstandingBalance).toLocaleString('en-IN')}`;
  return `Dear ${studentName}, your hostel fee of ${amountFormatted} for ${monthLabel} (Due Date: ${dueFormatted}) is pending. Please pay at your earliest convenience. Thank you.`;
}

async function sendViaCloudApi({ to, studentName, billingMonth, dueDate, outstandingBalance, textPreview }) {
  const url = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;

  const monthLabel = formatBillingMonthLabel(billingMonth);
  const dueFormatted = formatToDDMMYYYY(dueDate);
  const amountText = `₹${Number(outstandingBalance).toLocaleString('en-IN')}`;

  const payload = env.whatsapp.useTemplate
    ? {
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: env.whatsapp.templateName,
          language: { code: env.whatsapp.templateLang },
          components: [
            {
              type: 'body',
              parameters: [
                { type: 'text', text: studentName },
                { type: 'text', text: amountText },
                { type: 'text', text: monthLabel },
                { type: 'text', text: dueFormatted }
              ]
            }
          ]
        }
      }
    : {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: textPreview }
      };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.whatsapp.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = json?.error?.message || `WhatsApp API error (${response.status})`;
    throw new Error(errMsg);
  }

  return json?.messages?.[0]?.id || null;
}

/**
 * Finds all unpaid/partial fees eligible for WhatsApp reminders (including previous unpaid months).
 * Stops automatically when outstanding_balance === 0 or payment_status === 'Paid'.
 */
export async function getEligibleUnpaidFeesForReminders() {
  const today = getTodayIsoDate();
  const [rows] = await pool.query(
    `SELECT
       mf.*,
       s.student_code,
       s.full_name,
       s.mobile_number,
       s.room_number,
       s.whatsapp_reminder,
       s.status AS student_status,
       EXISTS(
         SELECT 1 FROM reminder_logs rl
         WHERE rl.monthly_fee_id = mf.id
           AND rl.channel = 'whatsapp'
           AND rl.reminder_date = ?
           AND rl.status = 'Sent'
       ) AS already_sent_today
     FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     WHERE mf.payment_status IN ('Pending', 'Partially Paid')
       AND mf.outstanding_balance > 0
       AND s.status = 'Active'
       AND s.whatsapp_reminder = 1
       AND mf.due_date <= ?
     ORDER BY mf.due_date ASC, s.full_name ASC`,
    [today, today]
  );
  return rows;
}

export async function sendReminderForFee(feeId, { reminderType = 'Manual' } = {}) {
  const today = getTodayIsoDate();

  const [rows] = await pool.query(
    `SELECT
       mf.*,
       s.full_name,
       s.mobile_number,
       s.whatsapp_reminder,
       s.status AS student_status
     FROM monthly_fees mf
     INNER JOIN students s ON s.id = mf.student_id
     WHERE mf.id = ? LIMIT 1`,
    [feeId]
  );

  if (rows.length === 0) {
    throw new AppError('Monthly fee record not found.', 404);
  }

  const fee = rows[0];
  if (fee.student_status !== 'Active') {
    throw new AppError('Student is inactive (Left). WhatsApp reminders are stopped.', 400);
  }
  if (fee.payment_status === 'Paid' || Number(fee.outstanding_balance) <= 0) {
    throw new AppError('This month is already fully paid. No reminder needed.', 400);
  }
  if (!fee.whatsapp_reminder) {
    throw new AppError('WhatsApp reminders are turned OFF for this student.', 400);
  }

  // Prevent duplicate reminder on the same day for the same fee record
  const [dupLogs] = await pool.query(
    `SELECT id FROM reminder_logs
     WHERE monthly_fee_id = ? AND channel = 'whatsapp' AND reminder_date = ? AND status = 'Sent'
     LIMIT 1`,
    [fee.id, today]
  );
  if (dupLogs.length > 0) {
    throw new AppError(
      'A reminder for this month was already sent today. Duplicate skipped.',
      409
    );
  }

  const recipient = formatWhatsappRecipient(fee.mobile_number);
  const preview = buildReminderMessagePreview({
    studentName: fee.full_name,
    billingMonth: fee.billing_month,
    dueDate: fee.due_date,
    outstandingBalance: fee.outstanding_balance
  });

  if (!isWhatsappConfigured()) {
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, error_message, reminder_date
       ) VALUES ('whatsapp', ?, ?, ?, ?, ?, ?, 'Not Configured', ?, ?)`,
      [
        fee.student_id,
        fee.id,
        recipient,
        reminderType,
        env.whatsapp.useTemplate ? env.whatsapp.templateName : null,
        preview,
        'WhatsApp Business Cloud API credentials are not configured in backend .env.',
        today
      ]
    );
    throw new AppError(
      'WhatsApp Business Cloud API is not configured yet. Please add WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in backend/.env.',
      503
    );
  }

  try {
    const providerMessageId = await sendViaCloudApi({
      to: recipient,
      studentName: fee.full_name,
      billingMonth: fee.billing_month,
      dueDate: fee.due_date,
      outstandingBalance: fee.outstanding_balance,
      textPreview: preview
    });

    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, provider_message_id, reminder_date
       ) VALUES ('whatsapp', ?, ?, ?, ?, ?, ?, 'Sent', ?, ?)`,
      [
        fee.student_id,
        fee.id,
        recipient,
        reminderType,
        env.whatsapp.useTemplate ? env.whatsapp.templateName : null,
        preview,
        providerMessageId,
        today
      ]
    );

    return {
      status: 'Sent',
      providerMessageId,
      recipient,
      preview
    };
  } catch (err) {
    await pool.query(
      `INSERT INTO reminder_logs (
         channel, student_id, monthly_fee_id, recipient_mobile, reminder_type,
         template_name, message_preview, status, error_message, reminder_date
       ) VALUES ('whatsapp', ?, ?, ?, ?, ?, ?, 'Failed', ?, ?)`,
      [
        fee.student_id,
        fee.id,
        recipient,
        reminderType,
        env.whatsapp.useTemplate ? env.whatsapp.templateName : null,
        preview,
        err.message,
        today
      ]
    );
    throw new AppError(`WhatsApp send failed: ${err.message}`, 502);
  }
}

export async function runDueRemindersJob() {
  if (!isWhatsappConfigured()) {
    return {
      configured: false,
      eligibleCount: 0,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      message:
        'WhatsApp Business Cloud API credentials are not configured. No messages were sent.'
    };
  }

  const today = getTodayIsoDate();
  const eligible = await getEligibleUnpaidFeesForReminders();
  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const fee of eligible) {
    if (fee.already_sent_today) {
      skippedCount += 1;
      continue;
    }

    const reminderType = fee.due_date === today ? 'Due Today' : 'Overdue';
    try {
      await sendReminderForFee(fee.id, { reminderType });
      sentCount += 1;
    } catch {
      failedCount += 1;
    }
  }

  return {
    configured: true,
    eligibleCount: eligible.length,
    sentCount,
    skippedCount,
    failedCount,
    message: `Processed ${eligible.length} due fee(s): ${sentCount} sent, ${skippedCount} already sent today, ${failedCount} failed.`
  };
}

export async function listReminderLogs(limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const [rows] = await pool.query(
    `SELECT
       rl.*,
       s.full_name,
       s.room_number,
       mf.billing_month,
       mf.outstanding_balance
     FROM reminder_logs rl
     INNER JOIN students s ON s.id = rl.student_id
     INNER JOIN monthly_fees mf ON mf.id = rl.monthly_fee_id
     WHERE rl.channel = 'whatsapp'
     ORDER BY rl.sent_at DESC, rl.id DESC
     LIMIT ?`,
    [safeLimit]
  );
  return rows;
}
