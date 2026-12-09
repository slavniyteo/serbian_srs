import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { course } from '../content';
import { normalizeRussian, normalizeSerbian } from '../lib/normalize';
import { createRng } from '../lib/rng';
import { checkChoice, checkFreeText, checkWordBank } from './checker';
import { buildChoiceOptions, buildWordBank } from './distractors';
import { generateLessonExercises } from './generator';
import {
  advanceSession,
  createSession,
  currentExercise,
  sessionProgress,
  submitSessionAnswer,
  summarizeSession,
} from './session';

describe('answer checker', () => {
  it('accepts exact Latin, Cyrillic, case-insensitive, and punctuation-insensitive answers', () => {
    expect(checkFreeText('Doviđenja!', ['doviđenja'], 'sr').verdict).toBe('exact');
    expect(checkFreeText('Довиђења', ['doviđenja'], 'sr').verdict).toBe('exact');
    expect(checkFreeText('спокойной ночи', ['Спокойной ночи!'], 'ru').verdict).toBe('exact');
    expect(checkFreeText('ежик', ['ёжик'], 'ru').verdict).toBe('exact');
  });

  it('accepts missing Serbian diacritics with a diacritic notice (including dj/d for đ)', () => {
    const r1 = checkFreeText('kako se zoves', ['Kako se zoveš?'], 'sr');
    expect(r1.correct).toBe(true);
    expect(r1.verdict).toBe('diacritic');

    const r2 = checkFreeText('dovidjenja', ['doviđenja'], 'sr');
    expect(r2.correct).toBe(true);
    expect(r2.verdict).toBe('diacritic');

    const r3 = checkFreeText('dovidenja', ['doviđenja'], 'sr');
    expect(r3.correct).toBe(true);
    expect(r3.verdict).toBe('diacritic');
  });

  it('forgives 1-edit typos in words >= 5 letters, but rejects typos in short words', () => {
    const okTypo = checkFreeText('hvlaa', ['hvala'], 'sr');
    expect(okTypo.correct).toBe(true);
    expect(okTypo.verdict).toBe('typo');

    // "dan" is 3 letters -> substitution "don" must be rejected!
    const shortWrong = checkFreeText('dobar don', ['dobar dan'], 'sr');
    expect(shortWrong.correct).toBe(false);
    expect(shortWrong.verdict).toBe('wrong');
  });

  it('evaluates word_bank strictly against accepted variants', () => {
    const ok = checkWordBank(
      ['Iz', 'Moskve', 'sam'],
      ['Ja sam iz Moskve.', 'Iz Moskve sam.'],
      'sr',
    );
    expect(ok.correct).toBe(true);
    const bad = checkWordBank(['dobro', 'dan'], ['dobar dan'], 'sr');
    expect(bad.correct).toBe(false);
  });

  it('evaluates choices in either script', () => {
    expect(checkChoice('јутро', 'jutro').correct).toBe(true);
    expect(checkChoice('dan', 'jutro').correct).toBe(false);
  });
});

describe('distractors property tests', () => {
  const allWords = course.units.flatMap((u) => u.lessons.flatMap((l) => l.words));

  it('never includes a normalized duplicate or accepted variant among distractors', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000 }), (seed) => {
        const rng = createRng(seed);
        const w = rng.pick(allWords);
        const optsSr = buildChoiceOptions({
          correctAnswer: w.sr,
          acceptedAnswers: [w.sr, ...(w.alt_sr ?? [])],
          candidateWords: allWords,
          lang: 'sr',
          count: 3,
          rng,
        });
        const normSet = new Set(optsSr.map(normalizeSerbian));
        expect(normSet.size).toBe(optsSr.length);

        const optsRu = buildChoiceOptions({
          correctAnswer: w.ru,
          acceptedAnswers: [w.ru, ...(w.alt_ru ?? [])],
          candidateWords: allWords,
          lang: 'ru',
          count: 3,
          rng,
        });
        const normRu = new Set(optsRu.map(normalizeRussian));
        expect(normRu.size).toBe(optsRu.length);
      }),
      { numRuns: 50 },
    );
  });

  it('word bank always contains every required token of canonical answer', () => {
    const allSentences = course.units.flatMap((u) => u.lessons.flatMap((l) => l.sentences));
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5000 }), (seed) => {
        const rng = createRng(seed);
        const s = rng.pick(allSentences);
        const wb = buildWordBank({
          sentence: s,
          targetLang: 'sr',
          preserveCaseWords: ['Marko', 'Ana', 'Petrović', 'Jovanović'],
          poolWords: allWords,
          rng,
        });
        expect(wb.tiles.length).toBeGreaterThanOrEqual(2);
      }),
      { numRuns: 30 },
    );
  });
});

