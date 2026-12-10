import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';

export function extractToken(req) {
  if (req.cookies?.hst_token) {
    return req.cookies.hst_token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.'
      });
    }

    const decoded = jwt.verify(token, env.jwtSecret);
    const [rows] = await pool.query(
      'SELECT id, name, email FROM admins WHERE id = ? LIMIT 1',
      [decoded.sub]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Session invalid. Please log in again.'
      });
    }

    req.admin = rows[0];
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Session expired or invalid. Please log in again.'
    });
  }
}
