CREATE DATABASE IF NOT EXISTS hostel_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE hostel_management;

-- 1. Admins table
CREATE TABLE IF NOT EXISTS admins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_admins_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Students table
CREATE TABLE IF NOT EXISTS students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_code VARCHAR(30) NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  mobile_number VARCHAR(20) NOT NULL,
  parent_mobile_number VARCHAR(20) NULL,
  room_number VARCHAR(30) NOT NULL,
  joining_date DATE NOT NULL,
  leaving_date DATE NULL,
  rejoining_date DATE NULL,
  monthly_fee DECIMAL(10, 2) NOT NULL,
  whatsapp_reminder TINYINT(1) NOT NULL DEFAULT 1,
  voice_call_reminder TINYINT(1) NOT NULL DEFAULT 1,
  voice_call_consent TINYINT(1) NOT NULL DEFAULT 1,
  status ENUM('Active', 'Left') NOT NULL DEFAULT 'Active',
  notes VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_students_code (student_code),
  INDEX idx_students_status (status),
  INDEX idx_students_name (full_name),
  INDEX idx_students_mobile (mobile_number),
  INDEX idx_students_room (room_number),
  INDEX idx_students_joining_date (joining_date),
  CONSTRAINT chk_students_monthly_fee CHECK (monthly_fee >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Monthly Fees table (one independent record per student per billing_month)
CREATE TABLE IF NOT EXISTS monthly_fees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  billing_month CHAR(7) NOT NULL COMMENT 'Format: YYYY-MM',
  due_date DATE NOT NULL,
  total_fee DECIMAL(10, 2) NOT NULL,
  paid_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  outstanding_balance DECIMAL(10, 2) NOT NULL,
  payment_status ENUM('Pending', 'Partially Paid', 'Paid') NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_monthly_fees_student_month (student_id, billing_month),
  INDEX idx_monthly_fees_due_date (due_date),
  INDEX idx_monthly_fees_status (payment_status),
  INDEX idx_monthly_fees_billing_month (billing_month),
  CONSTRAINT fk_monthly_fees_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_monthly_fees_amounts
    CHECK (total_fee >= 0 AND paid_amount >= 0 AND outstanding_balance >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Fee Adjustment Audit Log (tracks admin corrections to monthly_fees)
CREATE TABLE IF NOT EXISTS fee_adjustments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  monthly_fee_id INT NOT NULL,
  student_id INT NOT NULL,
  old_total_fee DECIMAL(10, 2) NOT NULL,
  new_total_fee DECIMAL(10, 2) NOT NULL,
  old_due_date DATE NOT NULL,
  new_due_date DATE NOT NULL,
  reason VARCHAR(500) NOT NULL,
  changed_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fee_adjustments_fee (monthly_fee_id),
  INDEX idx_fee_adjustments_student (student_id),
  CONSTRAINT fk_fee_adjustments_fee
    FOREIGN KEY (monthly_fee_id) REFERENCES monthly_fees(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_fee_adjustments_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_fee_adjustments_admin
    FOREIGN KEY (changed_by) REFERENCES admins(id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Payments table (every payment strictly linked to a specific monthly_fee_id)
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  monthly_fee_id INT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  payment_date DATE NOT NULL,
  payment_method ENUM('Cash', 'UPI', 'Bank Transfer') NOT NULL,
  notes VARCHAR(500) NULL,
  idempotency_key VARCHAR(64) NULL,
  recorded_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_payments_idempotency (idempotency_key),
  INDEX idx_payments_student (student_id),
  INDEX idx_payments_monthly_fee (monthly_fee_id),
  INDEX idx_payments_date (payment_date),
  CONSTRAINT fk_payments_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_payments_monthly_fee
    FOREIGN KEY (monthly_fee_id) REFERENCES monthly_fees(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_payments_admin
    FOREIGN KEY (recorded_by) REFERENCES admins(id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. WhatsApp & Voice Reminder Logs table
CREATE TABLE IF NOT EXISTS reminder_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  channel ENUM('whatsapp', 'voice') NOT NULL DEFAULT 'whatsapp',
  student_id INT NULL,
  monthly_fee_id INT NULL,
  recipient_mobile VARCHAR(20) NOT NULL,
  reminder_type ENUM('Upcoming', 'Due Today', 'Overdue', 'Manual', 'Test') NOT NULL DEFAULT 'Due Today',
  template_name VARCHAR(100) NULL,
  message_preview TEXT NOT NULL,
  status ENUM('Sent', 'Failed', 'Skipped', 'Not Configured', 'Queued', 'Ringing', 'Completed', 'No Answer', 'Busy') NOT NULL,
  provider_message_id VARCHAR(150) NULL,
  error_message TEXT NULL,
  retry_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  call_duration_seconds INT NULL,
  reminder_date DATE NOT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reminder_logs_student (student_id),
  INDEX idx_reminder_logs_fee_date (monthly_fee_id, reminder_date),
  INDEX idx_reminder_logs_channel_date (channel, monthly_fee_id, reminder_date),
  INDEX idx_reminder_logs_status (status),
  CONSTRAINT fk_reminder_logs_student
    FOREIGN KEY (student_id) REFERENCES students(id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_reminder_logs_monthly_fee
    FOREIGN KEY (monthly_fee_id) REFERENCES monthly_fees(id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Voice Reminder Settings & Audio Metadata (files stored securely on disk, never as DB blobs)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Student Leave & Rejoin History table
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
