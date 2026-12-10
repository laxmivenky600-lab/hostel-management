import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';
import { runMigrations } from './migrate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function initializeDatabase() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const rawSql = await fs.readFile(schemaPath, 'utf8');

  const isLocalHost = env.db.host === '127.0.0.1' || env.db.host === 'localhost';

  const connection = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    ...(env.db.ssl
      ? { ssl: { rejectUnauthorized: true } }
      : isLocalHost
      ? { allowPublicKeyRetrieval: true }
      : {}),
    multipleStatements: true
  });

  try {
    await connection.query(rawSql);
    await runMigrations();
    console.log(`Database "${env.db.database}" and all tables initialized successfully.`);
  } finally {
    await connection.end();
  }
}

if (process.argv[1] === __filename) {
  initializeDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Failed to initialize database:', err.message);
      process.exit(1);
    });
}
