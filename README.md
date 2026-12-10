# Hostel Management System

A simple, mobile-first web application for managing hostel students, individual monthly fee due dates, partial payments, Excel import/export, reports, and WhatsApp fee reminders.

## Tech Stack
- **Frontend:** React.js (Vite), Tailwind CSS, Lucide React
- **Backend:** Node.js, Express.js, Node-Cron, ExcelJS
- **Database:** MySQL (`mysql2/promise`)
- **Messaging:** WhatsApp Business Cloud API (Meta Graph API)

## Quick Setup Guide

### 1. MySQL Database Setup
Ensure MySQL 8.0+ (or MariaDB 10.6+) is installed and running.
Configure database credentials in `backend/.env`:
```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=hostel_management
```

Initialize the database tables and seed the default admin account:
```bash
cd backend
npm install
npm run db:init
npm run db:migrate
npm run db:seed
```
Default admin login (change after first login or in `backend/.env`):
- **Email:** `admin@hostel.com`
- **Password:** `Admin@1234`

### 2. Run the Application
In terminal 1 (Backend):
```bash
cd backend
npm run dev
```

In terminal 2 (Frontend):
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` on your laptop or mobile browser on the same network.

### 3. WhatsApp Business Cloud API Setup (Optional)
To enable automated WhatsApp reminders, add your Meta Cloud API credentials in `backend/.env`:
```env
WHATSAPP_ACCESS_TOKEN=your_permanent_access_token
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
WHATSAPP_TEMPLATE_NAME=hostel_fee_reminder
WHATSAPP_TEMPLATE_LANG=en
WHATSAPP_USE_TEMPLATE=true
```
If left blank, the app will clearly show "Not Configured" and will never pretend messages were sent.

### 4. Automated Voice Reminder Calls (Exotel India)
In the app, go to **Settings → Voice Reminder** to record your own voice message in the browser (`MediaRecorder`), preview it, save it securely on the server, and send a Test Call.

In `backend/.env`:
```env
# Keep 'mock' and VOICE_LIVE_ENABLED=false during development so no real calls or charges occur.
VOICE_PROVIDER_MODE=mock
VOICE_LIVE_ENABLED=false
EXOTEL_SUBDOMAIN=api.exotel.com
EXOTEL_SID=
EXOTEL_API_KEY=
EXOTEL_API_TOKEN=
EXOTEL_CALLER_ID=
ADMIN_VERIFIED_PHONE=
EXOTEL_APP_URL=
VOICE_PUBLIC_BASE_URL=
VOICE_CALL_MAX_RETRIES=2
```
For production live calls with Exotel:
1. Fill `EXOTEL_SID`, `EXOTEL_API_KEY`, `EXOTEL_API_TOKEN`, your ExoPhone `EXOTEL_CALLER_ID`, and `ADMIN_VERIFIED_PHONE` in `backend/.env`.
2. Click **Test Exotel Connection** in **Settings → Voice Reminder** to verify credentials without placing any call.
3. Set `VOICE_PUBLIC_BASE_URL` to your HTTPS backend domain (used to generate short-lived HMAC-signed audio playback URLs for Exotel without making recordings public), or set `EXOTEL_APP_URL`.
4. Only when ready for real calls, set `VOICE_PROVIDER_MODE=exotel` and `VOICE_LIVE_ENABLED=true`.

### 5. Running Tests
Unit tests (run offline without DB):
```bash
cd backend
npm test
```

Full MySQL End-to-End Integration Tests (Tests 1–7):
```bash
cd backend
npm run test:integration
```

### 5. Database Backup Recommendation
Schedule regular daily backups using `mysqldump`:
```bash
mysqldump -u root -p hostel_management > hostel_backup.sql
```
