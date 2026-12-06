import express from 'express';
import { rank } from '../src/core/rank.js';
import { consume, createEntry, newId, today } from '../src/core/products.js';
import { CATALOG } from '../src/data/catalog.js';
import { RECIPES } from '../src/data/recipes.js';
import { insertProduct, loadProducts, loadSettings, pool, transaction } from './db.js';
import { checkPassword, requireRole, requireUser, signToken } from './auth.js';
import { readReceipt } from './gemini.js';

export const app = express();
app.use(express.json({ limit: '15mb' }));
app.use((req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/login', async (req, res) => {
  const username = String(req.body?.username ?? '').trim();
  const { rows: [user] } = await pool.query(
    'SELECT u.username, u.password_hash, u.role, h.name AS household FROM users u JOIN households h ON h.id = u.household_id WHERE username = $1',
    [username],
  );
  if (!user || !checkPassword(String(req.body?.password ?? ''), user.password_hash)) {
    return res.status(401).json({ error: 'Neteisingas vardas arba slaptažodis.' });
  }
  res.json({ token: signToken(user.username), user: { username: user.username, role: user.role, household: user.household } });
});

// Everything below needs a logged-in user, and every query uses req.user.householdId, never an id from the request.
app.use(requireUser);

app.get('/products', async (req, res) => res.json(await loadProducts(pool, req.user.householdId)));

app.post('/products', async (req, res) => {
  const results = [].concat(req.body ?? []).map((p) => createEntry(p?.name, p ?? {}, today(), CATALOG));
  const problem = results.find((r) => r.error);
  if (problem || !results.length) return res.status(400).json({ error: problem?.error ?? 'Nėra produktų.' });
  const entries = results.map((r) => r.entry);
  await transaction(async (db) => {
    for (const p of entries) await insertProduct(db, req.user.householdId, p);
  });
  res.status(201).json(entries);
});

app.delete('/products/:id', async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM products WHERE id = $1 AND household_id = $2', [req.params.id, req.user.householdId]);
  if (!rowCount) return res.status(404).json({ error: 'Produktas nerastas.' });
  res.sendStatus(204);
});

app.get('/recipes', async (req, res) => {
  const [products, settings] = await Promise.all([loadProducts(pool, req.user.householdId), loadSettings(pool, req.user.householdId)]);
  res.json(rank(products, RECIPES, today(), CATALOG, settings));
});

app.post('/cooked', async (req, res) => {
  const recipe = RECIPES.find((r) => r.name === req.body?.recipe);
  if (!recipe) return res.status(404).json({ error: 'Receptas nerastas.' });
  const { householdId } = req.user;

  const entry = await transaction(async (db) => {
    // One cook at a time per household, so two members can't use up the same products.
    await db.query('SELECT 1 FROM households WHERE id = $1 FOR UPDATE', [householdId]);
    const products = await loadProducts(db, householdId);
    const [result] = rank(products, [recipe], today(), CATALOG);
    if (!result?.canMake) return null;

    const left = new Map(consume(products, recipe, today(), CATALOG).map((p) => [p.id, p]));
    const before = products.filter((p) => !left.has(p.id) || left.get(p.id).qty !== p.qty);
    for (const p of before) {
      if (left.has(p.id)) await db.query('UPDATE products SET qty = $1 WHERE id = $2', [left.get(p.id).qty, p.id]);
      else await db.query('DELETE FROM products WHERE id = $1', [p.id]);
    }
    const cooked = { id: newId(), recipe: recipe.name, date: today() };
    await db.query('INSERT INTO cooked (id, household_id, recipe, date, before) VALUES ($1, $2, $3, $4, $5)',
      [cooked.id, householdId, cooked.recipe, cooked.date, JSON.stringify(before)]);
    return cooked;
  });

  if (!entry) return res.status(409).json({ error: 'Šiam receptui produktų nebeužtenka – sąrašas atnaujintas.' });
  res.status(201).json(entry);
});

app.delete('/cooked/:id', async (req, res) => {
  const { householdId } = req.user;
  const found = await transaction(async (db) => {
    const { rows: [row] } = await db.query('SELECT before FROM cooked WHERE id = $1 AND household_id = $2', [req.params.id, householdId]);
    if (!row) return false;
    for (const p of row.before) {
      await db.query(`INSERT INTO products (id, household_id, name, added, expires, qty) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET qty = EXCLUDED.qty WHERE products.household_id = EXCLUDED.household_id`,
      [p.id, householdId, p.name, p.added, p.expires ?? null, p.qty ?? null]);
    }
    await db.query('DELETE FROM cooked WHERE id = $1', [req.params.id]);
    return true;
  });
  if (!found) return res.status(404).json({ error: 'Įrašas nerastas.' });
  res.sendStatus(204);
});

app.get('/history', async (req, res) => {
  const { rows } = await pool.query('SELECT id, recipe, date FROM cooked WHERE household_id = $1 ORDER BY date DESC, seq DESC',
    [req.user.householdId]);
  res.json(rows);
});

app.get('/settings', async (req, res) => res.json(await loadSettings(pool, req.user.householdId)));

app.put('/settings', requireRole('owner'), async (req, res) => {
  const { maxMissing } = req.body ?? {};
  if (![0, 1, 2].includes(maxMissing)) return res.status(400).json({ error: 'Trūkstamų produktų riba turi būti 0, 1 arba 2.' });
  await pool.query("UPDATE households SET settings = settings || jsonb_build_object('maxMissing', $1::int) WHERE id = $2",
    [maxMissing, req.user.householdId]);
  res.json(await loadSettings(pool, req.user.householdId));
});

app.post('/receipts', async (req, res) => {
  const image = req.body?.image;
  if (typeof image !== 'string' || !image.startsWith('data:image/')) return res.status(400).json({ error: 'Trūksta čekio nuotraukos.' });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'Čekių nuskaitymas šiuo metu neveikia. Pridėkite produktus ranka.' });
  try {
    res.json(await readReceipt(image));
  } catch (e) {
    console.warn('Receipt OCR failed', e.message);
    res.status(503).json({ error: 'Nepavyko nuskaityti čekio. Bandykite dar kartą arba pridėkite produktus ranka.' });
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status ?? 500).json({ error: err.status === 400 ? 'Netinkama užklausa.' : 'Serverio klaida.' });
});
