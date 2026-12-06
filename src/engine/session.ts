import type { Rng } from '../lib/rng';
import type { AnswerVerdict, CheckResult, Exercise } from './types';

export type ItemOutcomeKind = 'again' | 'hard' | 'good' | 'easy';

export interface ItemSessionSummary {
  itemId: string;
  outcome: ItemOutcomeKind;
  onlyRecognition: boolean;
}

export interface MistakeRecord {
  exerciseId: string;
  prompt: string;
  userAnswer: string;
  canonicalAnswer: string;
}

export interface LessonSummary {
  totalUnique: number;
  correctFirstTry: number;
  accuracy: number;
  elapsedMs: number;
  mistakes: MistakeRecord[];
  itemOutcomes: ItemSessionSummary[];
}

export interface SessionState {
  status: 'answering' | 'checked' | 'finished';
  queue: Exercise[];
  totalUnique: number;
  solvedUniqueIds: ReadonlySet<string>;
  attemptedIds: ReadonlySet<string>;
  correctFirstTryIds: ReadonlySet<string>;
  lastResult: CheckResult | null;
  lastUserAnswer: string;
  startedAtMs: number;
  finishedAtMs: number | null;
  mistakes: MistakeRecord[];
  /** Per-item worst rank (`0=again, 1=hard, 2=good, 3=easy`) and whether active recall was tested. */
  itemStats: ReadonlyMap<
    string,
    { worstRank: number; hasRecall: boolean; hasPerfectTypeIn: boolean }
  >;
}

const RANK_TO_OUTCOME: readonly ItemOutcomeKind[] = ['again', 'hard', 'good', 'easy'];

function isRecognitionOnly(ex: Exercise): boolean {
  if (ex.kind === 'intro') return true;
  if (ex.kind === 'choose' && ex.direction === 'sr2ru') return true;
  return false;
}

function promptLabel(ex: Exercise): string {
  switch (ex.kind) {
    case 'intro':
      return ex.word.sr;
    case 'choose':
    case 'word_bank':
    case 'type_in':
      return ex.prompt;
    case 'fill_blank':
      return `${ex.srBefore}___${ex.srAfter}`;
    case 'match_pairs':
      return ex.pairs.map((p) => p.sr).join(', ');
  }
}

function reshuffleForRetry(ex: Exercise, rng: Rng): Exercise {
  switch (ex.kind) {
    case 'intro':
    case 'choose':
    case 'fill_blank':
      return { ...ex, options: rng.shuffle(ex.options) };
    case 'word_bank':
      return { ...ex, tiles: rng.shuffle(ex.tiles) };
    case 'match_pairs':
      return {
        ...ex,
        leftOrder: rng.shuffle(ex.leftOrder),
        rightOrder: rng.shuffle(ex.rightOrder),
      };
    case 'type_in':
      return ex;
  }
}

export function createSession(
  exercises: readonly Exercise[],
  startedAtMs = Date.now(),
): SessionState {
  if (exercises.length === 0) {
    throw new Error('Cannot start a session with zero exercises');
  }
  return {
    status: 'answering',
    queue: [...exercises],
    totalUnique: exercises.length,
    solvedUniqueIds: new Set(),
    attemptedIds: new Set(),
    correctFirstTryIds: new Set(),
    lastResult: null,
    lastUserAnswer: '',
    startedAtMs,
    finishedAtMs: null,
    mistakes: [],
    itemStats: new Map(),
  };
}

export function currentExercise(state: SessionState): Exercise | null {
  return state.queue[0] ?? null;
}

export function sessionProgress(state: SessionState): number {
  return state.totalUnique === 0 ? 1 : state.solvedUniqueIds.size / state.totalUnique;
}

function verdictToRank(verdict: AnswerVerdict, isFirstAttempt: boolean, ex: Exercise): number {
  if (verdict === 'wrong') return 0; // again
  if (!isFirstAttempt || verdict === 'diacritic' || verdict === 'typo') return 1; // hard
  if (ex.kind === 'type_in' && verdict === 'exact') return 3; // candidate for easy (if card already in review)
  return 2; // good
}

