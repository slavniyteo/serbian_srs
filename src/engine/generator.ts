import type { Lesson, ManualExercise, SentenceItem, WordItem } from '../content/types';
import { normalizeSerbian } from '../lib/normalize';
import type { Rng } from '../lib/rng';
import { extractTokens } from '../lib/tokenize';
import { buildChoiceOptions, buildWordBank } from './distractors';
import type {
  ChooseExerciseInstance,
  Exercise,
  FillBlankExerciseInstance,
  IntroExercise,
  MatchPairsExercise,
  TypeInExercise,
  WordBankExercise,
} from './types';

export interface LessonGeneratorInput {
  lesson: Lesson;
  /** Words from previously completed lessons (for richer distractors and review). */
  seenWords?: readonly WordItem[];
  /** Weak/due items from SRS to mix 2–3 review exercises into the lesson. */
  reviewWords?: readonly WordItem[];
  reviewSentences?: readonly SentenceItem[];
  /** Number of times this lesson was already completed (`0` = first run with `intro` cards). */
  level?: number;
  rng: Rng;
}

const MIN_EXERCISES = 12;
const MAX_EXERCISES = 16;

function findWordsInText(text: string, words: readonly WordItem[]): string[] {
  const normText = ` ${normalizeSerbian(text)} `;
  const matched: string[] = [];
  for (const w of words) {
    const forms = [w.sr, ...(w.alt_sr ?? [])];
    if (forms.some((f) => normText.includes(` ${normalizeSerbian(f)} `))) {
      matched.push(w.id);
    }
  }
  return matched;
}

function makeIntro(word: WordItem, pool: readonly WordItem[], id: string, rng: Rng): IntroExercise {
  const options = buildChoiceOptions({
    correctAnswer: word.ru,
    acceptedAnswers: [word.ru, ...(word.alt_ru ?? [])],
    candidateWords: pool,
    targetMeta: { pos: word.pos, gender: word.gender },
    lang: 'ru',
    count: 2,
    rng,
  });
  return {
    id,
    kind: 'intro',
    itemIds: [word.id],
    word,
    options,
    answer: word.ru,
    note: word.note,
  };
}

function makeWordChoose(
  word: WordItem,
  direction: 'sr2ru' | 'ru2sr',
  pool: readonly WordItem[],
  id: string,
  rng: Rng,
): ChooseExerciseInstance {
  const isSr2Ru = direction === 'sr2ru';
  const answer = isSr2Ru ? word.ru : word.sr;
  const accepted = isSr2Ru ? [word.ru, ...(word.alt_ru ?? [])] : [word.sr, ...(word.alt_sr ?? [])];
  const options = buildChoiceOptions({
    correctAnswer: answer,
    acceptedAnswers: accepted,
    explicitDistractors: !isSr2Ru ? word.distractors : undefined,
    candidateWords: pool,
    targetMeta: { pos: word.pos, gender: word.gender },
    lang: isSr2Ru ? 'ru' : 'sr',
    count: 3,
    rng,
  });
  return {
    id,
    kind: 'choose',
    direction,
    itemIds: [word.id],
    prompt: isSr2Ru ? word.sr : word.ru,
    promptLang: isSr2Ru ? 'sr' : 'ru',
    promptCyr: isSr2Ru ? word.cyr : undefined,
    options,
    optionsLang: isSr2Ru ? 'ru' : 'sr',
    answer,
    note: word.note,
  };
}

function makeWordTypeIn(word: WordItem, id: string): TypeInExercise {
  return {
    id,
    kind: 'type_in',
    direction: 'ru2sr',
    itemIds: [word.id],
    prompt: word.ru,
    promptLang: 'ru',
    answerLang: 'sr',
    acceptedAnswers: [word.sr, ...(word.alt_sr ?? [])],
    canonicalAnswer: word.sr,
    note: word.note,
  };
}

