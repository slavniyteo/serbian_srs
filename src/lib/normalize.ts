import { toLatin } from './translit';

const PUNCT_RE = /[.,!?;:«»"„“”'’—–\-…()[\]]+/g;

/** Normalizes Serbian input (either Cyrillic or Latin) into lowercase Latin words separated by single spaces. */
export function normalizeSerbian(input: string): string {
  return toLatin(input.normalize('NFC'))
    .toLowerCase()
    .replace(PUNCT_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Normalizes Russian input (`ё -> е`, lowercase, stripped punctuation, single spaces). */
export function normalizeRussian(input: string): string {
  return input
    .normalize('NFC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(PUNCT_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DIACRITIC_FOLD_SINGLE: Readonly<Record<string, string>> = {
  č: 'c',
  ć: 'c',
  š: 's',
  ž: 'z',
  đ: 'd',
};

/**
 * Folds Serbian diacritics to plain ASCII so both `dovidenja` and `dovidjenja`
 * match canonical `doviđenja` as a diacritic-only difference.
 */
export function foldSerbianDiacritics(normalizedLatin: string): string {
  // First turn canonical `đ` into `d` AFTER collapsing `dj` -> `d` ONLY where target had `đ`?
  // Wait: `devojka` vs `đevojka`: if we fold `dj -> d` and `đ -> d`, let's compare target-guided in `matchesWithoutDiacritics`!
  return normalizedLatin.replace(/[čćšžđ]/g, (ch) => DIACRITIC_FOLD_SINGLE[ch] ?? ch);
}

/**
 * Checks whether `userNorm` equals `targetNorm` when ignoring Serbian diacritics
 * (`č/ć -> c`, `š -> s`, `ž -> z`, and `đ -> d` OR `đ -> dj`).
 */
export function matchesSerbianWithoutDiacritics(userNorm: string, targetNorm: string): boolean {
  if (userNorm === targetNorm) return true;
  // Build regex from targetNorm where č/ć match [cčć], š matches [sš], ž matches [zž], đ matches (?:đ|dj|d).
  let pattern = '^';
  for (const ch of targetNorm) {
    if (ch === 'č' || ch === 'ć') pattern += '[cčć]';
    else if (ch === 'š') pattern += '[sš]';
    else if (ch === 'ž') pattern += '[zž]';
    else if (ch === 'đ') pattern += '(?:đ|dj|d)';
    else pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  pattern += '$';
  return new RegExp(pattern).test(userNorm);
}
