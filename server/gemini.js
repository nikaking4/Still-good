import { CATALOG, NAMES } from '../src/data/catalog.js';
import { checkAnswer } from '../src/core/receiptAnswer.js';
import { matchReceipt } from '../src/core/receipt.js';

const MODEL = 'gemini-3.5-flash-lite';
const URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

// The free tier allows about 5 requests a minute and sometimes answers slowly, so busy and slow answers are retried.
async function generate(system, parts, json, tries = 4) {
  let res;
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0, thinkingConfig: { thinkingLevel: 'low' }, ...(json && { responseMimeType: 'application/json' }) },
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (e) {
    if (tries > 1 && e.name === 'TimeoutError') return generate(system, parts, json, tries - 1);
    throw e;
  }
  if ((res.status === 429 || res.status >= 500) && tries > 1) {
    const body = await res.json().catch(() => null);
    const delay = parseFloat(body?.error?.details?.find((d) => d.retryDelay)?.retryDelay) || 3;
    await new Promise((r) => setTimeout(r, Math.min(delay + 1, 60) * 1000));
    return generate(system, parts, json, tries - 1);
  }
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
}

const OCR_PROMPT = `Transcribe this grocery receipt photo. Write every printed line exactly as it appears, one receipt line per line,
top to bottom, keeping Lithuanian letters. Output only the receipt text, no comments and no formatting.`;

export async function ocr(image) {
  const [, mimeType, data] = image.match(/^data:([^;]+);base64,(.*)$/s) ?? [];
  if (!data) throw new Error('Not a base64 data URL');
  return (await generate(OCR_PROMPT, [{ inlineData: { mimeType, data } }], false)).trim();
}

const PROMPT = `You read Lithuanian grocery receipts. For every receipt line that is one of the food products in the list below,
return that line exactly as written on the receipt and the matching product name exactly as written in the list.
Skip totals, VAT, discounts, payment lines and anything not in the list. If you are unsure, skip the line.
Answer with JSON only: {"items":[{"line":"<receipt line>","name":"<product from the list>"}]}
Product list: ${NAMES.join(', ')}`;

export const askProducts = (text) => generate(PROMPT, [{ text }], true);

export async function readReceipt(image) {
  const text = await ocr(image);
  let answer = null;
  try {
    answer = checkAnswer(await askProducts(text), text, CATALOG);
  } catch (e) {
    console.warn('Gemini product answer failed, using rules', e.message);
  }
  if (answer) return { text, items: answer.items, rejected: answer.rejected, source: 'ai' };
  return { text, items: matchReceipt(text, NAMES), rejected: 0, source: 'rules' };
}
