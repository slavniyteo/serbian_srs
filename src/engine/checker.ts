import { editDistance } from '../lib/levenshtein';
import {
  matchesSerbianWithoutDiacritics,
  normalizeRussian,
  normalizeSerbian,
} from '../lib/normalize';
import type { CheckResult } from './types';

function codePointLen(s: string): number {
  return Array.from(s).length;
}

/**
 * Checks whether `userWords` matches `targetWords` within the typo budget from `04-learning-engine.md`:
 * - Same number of words
 * - Every word with an edit is at least 5 letters long in the target and has editDistance <= 1
 * - At most 1 typo per 4 target words (`Math.max(1, Math.floor(len / 4))`)
 */
function isWithinTypoBudget(userNorm: string, targetNorm: string): boolean {
  if (!userNorm || !targetNorm) return false;
  const uWords = userNorm.split(' ');
  const tWords = targetNorm.split(' ');
  if (uWords.length !== tWords.length) return false;

  const maxTypos = Math.max(1, Math.floor(tWords.length / 4));
  let typos = 0;

  for (let i = 0; i < tWords.length; i++) {
    const uw = uWords[i]!;
    const tw = tWords[i]!;
    if (uw === tw) continue;
    if (codePointLen(tw) < 5) return false;
    if (editDistance(uw, tw) > 1) return false;
    typos += 1;
    if (typos > maxTypos) return false;
  }

  return typos > 0;
}

function pickClosestVariant(
  userNorm: string,
  accepted: readonly string[],
  normFn: (s: string) => string,
): string {
  let best = accepted[0] ?? '';
  let bestDist = Infinity;
  for (const cand of accepted) {
    const d = editDistance(userNorm, normFn(cand));
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return best;
}

/** Evaluates free-text input (`type_in`) against all accepted variants. */
export function checkFreeText(
  userInput: string,
  acceptedAnswers: readonly string[],
  answerLang: 'sr' | 'ru',
): CheckResult {
  const norm = answerLang === 'sr' ? normalizeSerbian : normalizeRussian;
  const userNorm = norm(userInput);
  const canonicalFallback = acceptedAnswers[0] ?? '';

  if (!userNorm) {
    return { correct: false, verdict: 'wrong', canonicalAnswer: canonicalFallback };
  }

  // 1. Exact match after normalization (ignores case, punctuation, ё/е, Latin vs Cyrillic)
  for (const variant of acceptedAnswers) {
    if (userNorm === norm(variant)) {
      return { correct: true, verdict: 'exact', canonicalAnswer: variant };
    }
  }

  // 2. Serbian diacritics-only mismatch (cao -> ćao, dovidjenja/dovidenja -> doviđenja)
  if (answerLang === 'sr') {
    for (const variant of acceptedAnswers) {
      if (matchesSerbianWithoutDiacritics(userNorm, norm(variant))) {
        return {
          correct: true,
          verdict: 'diacritic',
          canonicalAnswer: variant,
          notice: `Обрати внимание на буквы с диакритикой: ${variant}`,
        };
      }
    }
  }

  // 3. Minor typo in a word of >= 5 letters
  for (const variant of acceptedAnswers) {
    if (isWithinTypoBudget(userNorm, norm(variant))) {
      return {
        correct: true,
        verdict: 'typo',
        canonicalAnswer: variant,
        notice: `Небольшая опечатка: ${variant}`,
      };
    }
  }

  // 4. Wrong — show the closest accepted variant
  const closest = pickClosestVariant(userNorm, acceptedAnswers, norm);
  return {
    correct: false,
    verdict: 'wrong',
    canonicalAnswer: closest,
  };
}

/** Evaluates a tile sequence (`word_bank`) against accepted variants. */
export function checkWordBank(
  selectedTiles: readonly string[],
  acceptedAnswers: readonly string[],
  tilesLang: 'sr' | 'ru',
): CheckResult {
  const norm = tilesLang === 'sr' ? normalizeSerbian : normalizeRussian;
  const userNorm = norm(selectedTiles.join(' '));

  for (const variant of acceptedAnswers) {
    if (userNorm === norm(variant)) {
      return { correct: true, verdict: 'exact', canonicalAnswer: variant };
    }
  }

  const closest = pickClosestVariant(userNorm, acceptedAnswers, norm);
  return {
    correct: false,
    verdict: 'wrong',
    canonicalAnswer: closest,
  };
}

/** Evaluates multiple-choice (`intro`, `choose`, `fill_blank`). */
export function checkChoice(
  selectedOption: string,
  expectedAnswer: string,
  canonicalDisplay = expectedAnswer,
): CheckResult {
  const ok = normalizeSerbian(selectedOption) === normalizeSerbian(expectedAnswer);
  return {
    correct: ok,
    verdict: ok ? 'exact' : 'wrong',
    canonicalAnswer: canonicalDisplay,
  };
}
