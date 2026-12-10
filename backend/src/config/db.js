import mysql from 'mysql2/promise';
import { env } from './env.js';

const isLocalHost = env.db.host === '127.0.0.1' || env.db.host === 'localhost';

export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  ...(env.db.ssl
    ? { ssl: { rejectUnauthorized: true } }
    : isLocalHost
    ? { allowPublicKeyRetrieval: true }
    : {}),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
  dateStrings: true
});

export async function testConnection() {
  const connection = await pool.getConnection();
  try {
    await connection.query('SELECT 1 AS ok');
    return true;
  } finally {
    connection.release();
  }
}

export async function withTransaction(callback) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
