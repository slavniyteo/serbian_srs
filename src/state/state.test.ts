import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { course } from '../content';
import { applySessionToCards, selectReviewItemIds } from '../engine/srs';
import { computeStreak } from '../engine/streak';
import { computeUnlockedLessons, pickContinueTarget } from '../engine/unlock';
import { MemoryKV } from '../platform/kv/memory';
import { META_KEY, encodeProgress, readProgressFromCloud } from './codec';
import { mergeProgress, progressEquals } from './merge';
import { SyncManager } from './sync';
import { CURRENT_SCHEMA, createEmptyProgress, type DailyGoalXp, type Progress } from './types';

const dailyGoalArb = fc.constantFrom<DailyGoalXp>(10, 20, 30, 50);

const progressArb: fc.Arbitrary<Progress> = fc.record({
  schema: fc.constant(CURRENT_SCHEMA),
  lessons: fc.dictionary(
    fc.constantFrom('u00.l01', 'u00.l02', 'u00.l03', 'u01.l01'),
    fc.record({
      completions: fc.integer({ min: 0, max: 10 }),
      bestAccuracy: fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
      lastAt: fc.integer({ min: 0, max: 2_000_000 }),
    }),
  ),
  cards: fc.dictionary(
    fc.constantFrom('w.zdravo', 'w.hvala', 's.u00.l01.01'),
    fc.record({
      dueAt: fc.integer({ min: 1000, max: 9_000_000 }),
      lastReviewAt: fc.option(fc.integer({ min: 1000, max: 9_000_000 }), { nil: null }),
      stability: fc.integer({ min: 0, max: 1000 }).map((n) => n / 10),
      difficulty: fc.integer({ min: 1, max: 100 }).map((n) => n / 10),
      scheduledDays: fc.integer({ min: 0, max: 30 }),
      learningSteps: fc.integer({ min: 0, max: 3 }),
      reps: fc.integer({ min: 1, max: 20 }),
      lapses: fc.integer({ min: 0, max: 5 }),
      state: fc.constantFrom<0 | 1 | 2 | 3>(0, 1, 2, 3),
      updatedAt: fc.integer({ min: 1, max: 50 }), // small range to exercise tie-breakers!
    }),
  ),
  xp: fc.dictionary(
    fc.constantFrom('2026-12-04', '2026-12-05', '2026-12-06'),
    fc.dictionary(fc.constantFrom('devA', 'devB'), fc.integer({ min: 0, max: 100 })),
  ),
  settings: fc.record({
    dailyGoal: dailyGoalArb,
    script: fc.constantFrom<'lat' | 'cyr'>('lat', 'cyr'),
    soundEnabled: fc.boolean(),
    unlockAll: fc.boolean(),
    updatedAt: fc.integer({ min: 0, max: 20 }),
  }),
  reports: fc.dictionary(
    fc.constantFrom('r1', 'r2'),
    fc.record({
      id: fc.constantFrom('r1', 'r2'),
      lessonId: fc.constant('u00.l01'),
      exerciseKind: fc.constant('type_in'),
      prompt: fc.constant('привет'),
      userAnswer: fc.constant('ćao'),
      expectedAnswer: fc.constant('zdravo'),
      createdAt: fc.integer({ min: 1, max: 100 }),
      updatedAt: fc.integer({ min: 1, max: 20 }),
      sent: fc.boolean(),
    }),
  ),
});