/** Records the user's answer for the head exercise and transitions `answering -> checked`. */
export function submitSessionAnswer(
  state: SessionState,
  result: CheckResult,
  userAnswerDisplay: string,
): SessionState {
  if (state.status !== 'answering') return state;
  const ex = state.queue[0];
  if (!ex) return state;

  const isFirstAttempt = !state.attemptedIds.has(ex.id);
  const attemptedIds = new Set(state.attemptedIds);
  attemptedIds.add(ex.id);

  const solvedUniqueIds = new Set(state.solvedUniqueIds);
  const correctFirstTryIds = new Set(state.correctFirstTryIds);
  const mistakes = [...state.mistakes];

  if (result.correct) {
    solvedUniqueIds.add(ex.id);
    if (isFirstAttempt) correctFirstTryIds.add(ex.id);
  } else if (isFirstAttempt) {
    mistakes.push({
      exerciseId: ex.id,
      prompt: promptLabel(ex),
      userAnswer: userAnswerDisplay || '—',
      canonicalAnswer: result.canonicalAnswer,
    });
  }

  const itemStats = new Map(state.itemStats);
  const rank = verdictToRank(result.verdict, isFirstAttempt, ex);
  const recall = !isRecognitionOnly(ex);
  for (const itemId of ex.itemIds) {
    const prev = itemStats.get(itemId);
    const worstRank = prev ? Math.min(prev.worstRank, rank) : rank;
    const hasRecall = (prev?.hasRecall ?? false) || recall;
    const hasPerfectTypeIn =
      (prev?.hasPerfectTypeIn ?? false) ||
      (ex.kind === 'type_in' && result.verdict === 'exact' && isFirstAttempt);
    itemStats.set(itemId, { worstRank, hasRecall, hasPerfectTypeIn });
  }

  return {
    ...state,
    status: 'checked',
    attemptedIds,
    solvedUniqueIds,
    correctFirstTryIds,
    lastResult: result,
    lastUserAnswer: userAnswerDisplay,
    mistakes,
    itemStats,
  };
}

/** Skips the current exercise (counts as a wrong attempt and shows the answer immediately). */
export function skipCurrentExercise(state: SessionState, canonicalAnswer: string): SessionState {
  return submitSessionAnswer(
    state,
    { correct: false, verdict: 'wrong', canonicalAnswer },
    'пропущено',
  );
}

/** Advances from `checked` to the next exercise (re-appending wrong exercises to the tail) or `finished`. */
export function advanceSession(state: SessionState, rng: Rng, nowMs = Date.now()): SessionState {
  if (state.status !== 'checked') return state;
  const [head, ...rest] = state.queue;
  if (!head) return state;

  const nextQueue = state.lastResult?.correct ? rest : [...rest, reshuffleForRetry(head, rng)];

  if (nextQueue.length === 0) {
    return {
      ...state,
      status: 'finished',
      queue: [],
      lastResult: null,
      finishedAtMs: nowMs,
    };
  }

  return {
    ...state,
    status: 'answering',
    queue: nextQueue,
    lastResult: null,
    lastUserAnswer: '',
  };
}

/** Summarizes outcomes at session end (or partial outcomes on early exit for SRS). */
export function summarizeSession(state: SessionState, nowMs = Date.now()): LessonSummary {
  const endMs = state.finishedAtMs ?? nowMs;
  const elapsedMs = Math.max(0, endMs - state.startedAtMs);
  const accuracy = state.totalUnique === 0 ? 1 : state.correctFirstTryIds.size / state.totalUnique;

  const itemOutcomes: ItemSessionSummary[] = [];
  for (const [itemId, st] of state.itemStats.entries()) {
    let rank = st.worstRank;
    // Recognition-only exposure cannot promote higher than Hard on first encounter (`04-learning-engine.md`).
    if (!st.hasRecall && rank > 1) rank = 1;
    if (rank === 3 && !st.hasPerfectTypeIn) rank = 2;
    itemOutcomes.push({
      itemId,
      outcome: RANK_TO_OUTCOME[rank] ?? 'good',
      onlyRecognition: !st.hasRecall,
    });
  }

  return {
    totalUnique: state.totalUnique,
    correctFirstTry: state.correctFirstTryIds.size,
    accuracy,
    elapsedMs,
    mistakes: state.mistakes,
    itemOutcomes,
  };
}
