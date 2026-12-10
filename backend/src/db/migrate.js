import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);

async function columnExists(connection, tableName, columnName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [env.db.database, tableName, columnName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

async function indexExists(connection, tableName, indexName) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [env.db.database, tableName, indexName]
  );
  return Number(rows[0]?.cnt || 0) > 0;
}

export async function runMigrations() {
  const isLocalHost = env.db.host === '127.0.0.1' || env.db.host === 'localhost';
  const connection = await mysql.createConnection({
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
    // 1. Students table: add independent voice_call_reminder and voice_call_consent flags
    if (!(await columnExists(connection, 'students', 'voice_call_reminder'))) {
      await connection.query(
        `ALTER TABLE students
         ADD COLUMN voice_call_reminder TINYINT(1) NOT NULL DEFAULT 1
         AFTER whatsapp_reminder`
      );
    }

    if (!(await columnExists(connection, 'students', 'voice_call_consent'))) {
      await connection.query(
        `ALTER TABLE students
         ADD COLUMN voice_call_consent TINYINT(1) NOT NULL DEFAULT 1
         AFTER voice_call_reminder`
      );
    }

    if (!(await columnExists(connection, 'students', 'rejoining_date'))) {
      await connection.query(
        `ALTER TABLE students
         ADD COLUMN rejoining_date DATE NULL
         AFTER leaving_date`
      );
    }

    // Student Leave & Rejoin History table
    await connection.query(`
      CREATE TABLE IF NOT EXISTS student_status_history (
        id INT AUTO_INCREMENT PRIMARY KEY,
        student_id INT NOT NULL,
        event_type ENUM('Joined', 'Left', 'Rejoined') NOT NULL,
        event_date DATE NOT NULL,
        reason VARCHAR(500) NULL,
        created_by INT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_status_history_student_date (student_id, event_date, id),
        CONSTRAINT fk_status_history_student
          FOREIGN KEY (student_id) REFERENCES students(id)
          ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT fk_status_history_admin
          FOREIGN KEY (created_by) REFERENCES admins(id)
          ON DELETE SET NULL ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    // Backfill initial Joined / Left history for any pre-existing students missing history rows
    await connection.query(`
      INSERT INTO student_status_history (student_id, event_type, event_date, reason)
      SELECT s.id, 'Joined', s.joining_date, 'Initial hostel admission'
      FROM students s
      WHERE NOT EXISTS (
        SELECT 1 FROM student_status_history h
        WHERE h.student_id = s.id AND h.event_type = 'Joined'
      )
    `);

    await connection.query(`
      INSERT INTO student_status_history (student_id, event_type, event_date, reason)
      SELECT s.id, 'Left', s.leaving_date, 'Left hostel'
      FROM students s
      WHERE s.status = 'Left'
        AND s.leaving_date IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM student_status_history h
          WHERE h.student_id = s.id AND h.event_type = 'Left'
        )
    `);

    // 2. Voice settings table (audio metadata + global toggle; never stores audio blobs)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS voice_settings (
        id TINYINT UNSIGNED NOT NULL PRIMARY KEY DEFAULT 1,
        voice_calls_enabled TINYINT(1) NOT NULL DEFAULT 0,
        recording_status ENUM('Not Recorded', 'Saved') NOT NULL DEFAULT 'Not Recorded',
        file_name VARCHAR(255) NULL,
        storage_path VARCHAR(500) NULL,
        mime_type VARCHAR(100) NULL,
        file_size_bytes INT NULL,
        duration_seconds DECIMAL(8, 2) NULL,
        playback_format VARCHAR(20) NULL,
        playback_storage_path VARCHAR(500) NULL,
        max_retries TINYINT UNSIGNED NOT NULL DEFAULT 2,
        last_call_status VARCHAR(50) NULL,
        last_call_at TIMESTAMP NULL,
        last_call_error VARCHAR(500) NULL,
        updated_by INT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        CONSTRAINT fk_voice_settings_admin
          FOREIGN KEY (updated_by) REFERENCES admins(id)
          ON DELETE SET NULL ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await connection.query(
      `INSERT IGNORE INTO voice_settings (id, voice_calls_enabled, recording_status)
       VALUES (1, 0, 'Not Recorded')`
    );

    // 3. Reuse reminder_logs for both WhatsApp and Voice channels safely
    if (!(await columnExists(connection, 'reminder_logs', 'channel'))) {
      await connection.query(
        `ALTER TABLE reminder_logs
         ADD COLUMN channel ENUM('whatsapp', 'voice') NOT NULL DEFAULT 'whatsapp'
         AFTER id`
      );
    }

    if (!(await columnExists(connection, 'reminder_logs', 'retry_count'))) {
      await connection.query(
        `ALTER TABLE reminder_logs
         ADD COLUMN retry_count TINYINT UNSIGNED NOT NULL DEFAULT 0
         AFTER error_message`
      );
    }

    if (!(await columnExists(connection, 'reminder_logs', 'call_duration_seconds'))) {
      await connection.query(
        `ALTER TABLE reminder_logs
         ADD COLUMN call_duration_seconds INT NULL
         AFTER retry_count`
      );
    }

    // Allow nullable student_id / monthly_fee_id for admin Test Call logs while keeping FK constraints
    await connection.query(`
      ALTER TABLE reminder_logs
      MODIFY COLUMN student_id INT NULL,
      MODIFY COLUMN monthly_fee_id INT NULL,
      MODIFY COLUMN reminder_type ENUM('Upcoming', 'Due Today', 'Overdue', 'Manual', 'Test') NOT NULL DEFAULT 'Due Today',
      MODIFY COLUMN status ENUM(
        'Sent',
        'Failed',
        'Skipped',
        'Not Configured',
        'Queued',
        'Ringing',
        'Completed',
        'No Answer',
        'Busy'
      ) NOT NULL
    `);

    if (!(await indexExists(connection, 'reminder_logs', 'idx_reminder_logs_channel_date'))) {
      await connection.query(
        `ALTER TABLE reminder_logs
         ADD INDEX idx_reminder_logs_channel_date (channel, monthly_fee_id, reminder_date)`
      );
    }

    console.log('Database migrations verified and applied successfully.');
  } finally {
    await connection.end();
  }
}

if (process.argv[1] === __filename) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}
