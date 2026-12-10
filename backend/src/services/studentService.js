import { pool, withTransaction } from '../config/db.js';
import { AppError } from '../middleware/errorHandler.js';
import { getTodayIsoDate, normalizeToIsoDate } from '../utils/dateUtils.js';

export function normalizeMobile(mobile) {
  if (!mobile) return '';
  const digits = String(mobile).replace(/[^\d+]/g, '');
  return digits;
}

export function validateStudentInput(payload, { isUpdate = false } = {}) {
  const fullName = String(payload.full_name ?? payload.fullName ?? '').trim();
  const mobileNumber = normalizeMobile(payload.mobile_number ?? payload.mobileNumber);
  const parentMobileNumber = normalizeMobile(
    payload.parent_mobile_number ?? payload.parentMobileNumber ?? ''
  );
  const roomNumber = String(payload.room_number ?? payload.roomNumber ?? '').trim();
  const rawJoiningDate = payload.joining_date ?? payload.joiningDate;
  const rawLeavingDate = payload.leaving_date ?? payload.leavingDate;
  const rawFee = payload.monthly_fee ?? payload.monthlyFee;
  const monthlyFee = Number(rawFee);
  const status = payload.status === 'Left' ? 'Left' : 'Active';
  const whatsappReminder =
    payload.whatsapp_reminder !== undefined
      ? Boolean(payload.whatsapp_reminder)
      : payload.whatsappReminder !== undefined
      ? Boolean(payload.whatsappReminder)
      : true;
  const voiceCallReminder =
    payload.voice_call_reminder !== undefined
      ? Boolean(payload.voice_call_reminder)
      : payload.voiceCallReminder !== undefined
      ? Boolean(payload.voiceCallReminder)
      : true;
  const voiceCallConsent =
    payload.voice_call_consent !== undefined
      ? Boolean(payload.voice_call_consent)
      : payload.voiceCallConsent !== undefined
      ? Boolean(payload.voiceCallConsent)
      : true;
  const studentCodeRaw = String(payload.student_code ?? payload.studentCode ?? '').trim();
  const notes = payload.notes ? String(payload.notes).trim().slice(0, 500) : null;

  if (!fullName) throw new AppError('Student name is required.', 400);
  if (!mobileNumber || mobileNumber.replace(/\D/g, '').length < 10) {
    throw new AppError('Valid mobile number (at least 10 digits) is required.', 400);
  }
  if (parentMobileNumber && parentMobileNumber.replace(/\D/g, '').length < 10) {
    throw new AppError('Parent mobile number must have at least 10 digits.', 400);
  }
  if (!roomNumber) throw new AppError('Room number is required.', 400);
  if (!rawJoiningDate && !isUpdate) {
    throw new AppError('Joining date is required.', 400);
  }

  let joiningDate;
  try {
    joiningDate = normalizeToIsoDate(String(rawJoiningDate));
  } catch (err) {
    throw new AppError(err.message, 400);
  }

  let leavingDate = null;
  if (rawLeavingDate) {
    try {
      leavingDate = normalizeToIsoDate(String(rawLeavingDate));
    } catch (err) {
      throw new AppError(`Invalid leaving date: ${err.message}`, 400);
    }
    if (leavingDate < joiningDate) {
      throw new AppError('Leaving date cannot be earlier than joining date.', 400);
    }
  } else if (status === 'Left') {
    leavingDate = getTodayIsoDate();
    if (leavingDate < joiningDate) leavingDate = joiningDate;
  }

  if (!Number.isFinite(monthlyFee) || monthlyFee <= 0) {
    throw new AppError('Monthly hostel fee must be a positive amount.', 400);
  }

  return {
    studentCode: studentCodeRaw || null,
    fullName,
    mobileNumber,
    parentMobileNumber: parentMobileNumber || null,
    roomNumber,
    joiningDate,
    leavingDate: status === 'Left' ? leavingDate : null,
    monthlyFee: Math.round(monthlyFee * 100) / 100,
    whatsappReminder: whatsappReminder ? 1 : 0,
    voiceCallReminder: voiceCallReminder ? 1 : 0,
    voiceCallConsent: voiceCallConsent ? 1 : 0,
    status,
    notes
  };
}