describe('mergeProgress CRDT laws', () => {
  it('is idempotent, commutative, and associative', () => {
    fc.assert(
      fc.property(progressArb, progressArb, progressArb, (a, b, c) => {
        expect(progressEquals(mergeProgress(a, a), a)).toBe(true);
        expect(progressEquals(mergeProgress(a, b), mergeProgress(b, a))).toBe(true);
        expect(
          progressEquals(
            mergeProgress(mergeProgress(a, b), c),
            mergeProgress(a, mergeProgress(b, c)),
          ),
        ).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});

describe('CloudStorage codec & SyncManager resilience', () => {
  it('roundtrips large multi-chunk progress payloads within 4096-char CloudStorage limits', async () => {
    const p = createEmptyProgress();
    // Create 600 cards so compressed payload spans multiple 4000-char chunks
    for (let i = 0; i < 600; i++) {
      p.cards[`w.item_${i}_${'x'.repeat(20)}`] = {
        dueAt: 1_700_000_000_000 + i * 1379,
        lastReviewAt: 1_700_000_000_000 - i * 997,
        stability: 3.14159 + (i % 17),
        difficulty: 5.4321 + (i % 5),
        scheduledDays: i % 30,
        learningSteps: i % 3,
        reps: (i % 12) + 1,
        lapses: i % 4,
        state: 2,
        updatedAt: 1_700_000_000_000 + i,
      };
    }

    const encoded = encodeProgress(p, 'gen1_0');
    expect(encoded.chunks.length).toBeGreaterThanOrEqual(2);
    for (const c of encoded.chunks) {
      expect(c.value.length).toBeLessThanOrEqual(4000);
    }

    const kv = new MemoryKV();
    for (const c of encoded.chunks) await kv.set(c.key, c.value);
    await kv.set(META_KEY, encoded.metaJson);

    const decoded = await readProgressFromCloud(kv);
    expect(decoded.status).toBe('ok');
    if (decoded.status === 'ok') {
      expect(progressEquals(decoded.progress, p)).toBe(true);
    }
  });

  it('keeps previous cloud generation intact if write fails mid-push before p_meta flip', async () => {
    const cloud = new MemoryKV();
    const localA = new MemoryKV();
    const mgrA = new SyncManager({ localKv: localA, cloudKv: cloud, debounceMs: 50_000 });
    await mgrA.init();

    const initial = createEmptyProgress();
    initial.lessons['u00.l01'] = { completions: 1, bestAccuracy: 1, lastAt: 1000 };
    await mgrA.saveLocal(initial, true);
    expect(mgrA.getSyncInfo().status).toBe('synced');

    // Now simulate failure right when writing p_meta on a second update:
    cloud.failHook = (op, key) => {
      if (op === 'set' && key === META_KEY) throw new Error('network drop');
    };
    const second = {
      ...initial,
      lessons: {
        ...initial.lessons,
        'u00.l02': { completions: 1, bestAccuracy: 0.9, lastAt: 2000 },
      },
    };
    await mgrA.saveLocal(second, true);
    expect(mgrA.getSyncInfo().status).toBe('error');

    // Another device reading cloud still sees the intact first generation!
    cloud.failHook = null;
    const readBack = await readProgressFromCloud(cloud);
    expect(readBack.status).toBe('ok');
    if (readBack.status === 'ok') {
      expect(readBack.progress.lessons['u00.l01']?.completions).toBe(1);
      expect(readBack.progress.lessons['u00.l02']).toBeUndefined();
    }
  });

  it('merges concurrent progress from two devices without losing XP or lessons', async () => {
    const cloud = new MemoryKV();
    const mgrPhone = new SyncManager({ localKv: new MemoryKV(), cloudKv: cloud });
    const mgrDesktop = new SyncManager({ localKv: new MemoryKV(), cloudKv: cloud });

    await mgrPhone.init();
    await mgrDesktop.init();

    const phoneState = createEmptyProgress();
    phoneState.lessons['u00.l01'] = { completions: 1, bestAccuracy: 1, lastAt: 100 };
    phoneState.xp['2026-12-06'] = { dev_phone: 15 };
    await mgrPhone.saveLocal(phoneState, true);

    const desktopState = createEmptyProgress();
    desktopState.lessons['u00.l02'] = { completions: 1, bestAccuracy: 0.85, lastAt: 200 };
    desktopState.xp['2026-12-06'] = { dev_desktop: 10 };
    await mgrDesktop.saveLocal(desktopState, true);

    await mgrPhone.syncNow();

    expect(mgrPhone.getProgress().lessons['u00.l01']?.completions).toBe(1);
    expect(mgrPhone.getProgress().lessons['u00.l02']?.completions).toBe(1);
    expect(mgrPhone.getProgress().xp['2026-12-06']).toEqual({
      dev_desktop: 10,
      dev_phone: 15,
    });
  });

  it('refuses to overwrite cloud when cloud schema is newer than app schema', async () => {
    const cloud = new MemoryKV();
    await cloud.set(
      META_KEY,
      JSON.stringify({ v: 1, schema: 99, gen: 'future_1', n: 1, sum: '00000000' }),
    );
    const mgr = new SyncManager({ localKv: new MemoryKV(), cloudKv: cloud });
    await mgr.init();
    await mgr.syncNow();
    expect(mgr.getSyncInfo().status).toBe('update_required');
  });
});

describe('streak, unlock, and FSRS', () => {
  it('preserves streak when today is not yet active, and resets after a missed day', () => {
    const xp = {
      '2026-12-04': { d1: 10 },
      '2026-12-05': { d1: 15 },
    };
    expect(computeStreak(xp, '2026-12-06')).toEqual({
      current: 2,
      best: 2,
      activeToday: false,
    });
    expect(computeStreak(xp, '2026-12-07')).toEqual({
      current: 0,
      best: 2,
      activeToday: false,
    });
  });

  it('unlocks lessons sequentially and advances continue target', () => {
    const firstId = course.units[0]!.lessons[0]!.id;
    const secondId = course.units[0]!.lessons[1]!.id;
    const unlocked0 = computeUnlockedLessons(course, {}, false);
    expect(unlocked0.get(firstId)).toBe(true);
    expect(unlocked0.get(secondId)).toBe(false);
    expect(pickContinueTarget(course, {}, false)).toEqual({
      kind: 'lesson',
      lessonId: firstId,
    });

    const afterL1 = { [firstId]: { completions: 1, bestAccuracy: 1, lastAt: 1 } };
    expect(computeUnlockedLessons(course, afterL1, false).get(secondId)).toBe(true);
    expect(pickContinueTarget(course, afterL1, false)).toEqual({
      kind: 'lesson',
      lessonId: secondId,
    });
  });

  it('schedules FSRS cards and prioritizes due items for review', () => {
    const now = Date.UTC(2026, 11, 6, 12, 0, 0);
    let cards = applySessionToCards(
      {},
      [
        { itemId: 'w.zdravo', outcome: 'good', onlyRecognition: false },
        { itemId: 'w.hvala', outcome: 'again', onlyRecognition: false },
        { itemId: 'w.molim', outcome: 'good', onlyRecognition: true },
      ],
      now,
    );

    expect(cards['w.zdravo']?.reps).toBe(1);
    expect(cards['w.hvala']?.lastOutcome).toBe('again');

    // Advance 2 hours: 'again' (1m step) and 'hard'/'good' (10m learning step) become due
    const valid = new Set(['w.zdravo', 'w.hvala', 'w.molim']);
    const selected = selectReviewItemIds(cards, valid, now + 2 * 3600_000, 10);
    expect(selected).toHaveLength(3);

    // Promote w.zdravo across multiple days into Review state (`state === 2`)
    let t = now + 86_400_000;
    for (let i = 0; i < 3; i++) {
      cards = applySessionToCards(
        cards,
        [{ itemId: 'w.zdravo', outcome: 'good', onlyRecognition: false }],
        t,
      );
      t = cards['w.zdravo']!.dueAt + 60_000;
    }
    expect(cards['w.zdravo']?.state).toBe(2);
  });
});