function makeSentenceWordBank(
  sentence: SentenceItem,
  direction: 'sr2ru' | 'ru2sr',
  lessonWords: readonly WordItem[],
  poolWords: readonly WordItem[],
  names: readonly string[],
  id: string,
  rng: Rng,
): WordBankExercise {
  const targetLang = direction === 'sr2ru' ? 'ru' : 'sr';
  const built = buildWordBank({
    sentence,
    targetLang,
    preserveCaseWords: names,
    poolWords,
    extraCount: 3,
    rng,
  });
  const containedWords = findWordsInText(sentence.sr, lessonWords);
  return {
    id,
    kind: 'word_bank',
    direction,
    itemIds: [sentence.id, ...containedWords],
    prompt: direction === 'sr2ru' ? sentence.sr : sentence.ru,
    promptLang: direction === 'sr2ru' ? 'sr' : 'ru',
    promptCyr: direction === 'sr2ru' ? sentence.cyr : undefined,
    tilesLang: targetLang,
    tiles: built.tiles,
    acceptedAnswers: built.acceptedAnswers,
    canonicalAnswer: built.canonicalAnswer,
    note: sentence.note,
  };
}

function makeSentenceTypeIn(
  sentence: SentenceItem,
  lessonWords: readonly WordItem[],
  id: string,
): TypeInExercise {
  const containedWords = findWordsInText(sentence.sr, lessonWords);
  return {
    id,
    kind: 'type_in',
    direction: 'ru2sr',
    itemIds: [sentence.id, ...containedWords],
    prompt: sentence.ru,
    promptLang: 'ru',
    answerLang: 'sr',
    acceptedAnswers: [sentence.sr, ...(sentence.alt_sr ?? [])],
    canonicalAnswer: sentence.sr,
    note: sentence.note,
  };
}

function makeMatchPairs(words: readonly WordItem[], id: string, rng: Rng): MatchPairsExercise {
  const selected = words.slice(0, 5);
  const indices = selected.map((_, idx) => idx);
  return {
    id,
    kind: 'match_pairs',
    itemIds: selected.map((w) => w.id),
    pairs: selected.map((w) => ({ itemId: w.id, sr: w.sr, cyr: w.cyr, ru: w.ru })),
    leftOrder: rng.shuffle(indices),
    rightOrder: rng.shuffle(indices),
  };
}

function makeManualExercise(
  ex: ManualExercise,
  lessonWords: readonly WordItem[],
  id: string,
  rng: Rng,
): FillBlankExerciseInstance | ChooseExerciseInstance {
  if (ex.type === 'fill_blank') {
    const [before = '', after = ''] = ex.sr.split('___');
    const filled = ex.sr.replace('___', ex.answer);
    return {
      id,
      kind: 'fill_blank',
      itemIds: findWordsInText(filled, lessonWords),
      srBefore: before,
      srAfter: after,
      ru: ex.ru,
      options: rng.shuffle(ex.options),
      answer: ex.answer,
      canonicalFilled: filled,
      explain: ex.explain,
    };
  }
  return {
    id,
    kind: 'choose',
    direction: 'manual',
    itemIds: findWordsInText(`${ex.prompt} ${ex.answer}`, lessonWords),
    prompt: ex.prompt,
    promptLang: 'ru',
    options: rng.shuffle(ex.options),
    optionsLang: 'sr',
    answer: ex.answer,
    explain: ex.explain,
  };
}

/**
 * Orders exercises so:
 *  - No more than 2 consecutive exercises share the same `kind`
 *  - Adjacent exercises do not focus on the exact same primary `itemIds[0]`
 *  - Any `intro` for word W appears BEFORE later practice exercises touching W
 */
