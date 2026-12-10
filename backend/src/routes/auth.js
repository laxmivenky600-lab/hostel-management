import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts. Please wait 15 minutes and try again.'
  }
});

function setAuthCookie(res, token) {
  res.cookie('hst_token', token, {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      throw new AppError('Please enter both email and password.', 400);
    }

    const [rows] = await pool.query(
      'SELECT id, name, email, password_hash FROM admins WHERE email = ? LIMIT 1',
      [email]
    );

    if (rows.length === 0) {
      throw new AppError('Invalid email or password.', 401);
    }

    const admin = rows[0];
    const isMatch = await bcrypt.compare(password, admin.password_hash);
    if (!isMatch) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = jwt.sign(
      { sub: admin.id, email: admin.email, role: 'admin' },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );

    setAuthCookie(res, token);

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        admin: {
          id: admin.id,
          name: admin.name,
          email: admin.email
        },
        token
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', (_req, res) => {
  res.clearCookie('hst_token', {
    httpOnly: true,
    secure: env.nodeEnv === 'production',
    sameSite: 'lax'
  });
  res.json({
    success: true,
    message: 'Logged out successfully.'
  });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({
    success: true,
    data: { admin: req.admin }
  });
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      throw new AppError('Current password and new password are required.', 400);
    }
    if (newPassword.length < 8) {
      throw new AppError('New password must be at least 8 characters long.', 400);
    }

    const [rows] = await pool.query(
      'SELECT id, password_hash FROM admins WHERE id = ? LIMIT 1',
      [req.admin.id]
    );
    if (rows.length === 0) {
      throw new AppError('Admin account not found.', 404);
    }

    const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!isMatch) {
      throw new AppError('Current password is incorrect.', 401);
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE admins SET password_hash = ? WHERE id = ?', [
      newHash,
      req.admin.id
    ]);

    res.json({
      success: true,
      message: 'Password updated successfully.'
    });
  } catch (error) {
    next(error);
  }
});

export default router;
