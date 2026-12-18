import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deserialiseGame } from './save';
import { isEncircled, suppliedNodes } from './game';

// Day 8 of a real game: Russia holds Kremenchuk, Oleksandriia, Kryvyi Rih,
// Lubny and Poltava, cutting the east off from the western rear.
const pocket = () => deserialiseGame(readFileSync(new URL('./fixtures/east-pocket-day8.json', import.meta.url), 'utf8'));

describe('Ukrainian supply', () => {
  it('a held major city supplies its own garrison but not the pocket around it', () => {
    const s = pocket();
    const supplied = suppliedNodes(s, 'UA');
    expect(supplied.has('kharkiv')).toBe(true);
    expect(supplied.has('dnipro')).toBe(true);
    for (const node of ['sloviansk', 'kramatorsk']) {
      expect(supplied.has(node)).toBe(false);
      expect(isEncircled(s, node, 'UA')).toBe(true);
    }
    expect(isEncircled(s, 'kharkiv', 'UA')).toBe(true);
  });

  it('units connected to the west stay in supply', () => {
    const s = pocket();
    const supplied = suppliedNodes(s, 'UA');
    for (const node of ['kyiv', 'zhytomyr', 'cherkasy', 'odesa']) expect(supplied.has(node)).toBe(true);
  });
});