function arrangeExercises(intros: IntroExercise[], practices: Exercise[], rng: Rng): Exercise[] {
  if (intros.length === 0) {
    return enforceSpacing(practices, rng);
  }

  // Interleave intros in batches of 1–2 with practice exercises that only reference already-introduced words.
  const introducedIds = new Set<string>();
  const remainingIntros = [...intros];
  const remainingPractice = [...practices];
  const lessonNewWordIds = new Set(intros.map((i) => i.word.id));
  const result: Exercise[] = [];

  const isReady = (ex: Exercise): boolean =>
    ex.itemIds.every((id) => !lessonNewWordIds.has(id) || introducedIds.has(id));

  while (remainingIntros.length > 0 || remainingPractice.length > 0) {
    const lastKind = result.at(-1)?.kind;
    const prevKind = result.at(-2)?.kind;
    const canPlaceIntro = !(lastKind === 'intro' && prevKind === 'intro');
    const primaryLast = result.at(-1)?.itemIds[0];

    // Calculate if we MUST place an intro now so remaining practices have enough slots to break up intros.
    const mustBreakIntro = !canPlaceIntro;
    const maxFutureIntroCapacity = (remainingPractice.length + 1) * 2;
    const shouldPreferIntro =
      remainingIntros.length > 0 &&
      canPlaceIntro &&
      (remainingPractice.length === 0 ||
        remainingIntros.length >= maxFutureIntroCapacity - 1 ||
        lastKind !== 'intro');

    if (shouldPreferIntro && !mustBreakIntro) {
      const nextIntro = remainingIntros.shift()!;
      introducedIds.add(nextIntro.word.id);
      result.push(nextIntro);
      continue;
    }

    // Pick a ready practice exercise that doesn't violate kind-run or primary-item adjacency.
    let idx = remainingPractice.findIndex(
      (p) =>
        isReady(p) &&
        !(p.kind === lastKind && p.kind === prevKind) &&
        (p.itemIds[0] === undefined || p.itemIds[0] !== primaryLast),
    );
    if (idx === -1) {
      idx = remainingPractice.findIndex(
        (p) => !(p.kind === lastKind && p.kind === prevKind) && isReady(p),
      );
    }
    if (idx === -1 && remainingIntros.length > 0 && canPlaceIntro) {
      const nextIntro = remainingIntros.shift()!;
      introducedIds.add(nextIntro.word.id);
      result.push(nextIntro);
      continue;
    }
    if (idx === -1) {
      // Relax readiness if needed so we never deadlock, preferring different kind.
      idx = remainingPractice.findIndex((p) => !(p.kind === lastKind && p.kind === prevKind));
    }
    if (idx === -1) idx = 0;

    if (remainingPractice.length > 0) {
      const [chosen] = remainingPractice.splice(idx, 1);
      if (chosen) result.push(chosen);
    } else if (remainingIntros.length > 0) {
      const nextIntro = remainingIntros.shift()!;
      introducedIds.add(nextIntro.word.id);
      result.push(nextIntro);
    }
  }

  return result;
}

function enforceSpacing(items: Exercise[], rng: Rng): Exercise[] {
  const pool = rng.shuffle(items);
  const out: Exercise[] = [];
  while (pool.length > 0) {
    const lastKind = out.at(-1)?.kind;
    const prevKind = out.at(-2)?.kind;
    const primaryLast = out.at(-1)?.itemIds[0];

    let idx = pool.findIndex(
      (p) =>
        !(p.kind === lastKind && p.kind === prevKind) &&
        (p.itemIds[0] === undefined || p.itemIds[0] !== primaryLast),
    );
    if (idx === -1) {
      idx = pool.findIndex((p) => !(p.kind === lastKind && p.kind === prevKind));
    }
    if (idx === -1) idx = 0;
    out.push(pool.splice(idx, 1)[0]!);
  }
  return out;
}

