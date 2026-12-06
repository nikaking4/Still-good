import pg from 'pg';
import { HOUSEHOLDS, USERS, sampleProducts } from '../src/data/households.js';
import { today } from '../src/core/products.js';
import { hashPassword } from './auth.js';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS households (id TEXT PRIMARY KEY, name TEXT NOT NULL, settings JSONB NOT NULL DEFAULT '{}');
  CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, password_hash TEXT NOT NULL,
    household_id TEXT NOT NULL REFERENCES households(id), role TEXT NOT NULL CHECK (role IN ('owner', 'member')));
  CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id),
    name TEXT NOT NULL, added TEXT NOT NULL, expires TEXT, qty DOUBLE PRECISION, seq BIGSERIAL);
  CREATE TABLE IF NOT EXISTS cooked (id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id),
    recipe TEXT NOT NULL, date TEXT NOT NULL, before JSONB NOT NULL, seq BIGSERIAL);`;

export async function transaction(task) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await task(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export const insertProduct = (db, householdId, p) =>
  db.query('INSERT INTO products (id, household_id, name, added, expires, qty) VALUES ($1, $2, $3, $4, $5, $6)',
    [p.id, householdId, p.name, p.added, p.expires ?? null, p.qty ?? null]);

const withoutNulls = (row) => Object.fromEntries(Object.entries(row).filter(([, v]) => v != null));

export const loadProducts = async (db, householdId) =>
  (await db.query('SELECT id, name, added, expires, qty FROM products WHERE household_id = $1 ORDER BY seq', [householdId]))
    .rows.map(withoutNulls);

export const loadSettings = async (db, householdId) => {
  const { rows: [row] } = await db.query('SELECT settings FROM households WHERE id = $1', [householdId]);
  return { maxMissing: 2, ...row.settings };
};

// Demo accounts only: each password is the username followed by 123.
export const demoPassword = (username) => `${username}123`;

export async function init() {
  await pool.query(SCHEMA);
  await transaction(async (db) => {
    for (const h of HOUSEHOLDS) {
      const { rowCount } = await db.query('INSERT INTO households (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [h.id, h.name]);
      if (rowCount) for (const p of sampleProducts(h.id, today())) await insertProduct(db, h.id, p);
    }
    for (const u of USERS) {
      await db.query(`INSERT INTO users (username, password_hash, household_id, role) VALUES ($1, $2, $3, $4)
        ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [u.username, hashPassword(demoPassword(u.username)), u.householdId, u.role]);
    }
  });
}
