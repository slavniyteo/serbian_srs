import { describe, expect, it } from 'vitest';
import { extractTokens, findUncoveredTokens, segmentText, toWordBankTiles } from './tokenize';

describe('tokenize', () => {
  it('extracts word tokens without punctuation', () => {
    expect(extractTokens('Dobro jutro, Marko!')).toEqual(['Dobro', 'jutro', 'Marko']);
    expect(extractTokens('Привет, Ана! Спокойной ночи!')).toEqual([
      'Привет',
      'Ана',
      'Спокойной',
      'ночи',
    ]);
    expect(extractTokens('Dobro ___, Marko!')).toEqual(['Dobro', '___', 'Marko']);
  });

  it('lowercases sentence-initial capitals on tiles while keeping proper nouns', () => {
    expect(toWordBankTiles('Dobro jutro, Marko!', ['Marko'])).toEqual(['dobro', 'jutro', 'Marko']);
    expect(toWordBankTiles('Marko je ovde.', ['Marko'])).toEqual(['Marko', 'je', 'ovde']);
    expect(toWordBankTiles('Zdravo, Ana! Laku noć!', ['Ana'])).toEqual([
      'zdravo',
      'Ana',
      'laku',
      'noć',
    ]);
    // Mid-sentence proper noun stays capitalized even without explicit names list:
    expect(toWordBankTiles('Ja sam iz Beograda.')).toEqual(['ja', 'sam', 'iz', 'Beograda']);
    expect(toWordBankTiles('Я из Белграда.')).toEqual(['я', 'из', 'Белграда']);
  });

  it('segments text preserving punctuation between words', () => {
    const segs = segmentText('Hvala, doviđenja!');
    expect(segs.map((s) => s.text).join('')).toBe('Hvala, doviđenja!');
    expect(segs.filter((s) => s.isWord).map((s) => s.lower)).toEqual(['hvala', 'doviđenja']);
  });

  it('matches both multi-word phrases and single words for coverage', () => {
    const known = new Set(['dobar dan', 'laku noć', 'zdravo']);
    const names = new Set(['ana']);
    const tokens = extractTokens('Zdravo, Ana! Laku noć!');
    expect(findUncoveredTokens(tokens, known, names)).toEqual([]);

    const missing = extractTokens('Dobro jutro, Ana!');
    expect(findUncoveredTokens(missing, known, names)).toEqual(['Dobro', 'jutro']);
  });
});