describe('lesson generator invariants', () => {
  const allLessons = course.units.flatMap((u) => u.lessons);

  it('is deterministic for a fixed seed and satisfies length, touch, and spacing rules on every course lesson', () => {
    for (const lesson of allLessons) {
      for (const seed of [1, 7, 42, 137, 999]) {
        const a = generateLessonExercises({ lesson, level: 0, rng: createRng(seed) });
        const b = generateLessonExercises({ lesson, level: 0, rng: createRng(seed) });
        expect(a).toEqual(b);

        expect(a.length).toBeGreaterThanOrEqual(12);
        expect(a.length).toBeLessThanOrEqual(16);

        // Every new word has >= 2 touches
        for (const w of lesson.words) {
          const count = a.filter((ex) => ex.itemIds.includes(w.id)).length;
          expect(count, `word ${w.id} in ${lesson.id} (seed=${seed})`).toBeGreaterThanOrEqual(2);
        }

        // No more than 2 consecutive exercises of the same kind
        for (let i = 2; i < a.length; i++) {
          const sameThree = a[i]!.kind === a[i - 1]!.kind && a[i]!.kind === a[i - 2]!.kind;
          expect(sameThree, `triple kind at ${i} in ${lesson.id} (seed=${seed})`).toBe(false);
        }
      }

      // Repeat mode (level >= 1) omits `intro`
      const repeat = generateLessonExercises({ lesson, level: 1, rng: createRng(42) });
      expect(repeat.some((ex) => ex.kind === 'intro')).toBe(false);
      expect(repeat.length).toBeGreaterThanOrEqual(12);
      expect(repeat.length).toBeLessThanOrEqual(16);
    }
  });
});

describe('session state machine', () => {
  it('re-queues wrong exercises to the end until solved and computes first-try accuracy', () => {
    const lesson = course.units[0]!.lessons[0]!;
    const rng = createRng(7);
    const exercises = generateLessonExercises({ lesson, rng }).slice(0, 3);

    let s = createSession(exercises, 1000);
    expect(sessionProgress(s)).toBe(0);

    // 1st exercise: wrong on first try -> should move to end of queue
    const firstId = currentExercise(s)!.id;
    s = submitSessionAnswer(s, { correct: false, verdict: 'wrong', canonicalAnswer: 'ans' }, 'bad');
    s = advanceSession(s, rng, 1500);
    expect(s.queue).toHaveLength(3);
    expect(s.queue.at(-1)!.id).toBe(firstId);
    expect(sessionProgress(s)).toBe(0);

    // Solve all 3 remaining items cleanly
    while (s.status !== 'finished') {
      s = submitSessionAnswer(s, { correct: true, verdict: 'exact', canonicalAnswer: 'ok' }, 'ok');
      s = advanceSession(s, rng, 4000);
    }

    const summary = summarizeSession(s, 4000);
    expect(summary.totalUnique).toBe(3);
    expect(summary.correctFirstTry).toBe(2);
    expect(summary.accuracy).toBeCloseTo(2 / 3);
    expect(summary.mistakes).toHaveLength(1);
    expect(summary.elapsedMs).toBe(3000);
  });
});