/** Generates a 12–16 exercise lesson session following `04-learning-engine.md`. */
export function generateLessonExercises(input: LessonGeneratorInput): Exercise[] {
  const { lesson, seenWords = [], reviewWords = [], reviewSentences = [], level = 0, rng } = input;

  const allPoolWords = [...lesson.words, ...seenWords];
  let seq = 0;
  const nextId = () => `${lesson.id}#${++seq}`;

  const touches = new Map<string, number>();
  const recordTouches = (ex: Exercise) => {
    for (const id of ex.itemIds) touches.set(id, (touches.get(id) ?? 0) + 1);
  };

  const intros: IntroExercise[] = [];
  const practices: Exercise[] = [];

  // 1. First-time run: introduce every new word.
  if (level === 0) {
    for (const w of lesson.words) {
      const intro = makeIntro(w, allPoolWords, nextId(), rng);
      intros.push(intro);
      recordTouches(intro);
    }
  }

  // 2. Manual grammar exercises (up to 2 on first run if 9–10 words so budget stays <= 16, all on repeat runs).
  const manualBudget =
    level === 0 && lesson.words.length >= 9
      ? Math.min(2, lesson.exercises.length)
      : lesson.exercises.length;
  for (const mEx of rng.shuffle(lesson.exercises).slice(0, manualBudget)) {
    const inst = makeManualExercise(mEx, lesson.words, nextId(), rng);
    practices.push(inst);
    recordTouches(inst);
  }

  // 3. Sentence exercises — pick sentences that maximize coverage of still-undertouched words.
  const sentenceBudget =
    level === 0
      ? Math.max(3, 14 - intros.length - practices.length)
      : Math.min(6, lesson.sentences.length + 1);
  const shuffledSentences = rng.shuffle(lesson.sentences);
  shuffledSentences.sort((a, b) => {
    const covA = findWordsInText(a.sr, lesson.words).filter(
      (id) => (touches.get(id) ?? 0) < 2,
    ).length;
    const covB = findWordsInText(b.sr, lesson.words).filter(
      (id) => (touches.get(id) ?? 0) < 2,
    ).length;
    return covB - covA;
  });

  for (let i = 0; i < Math.min(sentenceBudget, shuffledSentences.length); i++) {
    const s = shuffledSentences[i]!;
    const allowedDirs = s.directions ?? ['sr2ru', 'ru2sr'];
    if (
      level >= 1 &&
      i % 3 === 2 &&
      allowedDirs.includes('ru2sr') &&
      extractTokens(s.sr).length <= 6
    ) {
      const ti = makeSentenceTypeIn(s, lesson.words, nextId());
      practices.push(ti);
      recordTouches(ti);
    } else {
      const preferredDir =
        level >= 1
          ? i % 2 === 0
            ? 'ru2sr'
            : 'sr2ru'
          : i === 0
            ? 'sr2ru'
            : i % 2 === 0
              ? 'sr2ru'
              : 'ru2sr';
      const dir = allowedDirs.includes(preferredDir) ? preferredDir : allowedDirs[0]!;
      const wb = makeSentenceWordBank(
        s,
        dir,
        lesson.words,
        allPoolWords,
        lesson.names,
        nextId(),
        rng,
      );
      practices.push(wb);
      recordTouches(wb);
    }
  }

  // 4. One `match_pairs` per lesson (prioritizing words with the fewest touches so far!).
  if (allPoolWords.length >= 3) {
    const sortedByNeed = [...lesson.words].sort(
      (a, b) => (touches.get(a.id) ?? 0) - (touches.get(b.id) ?? 0),
    );
    const pairPool = [...sortedByNeed, ...rng.shuffle(reviewWords), ...rng.shuffle(seenWords)];
    const uniquePairWords: WordItem[] = [];
    const seenPairIds = new Set<string>();
    for (const w of pairPool) {
      if (!seenPairIds.has(w.id)) {
        seenPairIds.add(w.id);
        uniquePairWords.push(w);
      }
      if (uniquePairWords.length >= 5) break;
    }
    const mp = makeMatchPairs(uniquePairWords, nextId(), rng);
    practices.push(mp);
    recordTouches(mp);
  }

  // 5. Guarantee >= 2 touches for every new word in the lesson (within MAX_EXERCISES).
  // If multiple words still have < 2 touches and budget is tight, group up to 5 of them into one extra match_pairs or targeted exercises.
  const undertouched = () => lesson.words.filter((w) => (touches.get(w.id) ?? 0) < 2);
  while (undertouched().length > 0 && intros.length + practices.length < MAX_EXERCISES) {
    const missing = undertouched();
    const remainingSlots = MAX_EXERCISES - (intros.length + practices.length);
    if (missing.length > remainingSlots && missing.length >= 2) {
      // Cover up to 5 undertouched words in a single pair-matching exercise!
      const filler = lesson.words.filter((w) => !missing.some((m) => m.id === w.id));
      const mp = makeMatchPairs([...missing, ...filler].slice(0, 5), nextId(), rng);
      practices.push(mp);
      recordTouches(mp);
      continue;
    }
    const w = missing[0]!;
    const ex =
      level >= 1 || rng.next() < 0.45
        ? makeWordTypeIn(w, nextId())
        : makeWordChoose(w, 'ru2sr', allPoolWords, nextId(), rng);
    practices.push(ex);
    recordTouches(ex);
  }

  // 6. Mix in 1–2 SRS review items if room remains.
  for (const rw of rng.shuffle(reviewWords).slice(0, 2)) {
    if (intros.length + practices.length >= MAX_EXERCISES - 1) break;
    practices.push(makeWordTypeIn(rw, nextId()));
  }
  for (const rs of rng.shuffle(reviewSentences).slice(0, 1)) {
    if (intros.length + practices.length >= MAX_EXERCISES) break;
    practices.push(
      makeSentenceWordBank(rs, 'ru2sr', lesson.words, allPoolWords, lesson.names, nextId(), rng),
    );
  }

  // 7. Pad up to MIN_EXERCISES (12) with active recall (`type_in` / `choose` / `word_bank`).
  let padIdx = 0;
  while (intros.length + practices.length < MIN_EXERCISES) {
    const kindCycle = padIdx % 3;
    if (kindCycle === 0) {
      const w = lesson.words[padIdx % lesson.words.length]!;
      const ex = makeWordTypeIn(w, nextId());
      practices.push(ex);
      recordTouches(ex);
    } else if (kindCycle === 1) {
      const w = lesson.words[(padIdx + 1) % lesson.words.length]!;
      const dir = level >= 1 ? 'ru2sr' : padIdx % 2 === 0 ? 'ru2sr' : 'sr2ru';
      const ex = makeWordChoose(w, dir, allPoolWords, nextId(), rng);
      practices.push(ex);
      recordTouches(ex);
    } else {
      const s = lesson.sentences[padIdx % lesson.sentences.length]!;
      const ex = makeSentenceWordBank(
        s,
        'ru2sr',
        lesson.words,
        allPoolWords,
        lesson.names,
        nextId(),
        rng,
      );
      practices.push(ex);
      recordTouches(ex);
    }
    padIdx += 1;
  }

  const trimmedPractices = practices.slice(0, Math.max(0, MAX_EXERCISES - intros.length));
  return arrangeExercises(intros, trimmedPractices, rng);
}

