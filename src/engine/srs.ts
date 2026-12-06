import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from 'ts-fsrs';
import type { ItemOutcomeKind, ItemSessionSummary } from './session';

/**
 * Compact, pure-JSON representation of an FSRS card stored in `Progress.cards`.
 * Avoids `Date` instances so serialization/merge is exact and deterministic.
 */
export interface SrsCardRecord {
  dueAt: number;
  lastReviewAt: number | null;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  /** `0=New, 1=Learning, 2=Review, 3=Relearning` */
  state: 0 | 1 | 2 | 3;
  lastOutcome?: ItemOutcomeKind;
  lastAgainAt?: number;
  updatedAt: number;
}

const scheduler = fsrs({
  request_retention: 0.9,
  enable_fuzz: false,
  enable_short_term: true,
});

function toFsrsCard(rec: SrsCardRecord): Card {
  return {
    due: new Date(rec.dueAt),
    stability: rec.stability,
    difficulty: rec.difficulty,
    scheduled_days: rec.scheduledDays,
    learning_steps: rec.learningSteps,
    reps: rec.reps,
    lapses: rec.lapses,
    state: rec.state as State,
    last_review: rec.lastReviewAt !== null ? new Date(rec.lastReviewAt) : undefined,
  };
}

function fromFsrsCard(
  card: Card,
  outcome: ItemOutcomeKind,
  prevAgainAt: number | undefined,
  nowMs: number,
): SrsCardRecord {
  return {
    dueAt: card.due.getTime(),
    lastReviewAt: card.last_review ? card.last_review.getTime() : nowMs,
    stability: Number(card.stability.toFixed(6)),
    difficulty: Number(card.difficulty.toFixed(6)),
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as 0 | 1 | 2 | 3,
    lastOutcome: outcome,
    lastAgainAt: outcome === 'again' ? nowMs : prevAgainAt,
    updatedAt: nowMs,
  };
}

export function createNewSrsRecord(nowMs = Date.now()): SrsCardRecord {
  const empty = createEmptyCard(new Date(nowMs));
  return {
    dueAt: empty.due.getTime(),
    lastReviewAt: null,
    stability: 0,
    difficulty: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    updatedAt: nowMs,
  };
}

function mapOutcomeToGrade(
  summary: ItemSessionSummary,
  existing: SrsCardRecord | undefined,
): Grade {
  const isNewEncounter = !existing || existing.state === State.New;
  // Recognition-only exposure cannot promote above Hard on first encounter (`04-learning-engine.md`).
  if (summary.onlyRecognition && isNewEncounter && summary.outcome !== 'again') {
    return Rating.Hard;
  }
  switch (summary.outcome) {
    case 'again':
      return Rating.Again;
    case 'hard':
      return Rating.Hard;
    case 'easy':
      // Easy is awarded only when the card is already in Review stage (`04-learning-engine.md`).
      return existing?.state === State.Review ? Rating.Easy : Rating.Good;
    case 'good':
      return Rating.Good;
  }
}

/** Applies session item outcomes to the user's SRS card map, returning an updated copy. */
export function applySessionToCards(
  cards: Readonly<Record<string, SrsCardRecord>>,
  outcomes: readonly ItemSessionSummary[],
  nowMs = Date.now(),
): Record<string, SrsCardRecord> {
  const nextCards: Record<string, SrsCardRecord> = { ...cards };
  const nowDate = new Date(nowMs);

  for (const item of outcomes) {
    const prev = nextCards[item.itemId];
    const base = prev ?? createNewSrsRecord(nowMs);
    const grade = mapOutcomeToGrade(item, prev);
    const scheduled = scheduler.next(toFsrsCard(base), nowDate, grade);
    nextCards[item.itemId] = fromFsrsCard(scheduled.card, item.outcome, prev?.lastAgainAt, nowMs);
  }

  return nextCards;
}

export function cardRetrievability(rec: SrsCardRecord, nowMs = Date.now()): number {
  if (rec.state === 0) return 0;
  return scheduler.retrievability(toFsrsCard(rec), new Date(nowMs));
}

export function countDueCards(
  cards: Readonly<Record<string, SrsCardRecord>>,
  validItemIds: ReadonlySet<string>,
  nowMs = Date.now(),
): number {
  let count = 0;
  for (const [id, rec] of Object.entries(cards)) {
    if (validItemIds.has(id) && rec.reps > 0 && rec.dueAt <= nowMs) count += 1;
  }
  return count;
}

/** Counts items that have graduated into the long-term `Review` stage (`state === 2`). */
export function countLearnedCards(
  cards: Readonly<Record<string, SrsCardRecord>>,
  validItemIds: ReadonlySet<string>,
): number {
  let count = 0;
  for (const [id, rec] of Object.entries(cards)) {
    if (validItemIds.has(id) && rec.state === 2) count += 1;
  }
  return count;
}

/**
 * Selects up to `limit` (default 15) item IDs for a Review session (`04-learning-engine.md`):
 *  1. Due cards sorted by ascending retrievability (most urgent first)
 *  2. Recent mistakes (`lastAgainAt` within the last 7 days)
 *  3. Remaining seen cards sorted by lowest stability
 */
export function selectReviewItemIds(
  cards: Readonly<Record<string, SrsCardRecord>>,
  validItemIds: ReadonlySet<string>,
  nowMs = Date.now(),
  limit = 15,
): string[] {
  const entries = Object.entries(cards).filter(([id, rec]) => validItemIds.has(id) && rec.reps > 0);
  const sevenDaysAgo = nowMs - 7 * 86_400_000;

  const due = entries
    .filter(([, rec]) => rec.dueAt <= nowMs)
    .sort(([idA, a], [idB, b]) => {
      const diff = cardRetrievability(a, nowMs) - cardRetrievability(b, nowMs);
      return diff !== 0 ? diff : idA.localeCompare(idB);
    });

  const picked = new Set<string>();
  const result: string[] = [];
  const push = (id: string) => {
    if (!picked.has(id) && result.length < limit) {
      picked.add(id);
      result.push(id);
    }
  };

  for (const [id] of due) push(id);

  if (result.length < limit) {
    const recentMistakes = entries
      .filter(([, rec]) => (rec.lastAgainAt ?? 0) >= sevenDaysAgo)
      .sort(([, a], [, b]) => (b.lastAgainAt ?? 0) - (a.lastAgainAt ?? 0));
    for (const [id] of recentMistakes) push(id);
  }

  if (result.length < limit) {
    const weakest = [...entries].sort(([idA, a], [idB, b]) => {
      const diff = a.stability - b.stability;
      return diff !== 0 ? diff : idA.localeCompare(idB);
    });
    for (const [id] of weakest) push(id);
  }

  return result;
}
