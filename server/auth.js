import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';

export const hashPassword = (password) => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
};

export const checkPassword = (password, stored) => {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
};

export const signToken = (username) => jwt.sign({ sub: username }, process.env.JWT_SECRET, { expiresIn: '12h' });

// The token holds only the username; household and role come from the database on every request, so any API process
// can serve it and a changed role applies at once.
export async function requireUser(req, res, next) {
  let username;
  try {
    username = jwt.verify(req.get('authorization')?.replace(/^Bearer /, ''), process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub;
  } catch {
    return res.status(401).json({ error: 'Prisijunkite iš naujo.' });
  }
  const { rows: [user] } = await pool.query('SELECT username, household_id, role FROM users WHERE username = $1', [username]);
  if (!user) return res.status(401).json({ error: 'Prisijunkite iš naujo.' });
  req.user = { username: user.username, householdId: user.household_id, role: user.role };
  next();
}

export const requireRole = (role) => (req, res, next) =>
  req.user.role === role ? next() : res.status(403).json({ error: 'Tai gali pakeisti tik namų ūkio savininkas.' });
