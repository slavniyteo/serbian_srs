import type { ScriptMode } from '../content/types';

/**
 * Words where `nj`, `dž`, or `lj` cross a morpheme/prefix boundary in Serbian
 * and therefore represent two separate letters rather than a single digraph.
 * Matched case-insensitively on word prefixes.
 */
const NON_DIGRAPH_PREFIXES: ReadonlyArray<{ prefix: string; splitAt: number }> = [
  { prefix: 'injekc', splitAt: 2 }, // in-jekcija -> инјекција
  { prefix: 'injekt', splitAt: 2 }, // in-jektivni -> инјективни
  { prefix: 'konjug', splitAt: 3 }, // kon-jugacija -> конјугација
  { prefix: 'konjunk', splitAt: 3 }, // kon-junktura -> конјунктура
  { prefix: 'nadživ', splitAt: 3 }, // nad-živeti -> надживети
  { prefix: 'odživ', splitAt: 2 }, // od-živeti -> одживети
  { prefix: 'podžanr', splitAt: 3 }, // pod-žanr -> поджанр
  { prefix: 'predživot', splitAt: 4 }, // pred-život -> предживот
];

const LAT_SINGLE_TO_CYR: Readonly<Record<string, string>> = {
  a: 'а',
  b: 'б',
  v: 'в',
  g: 'г',
  d: 'д',
  đ: 'ђ',
  e: 'е',
  ž: 'ж',
  z: 'з',
  i: 'и',
  j: 'ј',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  r: 'р',
  s: 'с',
  t: 'т',
  ć: 'ћ',
  u: 'у',
  f: 'ф',
  h: 'х',
  c: 'ц',
  č: 'ч',
  š: 'ш',
  A: 'А',
  B: 'Б',
  V: 'В',
  G: 'Г',
  D: 'Д',
  Đ: 'Ђ',
  E: 'Е',
  Ž: 'Ж',
  Z: 'З',
  I: 'И',
  J: 'Ј',
  K: 'К',
  L: 'Л',
  M: 'М',
  N: 'Н',
  O: 'О',
  P: 'П',
  R: 'Р',
  S: 'С',
  T: 'Т',
  Ć: 'Ћ',
  U: 'У',
  F: 'Ф',
  H: 'Х',
  C: 'Ц',
  Č: 'Ч',
  Š: 'Ш',
};

const LAT_DIGRAPH_TO_CYR: Readonly<Record<string, string>> = {
  lj: 'љ',
  Lj: 'Љ',
  LJ: 'Љ',
  lJ: 'љ',
  nj: 'њ',
  Nj: 'Њ',
  NJ: 'Њ',
  nJ: 'њ',
  dž: 'џ',
  Dž: 'Џ',
  DŽ: 'Џ',
  dŽ: 'џ',
};

const UNICODE_PRECOMPOSED_DIGRAPHS: Readonly<Record<string, string>> = {
  Ǆ: 'DŽ',
  ǅ: 'Dž',
  ǆ: 'dž',
  Ǉ: 'LJ',
  ǈ: 'Lj',
  ǉ: 'lj',
  Ǌ: 'NJ',
  ǋ: 'Nj',
  ǌ: 'nj',
};

const CYR_SINGLE_TO_LAT: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'đ',
  е: 'e',
  ж: 'ž',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'ć',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  ш: 'š',
  А: 'A',
  Б: 'B',
  В: 'V',
  Г: 'G',
  Д: 'D',
  Ђ: 'Đ',
  Е: 'E',
  Ж: 'Ž',
  З: 'Z',
  И: 'I',
  Ј: 'J',
  К: 'K',
  Л: 'L',
  М: 'M',
  Н: 'N',
  О: 'O',
  П: 'P',
  Р: 'R',
  С: 'S',
  Т: 'T',
  Ћ: 'Ć',
  У: 'U',
  Ф: 'F',
  Х: 'H',
  Ц: 'C',
  Ч: 'Č',
  Ш: 'Š',
};

const CYR_UPPER_DIGRAPHS: Readonly<Record<string, [title: string, upper: string]>> = {
  Љ: ['Lj', 'LJ'],
  Њ: ['Nj', 'NJ'],
  Џ: ['Dž', 'DŽ'],
};

const CYR_LOWER_DIGRAPHS: Readonly<Record<string, string>> = {
  љ: 'lj',
  њ: 'nj',
  џ: 'dž',
};

const WORD_CHAR_RE = /\p{L}/u;
const UPPER_LETTER_RE = /\p{Lu}/u;
const LOWER_LETTER_RE = /\p{Ll}/u;

function decomposeUnicodeDigraphs(input: string): string {
  return input.replace(/[Ǆ-ǌ]/g, (ch) => UNICODE_PRECOMPOSED_DIGRAPHS[ch] ?? ch);
}

function translitLatinWord(word: string): string {
  const lower = word.toLowerCase();
  for (const { prefix, splitAt } of NON_DIGRAPH_PREFIXES) {
    if (lower.startsWith(prefix)) {
      return translitLatinChunk(word.slice(0, splitAt)) + translitLatinChunk(word.slice(splitAt));
    }
  }
  return translitLatinChunk(word);
}

function translitLatinChunk(chunk: string): string {
  let out = '';
  for (let i = 0; i < chunk.length; i++) {
    const pair = chunk.slice(i, i + 2);
    const digraph = LAT_DIGRAPH_TO_CYR[pair];
    if (digraph) {
      out += digraph;
      i++;
      continue;
    }
    const ch = chunk[i]!;
    out += LAT_SINGLE_TO_CYR[ch] ?? ch;
  }
  return out;
}

/**
 * Converts Serbian Latin text to Serbian Cyrillic.
 * If an explicit `cyrOverride` is provided, returns it directly.
 */
export function toCyrillic(text: string, cyrOverride?: string): string {
  if (cyrOverride !== undefined) return cyrOverride;
  const normalized = decomposeUnicodeDigraphs(text.normalize('NFC'));
  // Split into letter runs vs non-letter runs so prefix exceptions apply per word.
  return normalized.replace(/\p{L}+/gu, (word) => translitLatinWord(word));
}

function isAllCapsContext(text: string, index: number): boolean {
  const next = text[index + 1];
  if (next && WORD_CHAR_RE.test(next)) {
    return UPPER_LETTER_RE.test(next);
  }
  const prev = text[index - 1];
  if (prev && WORD_CHAR_RE.test(prev)) {
    return UPPER_LETTER_RE.test(prev) && !LOWER_LETTER_RE.test(prev);
  }
  return false;
}

/** Converts Serbian Cyrillic text to Serbian Latin (leaves existing Latin untouched). */
export function toLatin(text: string): string {
  const normalized = decomposeUnicodeDigraphs(text.normalize('NFC'));
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    const lowerDigraph = CYR_LOWER_DIGRAPHS[ch];
    if (lowerDigraph) {
      out += lowerDigraph;
      continue;
    }
    const upperDigraph = CYR_UPPER_DIGRAPHS[ch];
    if (upperDigraph) {
      out += isAllCapsContext(normalized, i) ? upperDigraph[1] : upperDigraph[0];
      continue;
    }
    out += CYR_SINGLE_TO_LAT[ch] ?? ch;
  }
  return out;
}

/** Formats canonical Serbian Latin text according to the user's chosen script. */
export function formatSerbian(sr: string, script: ScriptMode, cyrOverride?: string): string {
  return script === 'cyr' ? toCyrillic(sr, cyrOverride) : sr;
}
