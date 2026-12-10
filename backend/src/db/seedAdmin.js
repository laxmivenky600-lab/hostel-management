import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);

export async function seedDefaultAdmin() {
  const { name, email, password } = env.adminSeed;
  const normalizedEmail = email.trim().toLowerCase();

  const [existing] = await pool.query(
    'SELECT id, email FROM admins WHERE email = ? LIMIT 1',
    [normalizedEmail]
  );

  if (existing.length > 0) {
    console.log(`Admin already exists: ${normalizedEmail}`);
    return existing[0];
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const [result] = await pool.query(
    'INSERT INTO admins (name, email, password_hash) VALUES (?, ?, ?)',
    [name.trim(), normalizedEmail, passwordHash]
  );

  console.log(`Seeded default admin: ${normalizedEmail} (ID: ${result.insertId})`);
  return { id: result.insertId, email: normalizedEmail };
}

if (process.argv[1] === __filename) {
  seedDefaultAdmin()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Failed to seed default admin:', err.message);
      process.exit(1);
    })
    .finally(() => pool.end());
}