async function generateNextStudentCode(connection) {
  const [rows] = await connection.query(
    `SELECT student_code FROM students
     WHERE student_code LIKE 'HST-%'
     ORDER BY id DESC LIMIT 1`
  );
  if (rows.length === 0) return 'HST-001';
  const match = /^HST-(\d+)$/i.exec(rows[0].student_code);
  const nextNum = match ? Number(match[1]) + 1 : Date.now() % 10000;
  return `HST-${String(nextNum).padStart(3, '0')}`;
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function buildStudentSearchCondition(search) {
  const trimmed = String(search || '').trim();
  if (!trimmed) return { sql: '', params: [] };

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const tokenClauses = [];
  const params = [];

  for (const token of tokens) {
    // Allow searching "room 101" or partial names/phones cleanly
    if (tokens.length > 1 && token.toLowerCase() === 'room') {
      continue;
    }
    const likePattern = `%${escapeLike(token)}%`;
    const digitsOnly = token.replace(/\D/g, '');

    if (digitsOnly.length >= 3) {
      const digitPattern = `%${digitsOnly}%`;
      tokenClauses.push(
        `(s.full_name LIKE ? ESCAPE '\\\\'
          OR s.room_number LIKE ? ESCAPE '\\\\'
          OR s.student_code LIKE ? ESCAPE '\\\\'
          OR REPLACE(REPLACE(REPLACE(s.mobile_number, ' ', ''), '-', ''), '+', '') LIKE ?
          OR REPLACE(REPLACE(REPLACE(COALESCE(s.parent_mobile_number, ''), ' ', ''), '-', ''), '+', '') LIKE ?)`
      );
      params.push(likePattern, likePattern, likePattern, digitPattern, digitPattern);
    } else {
      tokenClauses.push(
        `(s.full_name LIKE ? ESCAPE '\\\\'
          OR s.mobile_number LIKE ? ESCAPE '\\\\'
          OR COALESCE(s.parent_mobile_number, '') LIKE ? ESCAPE '\\\\'
          OR s.room_number LIKE ? ESCAPE '\\\\'
          OR s.student_code LIKE ? ESCAPE '\\\\')`
      );
      params.push(likePattern, likePattern, likePattern, likePattern, likePattern);
    }
  }

  // Also support full-string digit match when user types phone with spaces e.g. "98765 43210"
  const fullDigits = trimmed.replace(/\D/g, '');
  if (tokens.length > 1 && fullDigits.length >= 6) {
    const fullDigitPattern = `%${fullDigits}%`;
    return {
      sql: `((${tokenClauses.join(' AND ')}) OR REPLACE(REPLACE(REPLACE(s.mobile_number, ' ', ''), '-', ''), '+', '') LIKE ? OR REPLACE(REPLACE(REPLACE(COALESCE(s.parent_mobile_number, ''), ' ', ''), '-', ''), '+', '') LIKE ?)`,
      params: [...params, fullDigitPattern, fullDigitPattern]
    };
  }

  if (tokenClauses.length === 0) {
    return { sql: '', params: [] };
  }

  return {
    sql: `(${tokenClauses.join(' AND ')})`,
    params
  };
}

export async function listStudents({ search = '', status = 'All', limit = null } = {}) {
  const conditions = [];
  const params = [];

  if (status === 'Active' || status === 'Left') {
    conditions.push('s.status = ?');
    params.push(status);
  }

  const searchCond = buildStudentSearchCondition(search);
  if (searchCond.sql) {
    conditions.push(searchCond.sql);
    params.push(...searchCond.params);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const today = getTodayIsoDate();
  const limitClause = limit && Number(limit) > 0 ? `LIMIT ${Math.min(200, Math.floor(Number(limit)))}` : '';

  const [rows] = await pool.query(
    `SELECT
       s.*,
       COALESCE(
         s.leaving_date,
         (SELECT MAX(h.event_date) FROM student_status_history h
          WHERE h.student_id = s.id AND h.event_type = 'Left')
       ) AS latest_leaving_date,
       COALESCE(SUM(CASE WHEN mf.due_date <= ? THEN mf.outstanding_balance ELSE 0 END), 0) AS total_outstanding,
       COALESCE(SUM(mf.paid_amount), 0) AS total_paid
     FROM students s
     LEFT JOIN monthly_fees mf ON mf.student_id = s.id
     ${whereClause}
     GROUP BY s.id
     ORDER BY s.status ASC, s.full_name ASC
     ${limitClause}`,
    [today, ...params]
  );

  return rows;
}

export async function getStudentById(studentId) {
  const [rows] = await pool.query('SELECT * FROM students WHERE id = ? LIMIT 1', [
    studentId
  ]);
  if (rows.length === 0) {
    throw new AppError('Student not found.', 404);
  }
  return rows[0];
}

export async function createStudent(payload, onAfterCreate = null, adminId = null) {
  const data = validateStudentInput(payload);

  return withTransaction(async (connection) => {
    const studentCode = data.studentCode || (await generateNextStudentCode(connection));

    const [dupCode] = await connection.query(
      'SELECT id FROM students WHERE student_code = ? LIMIT 1',
      [studentCode]
    );
    if (dupCode.length > 0) {
      throw new AppError(`Student ID "${studentCode}" already exists.`, 409);
    }

    const [result] = await connection.query(
      `INSERT INTO students (
         student_code, full_name, mobile_number, parent_mobile_number,
         room_number, joining_date, leaving_date, monthly_fee,
         whatsapp_reminder, voice_call_reminder, voice_call_consent, status, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentCode,
        data.fullName,
        data.mobileNumber,
        data.parentMobileNumber,
        data.roomNumber,
        data.joiningDate,
        data.leavingDate,
        data.monthlyFee,
        data.whatsappReminder,
        data.voiceCallReminder,
        data.voiceCallConsent,
        data.status,
        data.notes
      ]
    );

    const [createdRows] = await connection.query(
      'SELECT * FROM students WHERE id = ? LIMIT 1',
      [result.insertId]
    );
    const created = createdRows[0];

    await connection.query(
      `INSERT INTO student_status_history (
         student_id, event_type, event_date, reason, created_by
       ) VALUES (?, 'Joined', ?, ?, ?)`,
      [created.id, created.joining_date, 'Initial hostel admission', adminId]
    );

    if (created.status === 'Left' && created.leaving_date) {
      await connection.query(
        `INSERT INTO student_status_history (
           student_id, event_type, event_date, reason, created_by
         ) VALUES (?, 'Left', ?, ?, ?)`,
        [created.id, created.leaving_date, 'Marked left on creation', adminId]
      );
    }

    if (onAfterCreate) {
      await onAfterCreate(connection, created);
    }

    return created;
  });
}

export async function updateStudent(studentId, payload) {
  const data = validateStudentInput(payload, { isUpdate: true });

  return withTransaction(async (connection) => {
    const [existingRows] = await connection.query(
      'SELECT * FROM students WHERE id = ? LIMIT 1',
      [studentId]
    );
    if (existingRows.length === 0) {
      throw new AppError('Student not found.', 404);
    }
    const existing = existingRows[0];
    const finalCode = data.studentCode || existing.student_code;

    if (finalCode !== existing.student_code) {
      const [dup] = await connection.query(
        'SELECT id FROM students WHERE student_code = ? AND id <> ? LIMIT 1',
        [finalCode, studentId]
      );
      if (dup.length > 0) {
        throw new AppError(`Student ID "${finalCode}" already exists.`, 409);
      }
    }

    await connection.query(
      `UPDATE students SET
         student_code = ?,
         full_name = ?,
         mobile_number = ?,
         parent_mobile_number = ?,
         room_number = ?,
         joining_date = ?,
         leaving_date = ?,
         monthly_fee = ?,
         whatsapp_reminder = ?,
         voice_call_reminder = ?,
         voice_call_consent = ?,
         status = ?,
         notes = ?
       WHERE id = ?`,
      [
        finalCode,
        data.fullName,
        data.mobileNumber,
        data.parentMobileNumber,
        data.roomNumber,
        data.joiningDate,
        data.leavingDate,
        data.monthlyFee,
        data.whatsappReminder,
        data.voiceCallReminder,
        data.voiceCallConsent,
        data.status,
        data.notes,
        studentId
      ]
    );

    const [updated] = await connection.query(
      'SELECT * FROM students WHERE id = ? LIMIT 1',
      [studentId]
    );
    return updated[0];
  });
}

export async function markStudentLeft(studentId, leavingInput = null, adminId = null) {
  const rawDate =
    leavingInput && typeof leavingInput === 'object'
      ? leavingInput.leaving_date ?? leavingInput.leavingDate ?? null
      : leavingInput;
  const reason =
    leavingInput && typeof leavingInput === 'object' && leavingInput.reason
      ? String(leavingInput.reason).trim().slice(0, 500)
      : null;

  const leavingDate = rawDate ? normalizeToIsoDate(String(rawDate)) : getTodayIsoDate();

  return withTransaction(async (connection) => {
    const [rows] = await connection.query(
      'SELECT * FROM students WHERE id = ? FOR UPDATE',
      [studentId]
    );
    if (rows.length === 0) {
      throw new AppError('Student not found.', 404);
    }
    const student = rows[0];
    if (student.status === 'Left') {
      throw new AppError('Student is already marked as Left.', 400);
    }

    const effectiveCycleStart = student.rejoining_date
      ? String(student.rejoining_date).slice(0, 10)
      : String(student.joining_date).slice(0, 10);

    if (leavingDate < effectiveCycleStart) {
      throw new AppError(
        'Leaving date cannot be earlier than the joining/rejoining date.',
        400
      );
    }

    await connection.query(
      `UPDATE students
       SET status = 'Left', leaving_date = ?, whatsapp_reminder = 0, voice_call_reminder = 0
       WHERE id = ?`,
      [leavingDate, studentId]
    );

    await connection.query(
      `INSERT INTO student_status_history (
         student_id, event_type, event_date, reason, created_by
       ) VALUES (?, 'Left', ?, ?, ?)`,
      [studentId, leavingDate, reason, adminId]
    );

    const [updated] = await connection.query(
      'SELECT * FROM students WHERE id = ? LIMIT 1',
      [studentId]
    );
    return updated[0];
  });
}

export async function rejoinStudent(
  studentId,
  payload = {},
  adminId = null,
  onAfterRejoin = null
) {
  const rawRejoinDate =
    payload.rejoining_date ?? payload.rejoiningDate ?? getTodayIsoDate();
  const rejoiningDate = normalizeToIsoDate(String(rawRejoinDate));
  const reason = payload.reason ? String(payload.reason).trim().slice(0, 500) : null;

  return withTransaction(async (connection) => {
    const [rows] = await connection.query(
      'SELECT * FROM students WHERE id = ? FOR UPDATE',
      [studentId]
    );
    if (rows.length === 0) {
      throw new AppError('Student not found.', 404);
    }
    const student = rows[0];
    if (student.status !== 'Left') {
      throw new AppError('Only a Left/Inactive student can be rejoined.', 400);
    }

    const latestLeftDate = student.leaving_date
      ? String(student.leaving_date).slice(0, 10)
      : null;
    if (latestLeftDate && rejoiningDate < latestLeftDate) {
      throw new AppError(
        `Rejoining date (${rejoiningDate}) cannot be earlier than leaving date (${latestLeftDate}).`,
        400
      );
    }

    const nextRoom =
      payload.room_number !== undefined && String(payload.room_number).trim()
        ? String(payload.room_number).trim()
        : student.room_number;
    const nextMonthlyFee =
      payload.monthly_fee !== undefined && payload.monthly_fee !== '' && payload.monthly_fee !== null
        ? Math.round(Number(payload.monthly_fee) * 100) / 100
        : Number(student.monthly_fee);

    if (!Number.isFinite(nextMonthlyFee) || nextMonthlyFee <= 0) {
      throw new AppError('Monthly hostel fee must be a positive amount.', 400);
    }

    // Reminders remain OFF after rejoining unless explicitly enabled by admin
    const enableWhatsapp = Boolean(
      payload.whatsapp_reminder ?? payload.enable_whatsapp ?? false
    );
    const enableVoiceCall = Boolean(
      payload.voice_call_reminder ?? payload.enable_voice_call ?? false
    );

    await connection.query(
      `UPDATE students
       SET status = 'Active',
           rejoining_date = ?,
           leaving_date = NULL,
           room_number = ?,
           monthly_fee = ?,
           whatsapp_reminder = ?,
           voice_call_reminder = ?
       WHERE id = ?`,
      [
        rejoiningDate,
        nextRoom,
        nextMonthlyFee,
        enableWhatsapp ? 1 : 0,
        enableVoiceCall ? 1 : 0,
        studentId
      ]
    );

    await connection.query(
      `INSERT INTO student_status_history (
         student_id, event_type, event_date, reason, created_by
       ) VALUES (?, 'Rejoined', ?, ?, ?)`,
      [studentId, rejoiningDate, reason, adminId]
    );

    const [updatedRows] = await connection.query(
      'SELECT * FROM students WHERE id = ? LIMIT 1',
      [studentId]
    );
    const updated = updatedRows[0];

    if (onAfterRejoin) {
      await onAfterRejoin(connection, updated);
    }

    return updated;
  });
}

export async function toggleStudentWhatsapp(studentId, enabled) {
  const student = await getStudentById(studentId);
  if (enabled && student.status === 'Left') {
    throw new AppError(
      'Cannot enable WhatsApp reminders while student is Left. Rejoin the student first.',
      400
    );
  }
  await pool.query('UPDATE students SET whatsapp_reminder = ? WHERE id = ?', [
    enabled ? 1 : 0,
    studentId
  ]);
  return getStudentById(studentId);
}

export async function toggleStudentVoiceCall(studentId, { enabled, consent } = {}) {
  const student = await getStudentById(studentId);
  if (enabled === true && student.status === 'Left') {
    throw new AppError(
      'Cannot enable Voice Call reminders while student is Left. Rejoin the student first.',
      400
    );
  }
  const updates = [];
  const params = [];
  if (enabled !== undefined) {
    updates.push('voice_call_reminder = ?');
    params.push(enabled ? 1 : 0);
  }
  if (consent !== undefined) {
    updates.push('voice_call_consent = ?');
    params.push(consent ? 1 : 0);
  }
  if (updates.length === 0) {
    return student;
  }
  params.push(studentId);
  await pool.query(`UPDATE students SET ${updates.join(', ')} WHERE id = ?`, params);
  return getStudentById(studentId);
}

export async function getStudentFeeHistory(studentId) {
  const student = await getStudentById(studentId);

  const [[monthlyFees], [payments], [adjustments], [reminders], [statusHistory]] =
    await Promise.all([
      pool.query(
        `SELECT * FROM monthly_fees
         WHERE student_id = ?
         ORDER BY billing_month DESC`,
        [studentId]
      ),
      pool.query(
        `SELECT p.*, mf.billing_month
         FROM payments p
         INNER JOIN monthly_fees mf ON mf.id = p.monthly_fee_id
         WHERE p.student_id = ?
         ORDER BY p.payment_date DESC, p.id DESC`,
        [studentId]
      ),
      pool.query(
        `SELECT fa.*, mf.billing_month, a.name AS changed_by_name
         FROM fee_adjustments fa
         INNER JOIN monthly_fees mf ON mf.id = fa.monthly_fee_id
         LEFT JOIN admins a ON a.id = fa.changed_by
         WHERE fa.student_id = ?
         ORDER BY fa.created_at DESC`,
        [studentId]
      ),
      pool.query(
        `SELECT rl.*, mf.billing_month
         FROM reminder_logs rl
         INNER JOIN monthly_fees mf ON mf.id = rl.monthly_fee_id
         WHERE rl.student_id = ?
         ORDER BY rl.sent_at DESC
         LIMIT 30`,
        [studentId]
      ),
      pool.query(
        `SELECT h.*, a.name AS created_by_name
         FROM student_status_history h
         LEFT JOIN admins a ON a.id = h.created_by
         WHERE h.student_id = ?
         ORDER BY h.event_date ASC, h.id ASC`,
        [studentId]
      )
    ]);

  const today = getTodayIsoDate();
  const rejoinDate = student.rejoining_date
    ? String(student.rejoining_date).slice(0, 10)
    : null;

  const enrichedFees = monthlyFees.map((row) => {
    const dueDate = String(row.due_date || '').slice(0, 10);
    const isUpcoming = dueDate > today && row.payment_status !== 'Paid';
    const stayPeriod = rejoinDate
      ? dueDate < rejoinDate
        ? 'Before Rejoin'
        : 'After Rejoin'
      : 'Current Stay';
    return { ...row, is_upcoming: isUpcoming, stay_period: stayPeriod };
  });

  const totals = enrichedFees.reduce(
    (acc, row) => {
      if (row.is_upcoming) {
        acc.upcomingScheduled += Number(row.outstanding_balance || 0);
      } else {
        acc.totalFee += Number(row.total_fee || 0);
        acc.totalPaid += Number(row.paid_amount || 0);
        acc.totalOutstanding += Number(row.outstanding_balance || 0);
        if (row.stay_period === 'Before Rejoin') {
          acc.previousStayOutstanding += Number(row.outstanding_balance || 0);
        } else {
          acc.currentStayOutstanding += Number(row.outstanding_balance || 0);
        }
      }
      return acc;
    },
    {
      totalFee: 0,
      totalPaid: 0,
      totalOutstanding: 0,
      previousStayOutstanding: 0,
      currentStayOutstanding: 0,
      upcomingScheduled: 0
    }
  );

  return {
    asOfDate: today,
    student,
    totals,
    monthlyFees: enrichedFees,
    payments,
    adjustments,
    reminders,
    statusHistory
  };
}