/** Generates a focused SRS review session (up to 15 exercises, reproduction-heavy). */
export function generateReviewExercises(params: {
  dueWords: readonly WordItem[];
  dueSentences: readonly SentenceItem[];
  allKnownWords: readonly WordItem[];
  names: readonly string[];
  rng: Rng;
}): Exercise[] {
  const { dueWords, dueSentences, allKnownWords, names, rng } = params;
  const exercises: Exercise[] = [];
  let seq = 0;
  const nextId = () => `review#${++seq}`;

  if (dueWords.length >= 4) {
    exercises.push(makeMatchPairs(dueWords.slice(0, 5), nextId(), rng));
  }

  for (let i = 0; i < dueWords.length && exercises.length < 15; i++) {
    const w = dueWords[i]!;
    if (i % 3 === 2 && allKnownWords.length >= 4) {
      exercises.push(makeWordChoose(w, 'ru2sr', allKnownWords, nextId(), rng));
    } else {
      exercises.push(makeWordTypeIn(w, nextId()));
    }
  }

  for (let i = 0; i < dueSentences.length && exercises.length < 15; i++) {
    const s = dueSentences[i]!;
    if (i % 2 === 0 || extractTokens(s.sr).length > 6) {
      exercises.push(
        makeSentenceWordBank(s, 'ru2sr', allKnownWords, allKnownWords, names, nextId(), rng),
      );
    } else {
      exercises.push(makeSentenceTypeIn(s, allKnownWords, nextId()));
    }
  }

  return enforceSpacing(exercises, rng);
}
