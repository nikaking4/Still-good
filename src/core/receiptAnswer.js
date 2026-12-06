const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

export function checkAnswer(raw, ocrText, catalog) {
  let answer;
  try {
    answer = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(answer?.items)) return null;

  const text = norm(ocrText);
  const items = [];
  const seen = new Set();
  let rejected = 0;
  for (const it of answer.items) {
    const valid = typeof it?.line === 'string' && typeof it?.name === 'string'
      && Object.hasOwn(catalog, it.name) && norm(it.line) !== '' && text.includes(norm(it.line));
    if (!valid) {
      rejected++;
      continue;
    }
    const key = `${norm(it.line)}|${it.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ line: it.line.trim(), name: it.name });
  }
  return items.length ? { items, rejected } : null;
}
