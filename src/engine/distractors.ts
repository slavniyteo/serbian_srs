import type { SentenceItem, WordItem } from '../content/types';
import { normalizeRussian, normalizeSerbian } from '../lib/normalize';
import type { Rng } from '../lib/rng';
import { extractTokens, toWordBankTiles } from '../lib/tokenize';

/**
 * Selects `count` wrong options for a multiple-choice question, guaranteeing that
 * no distractor normalizes to any accepted answer or duplicates another option.
 */
export function buildChoiceOptions(params: {
  correctAnswer: string;
  acceptedAnswers: readonly string[];
  explicitDistractors?: readonly string[];
  candidateWords: readonly WordItem[];
  targetMeta?: { pos?: string; gender?: string };
  lang: 'sr' | 'ru';
  count?: number;
  rng: Rng;
}): string[] {
  const {
    correctAnswer,
    acceptedAnswers,
    explicitDistractors = [],
    candidateWords,
    targetMeta,
    lang,
    count = 3,
    rng,
  } = params;

  const norm = lang === 'sr' ? normalizeSerbian : normalizeRussian;
  const forbidden = new Set<string>(acceptedAnswers.map(norm));
  forbidden.add(norm(correctAnswer));

  const picked: string[] = [];
  const tryAdd = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    const key = norm(trimmed);
    if (!key || forbidden.has(key)) return false;
    forbidden.add(key);
    picked.push(trimmed);
    return picked.length >= count;
  };

  for (const d of rng.shuffle(explicitDistractors)) {
    if (tryAdd(d)) break;
  }

  if (picked.length < count) {
    // Tier 1: same part of speech AND gender; Tier 2: same part of speech; Tier 3: everything else.
    const tier1: WordItem[] = [];
    const tier2: WordItem[] = [];
    const tier3: WordItem[] = [];

    for (const w of candidateWords) {
      if (targetMeta?.pos && w.pos === targetMeta.pos) {
        if (targetMeta.gender && w.gender === targetMeta.gender) tier1.push(w);
        else tier2.push(w);
      } else {
        tier3.push(w);
      }
    }

    const ordered = [...rng.shuffle(tier1), ...rng.shuffle(tier2), ...rng.shuffle(tier3)];
    for (const w of ordered) {
      const text = lang === 'sr' ? w.sr : w.ru;
      if (tryAdd(text)) break;
    }
  }

  return rng.shuffle([correctAnswer, ...picked]);
}

/**
 * Builds the shuffled word bank for translating `sentence` into `targetLang`,
 * adding 2–4 plausible extra tiles that never collide with tokens of any accepted variant.
 */
export function buildWordBank(params: {
  sentence: SentenceItem;
  targetLang: 'sr' | 'ru';
  preserveCaseWords: readonly string[];
  poolWords: readonly WordItem[];
  extraCount?: number;
  rng: Rng;
}): { tiles: string[]; acceptedAnswers: string[]; canonicalAnswer: string } {
  const { sentence, targetLang, preserveCaseWords, poolWords, extraCount = 3, rng } = params;
  const norm = targetLang === 'sr' ? normalizeSerbian : normalizeRussian;

  const canonicalAnswer = targetLang === 'sr' ? sentence.sr : sentence.ru;
  const acceptedAnswers =
    targetLang === 'sr'
      ? [sentence.sr, ...(sentence.alt_sr ?? [])]
      : [sentence.ru, ...(sentence.alt_ru ?? [])];

  const requiredTiles = toWordBankTiles(canonicalAnswer, preserveCaseWords);

  // Forbid every token that appears in ANY accepted answer so extra tiles are unambiguous.
  const forbiddenTokens = new Set<string>();
  for (const ans of acceptedAnswers) {
    for (const tok of extractTokens(ans)) {
      forbiddenTokens.add(norm(tok));
    }
  }

  const extras: string[] = [];
  const tryAddTile = (tile: string): boolean => {
    const clean = tile.trim();
    if (!clean) return false;
    const key = norm(clean);
    if (!key || forbiddenTokens.has(key)) return false;
    forbiddenTokens.add(key);
    extras.push(clean);
    return extras.length >= extraCount;
  };

  if (targetLang === 'sr' && sentence.distractors) {
    for (const d of rng.shuffle(sentence.distractors)) {
      if (tryAddTile(d)) break;
    }
  }

  if (extras.length < extraCount) {
    // Prefer single-token words from pool so tile shape looks natural alongside sentence tokens.
    const candidateTokens: string[] = [];
    for (const w of rng.shuffle(poolWords)) {
      const raw = targetLang === 'sr' ? w.sr : w.ru;
      const toks = toWordBankTiles(raw, preserveCaseWords);
      if (toks.length === 1) candidateTokens.push(toks[0]!);
      else for (const t of toks) candidateTokens.push(t);
    }
    for (const tok of candidateTokens) {
      if (tryAddTile(tok)) break;
    }
  }

  return {
    tiles: rng.shuffle([...requiredTiles, ...extras]),
    acceptedAnswers,
    canonicalAnswer,
  };
}
