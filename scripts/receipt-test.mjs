// Scores receipt reading on receipts/*.jpg against the product lists in receipts/*.txt. Run: npm run receipts
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, NAMES } from '../src/data/catalog.js';
import { matchReceipt } from '../src/core/receipt.js';
import { checkAnswer } from '../src/core/receiptAnswer.js';
import { askProducts, ocr } from '../server/gemini.js';

const DIR = process.argv[2] ?? 'receipts';
const TARGET = 70;
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png' };

if (!process.env.GEMINI_API_KEY) {
  console.log('Set GEMINI_API_KEY in .env first.');
  process.exit(1);
}
const photos = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort() : [];
if (!photos.length) {
  console.log(`No receipt photos in ${DIR}/.`);
  process.exit(1);
}

const score = (expected, matched) => ({
  found: expected.filter((name) => matched.has(name)),
  wrong: [...matched].filter((name) => !expected.includes(name)),
});
const total = { expected: 0, ai: 0, aiWrong: 0, rules: 0, rulesWrong: 0, rejected: 0, fallbacks: 0 };
const lines = [];
const log = (line) => {
  console.log(line);
  lines.push(line);
};

for (const photo of photos) {
  const base = path.join(DIR, path.parse(photo).name);
  if (!fs.existsSync(`${base}.txt`)) {
    log(`${photo}: skipped, no ${base}.txt listing its products`);
    continue;
  }
  const expected = fs.readFileSync(`${base}.txt`, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const unknown = expected.filter((name) => !CATALOG[name]);
  if (unknown.length) throw new Error(`${base}.txt: not in the product list: ${unknown.join(', ')}`);

  const image = `data:${MIME[path.extname(photo).toLowerCase()]};base64,${fs.readFileSync(path.join(DIR, photo)).toString('base64')}`;
  const text = await ocr(image);
  fs.writeFileSync(`${base}.gemini.txt`, text);
  const raw = await askProducts(text);
  const answer = checkAnswer(raw, text, CATALOG);

  const ai = score(expected, new Set((answer?.items ?? []).map((m) => m.name)));
  const rules = score(expected, new Set(matchReceipt(text, NAMES).map((m) => m.name)));
  total.expected += expected.length;
  total.ai += ai.found.length;
  total.aiWrong += ai.wrong.length;
  total.rules += rules.found.length;
  total.rulesWrong += rules.wrong.length;
  total.rejected += answer?.rejected ?? 0;
  if (!answer) total.fallbacks++;

  log(`${photo}: Gemini ${ai.found.length}/${expected.length}${ai.wrong.length ? ` (wrong: ${ai.wrong.join(', ')})` : ''}`
    + `${answer ? (answer.rejected ? `, ${answer.rejected} answer item(s) rejected by the check` : '') : ', answer unusable → rules used'}`
    + ` | rules ${rules.found.length}/${expected.length}${rules.wrong.length ? ` (wrong: ${rules.wrong.join(', ')})` : ''}`);
}

if (!total.expected) {
  console.log('No receipt had a product list, nothing to score.');
  process.exit(1);
}
const pct = (n) => Math.round((100 * n) / total.expected);
log('');
log(`Gemini: ${total.ai}/${total.expected} = ${pct(total.ai)} %, wrongly found ${total.aiWrong} (target ${TARGET} %): ${pct(total.ai) >= TARGET ? 'PASSED' : 'FAILED'}`);
log(`Rules on the same Gemini OCR text: ${total.rules}/${total.expected} = ${pct(total.rules)} %, wrongly found ${total.rulesWrong}`);
log(`Answer items rejected by the check: ${total.rejected}; unusable answers (rules used instead): ${total.fallbacks}`);
fs.writeFileSync(path.join(DIR, 'results-gemini.txt'), `${lines.join('\n')}\n`);
