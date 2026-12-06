import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from './app.js';
import { demoPassword, init, pool } from './db.js';
import { signToken } from './auth.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}`;
after(async () => {
  server.close();
  await pool.end();
});

beforeEach(async () => {
  await pool.query('DROP TABLE IF EXISTS cooked, products, users, households');
  await init();
});

async function call(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}
const login = async (username) =>
  (await call('/login', { method: 'POST', body: { username, password: demoPassword(username) } })).body.token;
const names = (products) => products.map((p) => p.name).sort();

test('login: wrong password and missing token are refused', async () => {
  assert.equal((await call('/login', { method: 'POST', body: { username: 'dominyk', password: 'blogas' } })).status, 401);
  assert.equal((await call('/login', { method: 'POST', body: { username: 'Jonas', password: demoPassword('jonas') } })).status, 401);
  assert.equal((await call('/products')).status, 401);
  assert.equal((await call('/products', { token: 'netikras' })).status, 401);
});

test("isolation: a user reads only their household's products, even when asking for another household", async () => {
  const dominyk = await login('dominyk');
  const own = await call('/products', { token: dominyk });
  assert.deepEqual(names(own.body), ['bulvės', 'kiaušiniai', 'miltai', 'pienas', 'sviestas', 'sūris']);
  assert.deepEqual((await call('/products?household=ferdinando', { token: dominyk })).body, own.body);
});

test("isolation: a user cannot delete or undo another household's records by id", async () => {
  const [dominyk, ferdinando] = [await login('dominyk'), await login('ferdinando')];
  const before = (await call('/products', { token: ferdinando })).body;
  assert.equal((await call('/products/ferdinando-makaronai', { token: dominyk, method: 'DELETE' })).status, 404);
  assert.deepEqual((await call('/products', { token: ferdinando })).body, before);

  const recipe = (await call('/recipes', { token: dominyk })).body.find((r) => r.canMake).recipe.name;
  const cooked = (await call('/cooked', { token: dominyk, method: 'POST', body: { recipe } })).body;
  assert.equal((await call(`/cooked/${cooked.id}`, { token: ferdinando, method: 'DELETE' })).status, 404);
  assert.equal((await call('/history', { token: dominyk })).body.length, 1);
});

test('products: added with core validation, bad input refused', async () => {
  const jonas = await login('jonas');
  assert.equal((await call('/products', { token: jonas, method: 'POST', body: { name: 'kefyras' } })).status, 400);
  assert.equal((await call('/products', { token: jonas, method: 'POST', body: { name: 'duona', qty: '-1' } })).status, 400);
  const added = await call('/products', { token: jonas, method: 'POST', body: [{ name: 'duona' }, { name: 'pienas', qty: '1000' }] });
  assert.equal(added.status, 201);
  assert.equal((await call('/products', { token: await login('dominyk') })).body.filter((p) => p.name === 'duona').length, 1);
});

test('roles: a member cannot change household settings, the owner can', async () => {
  const jonas = await login('jonas');
  assert.equal((await call('/settings', { token: jonas, method: 'PUT', body: { maxMissing: 0 } })).status, 403);
  const dominyk = await login('dominyk');
  assert.deepEqual((await call('/settings', { token: dominyk, method: 'PUT', body: { maxMissing: 0 } })).body, { maxMissing: 0 });
  assert.equal((await call('/settings', { token: dominyk, method: 'PUT', body: { maxMissing: 5 } })).status, 400);
});

test("client setting: maxMissing changes only that household's recipe list", async () => {
  const [dominyk, ferdinando] = [await login('dominyk'), await login('ferdinando')];
  const before = { a: (await call('/recipes', { token: dominyk })).body, b: (await call('/recipes', { token: ferdinando })).body };
  await call('/settings', { token: dominyk, method: 'PUT', body: { maxMissing: 0 } });
  const after = { a: (await call('/recipes', { token: dominyk })).body, b: (await call('/recipes', { token: ferdinando })).body };

  assert.ok(after.a.length < before.a.length);
  assert.ok(after.a.every((r) => r.canMake));
  assert.deepEqual(after.b, before.b);
});

test('cooking: uses up products, undo restores them, and a recipe that can no longer be made is a conflict', async () => {
  const dominyk = await login('dominyk');
  const start = (await call('/products', { token: dominyk })).body;
  const recipe = (await call('/recipes', { token: dominyk })).body.find((r) => r.canMake).recipe.name;

  const cooked = await call('/cooked', { token: dominyk, method: 'POST', body: { recipe } });
  assert.equal(cooked.status, 201);
  assert.notDeepEqual((await call('/products', { token: dominyk })).body, start);
  assert.equal((await call(`/cooked/${cooked.body.id}`, { token: dominyk, method: 'DELETE' })).status, 204);
  assert.deepEqual(names((await call('/products', { token: dominyk })).body), names(start));

  for (const p of start) await call(`/products/${p.id}`, { token: dominyk, method: 'DELETE' });
  assert.equal((await call('/cooked', { token: dominyk, method: 'POST', body: { recipe } })).status, 409);
});

test('stateless: a token this process never issued is accepted, because nothing is kept in memory', async () => {
  const res = await call('/products', { token: signToken('ferdinando') });
  assert.equal(res.status, 200);
  assert.deepEqual(names(res.body), ['makaronai', 'malta mėsa', 'pomidorai', 'svogūnai']);
});

test('receipts: without a Gemini key the API answers 503 with a message', async () => {
  delete process.env.GEMINI_API_KEY;
  const res = await call('/receipts', { token: await login('dominyk'), method: 'POST', body: { image: 'data:image/jpeg;base64,AA==' } });
  assert.equal(res.status, 503);
  assert.match(res.body.error, /neveikia/);
});
