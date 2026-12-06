import { checkAnswer } from './receiptAnswer';
import { CATALOG } from '../data/catalog';

const OCR = 'UAB PARDUOTUVE\n| PIENAS 2,5% 1L | 1,29 |\nDUONA RUGINE 1,49\nSUMA 2,78';
const answer = (items) => JSON.stringify({ items });

test('a correct answer is accepted as is', () => {
  expect(checkAnswer(answer([{ line: 'PIENAS 2,5% 1L', name: 'pienas' }, { line: 'DUONA RUGINE', name: 'duona' }]), OCR, CATALOG))
    .toEqual({ items: [{ line: 'PIENAS 2,5% 1L', name: 'pienas' }, { line: 'DUONA RUGINE', name: 'duona' }], rejected: 0 });
});

test('a product outside the list and an invented line are dropped and counted', () => {
  const raw = answer([
    { line: 'PIENAS 2,5% 1L', name: 'pienas' },
    { line: 'DUONA RUGINE', name: 'ruginė duona' },
    { line: 'BANANAI 1KG', name: 'bananai' },
  ]);
  expect(checkAnswer(raw, OCR, CATALOG)).toEqual({ items: [{ line: 'PIENAS 2,5% 1L', name: 'pienas' }], rejected: 2 });
});

test('the same line and product given twice is kept once', () => {
  const raw = answer([{ line: 'pienas 2,5%  1l', name: 'pienas' }, { line: 'PIENAS 2,5% 1L', name: 'pienas' }]);
  expect(checkAnswer(raw, OCR, CATALOG).items).toHaveLength(1);
});

test('unusable answers return null so the rule matcher takes over', () => {
  expect(checkAnswer('Štai produktai: pienas, duona', OCR, CATALOG)).toBeNull();
  expect(checkAnswer('{"products": ["pienas"]}', OCR, CATALOG)).toBeNull();
  expect(checkAnswer(answer([]), OCR, CATALOG)).toBeNull();
  expect(checkAnswer(answer([{ line: 'SUMA 2,78', name: 'toString' }, { line: '', name: 'pienas' }, 'pienas']), OCR, CATALOG)).toBeNull();
});
