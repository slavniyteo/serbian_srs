import { computed, signal } from '@preact/signals-core';
import { course, courseIndex } from '../content';
import type { ScriptMode } from '../content/types';
import type { ItemSessionSummary } from '../engine/session';
import { applySessionToCards, countDueCards, countLearnedCards } from '../engine/srs';
import { computeStreak } from '../engine/streak';
import { computeUnlockedLessons, pickContinueTarget } from '../engine/unlock';
import { REVIEW_SESSION_XP, calculateLessonXp, totalXp, xpForDate } from '../engine/xp';
import { toLocalISODate } from '../lib/dates';
import { LocalKV } from '../platform/kv/local';
import { TelegramCloudKV } from '../platform/kv/telegram-cloud';
import { getTelegram, hasCloudStorage } from '../platform/telegram';
import { sanitizeImportedProgress } from './codec';
import { applyContentRenames, mergeProgress, stableSerialize } from './merge';
import { SyncManager } from './sync';
import {
  createEmptyProgress,
  type AnswerReport,
  type DailyGoalXp,
  type Progress,
  type SyncInfo,
} from './types';

export const progressSignal = signal<Progress>(createEmptyProgress());
export const syncInfoSignal = signal<SyncInfo>({ status: 'local_only', lastSyncedAt: null });
export const storeReadySignal = signal<boolean>(false);

const allValidItemIds = new Set<string>([
  ...courseIndex.wordsById.keys(),
  ...courseIndex.sentencesById.keys(),
]);

export const settingsSignal = computed(() => progressSignal.value.settings);
export const scriptSignal = computed<ScriptMode>(() => progressSignal.value.settings.script);

export const todayXpSignal = computed(() => xpForDate(progressSignal.value.xp, toLocalISODate()));
export const totalXpSignal = computed(() => totalXp(progressSignal.value.xp));
export const streakSignal = computed(() => computeStreak(progressSignal.value.xp));

export const unlockedLessonsSignal = computed(() =>
  computeUnlockedLessons(
    course,
    progressSignal.value.lessons,
    progressSignal.value.settings.unlockAll,
  ),
);

export const continueTargetSignal = computed(() =>
  pickContinueTarget(course, progressSignal.value.lessons, progressSignal.value.settings.unlockAll),
);

export const dueCountSignal = computed(() =>
  countDueCards(progressSignal.value.cards, allValidItemIds),
);

export const learnedCountSignal = computed(() =>
  countLearnedCards(progressSignal.value.cards, allValidItemIds),
);

export const pendingReportsSignal = computed(() =>
  Object.values(progressSignal.value.reports)
    .filter((r) => !r.sent)
    .sort((a, b) => b.createdAt - a.createdAt),
);

let syncManager: SyncManager | null = null;
let deviceId = 'd_local';

export async function initAppStore(): Promise<void> {
  if (syncManager) return;

  const localKv = new LocalKV();
  const tg = getTelegram();
  const cloudKv = tg && hasCloudStorage() ? new TelegramCloudKV(tg.CloudStorage) : null;

  syncManager = new SyncManager({
    localKv,
    cloudKv,
    onProgressUpdated: (p) => {
      progressSignal.value = applyContentRenames(p, course.renames);
    },
    onStatusChanged: (info) => {
      syncInfoSignal.value = info;
    },
  });

  deviceId = await syncManager.getOrCreateDeviceId();
  const loaded = await syncManager.init();
  progressSignal.value = applyContentRenames(loaded, course.renames);
  storeReadySignal.value = true;

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        void syncManager?.syncNow();
      }
    });
  }
}

async function commitProgress(next: Progress, immediateCloud = false): Promise<void> {
  progressSignal.value = next;
  await syncManager?.saveLocal(next, immediateCloud);
}

/** Records a completed lesson: completions, bestAccuracy, XP, SRS cards, and immediate cloud sync. */
export async function recordLessonCompletion(params: {
  lessonId: string;
  accuracy: number;
  itemOutcomes: readonly ItemSessionSummary[];
  nowMs?: number;
}): Promise<{ earnedXp: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const today = toLocalISODate(nowMs);
  const prev = progressSignal.value;

  const prevLesson = prev.lessons[params.lessonId];
  const nextLesson = {
    completions: (prevLesson?.completions ?? 0) + 1,
    bestAccuracy: Math.max(prevLesson?.bestAccuracy ?? 0, params.accuracy),
    lastAt: nowMs,
  };

  const earnedXp = calculateLessonXp(params.accuracy);
  const prevDayDevices = prev.xp[today] ?? {};
  const nextDayXp = {
    ...prevDayDevices,
    [deviceId]: (prevDayDevices[deviceId] ?? 0) + earnedXp,
  };

  const nextCards = applySessionToCards(prev.cards, params.itemOutcomes, nowMs);

  await commitProgress(
    {
      ...prev,
      lessons: { ...prev.lessons, [params.lessonId]: nextLesson },
      xp: { ...prev.xp, [today]: nextDayXp },
      cards: nextCards,
    },
    true,
  );

  return { earnedXp };
}

/** Records a completed SRS review session (+10 XP + updated FSRS cards). */
export async function recordReviewCompletion(params: {
  itemOutcomes: readonly ItemSessionSummary[];
  nowMs?: number;
}): Promise<{ earnedXp: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const today = toLocalISODate(nowMs);
  const prev = progressSignal.value;

  const earnedXp = REVIEW_SESSION_XP;
  const prevDayDevices = prev.xp[today] ?? {};
  const nextDayXp = {
    ...prevDayDevices,
    [deviceId]: (prevDayDevices[deviceId] ?? 0) + earnedXp,
  };

  const nextCards = applySessionToCards(prev.cards, params.itemOutcomes, nowMs);

  await commitProgress(
    {
      ...prev,
      xp: { ...prev.xp, [today]: nextDayXp },
      cards: nextCards,
    },
    true,
  );

  return { earnedXp };
}

/** Updates SRS cards even if the learner exits mid-lesson (`04-learning-engine.md`). */
export async function recordPartialSessionSrs(
  itemOutcomes: readonly ItemSessionSummary[],
  nowMs = Date.now(),
): Promise<void> {
  if (itemOutcomes.length === 0) return;
  const prev = progressSignal.value;
  const nextCards = applySessionToCards(prev.cards, itemOutcomes, nowMs);
  await commitProgress({ ...prev, cards: nextCards }, false);
}

export async function updateSettings(
  patch: Partial<{
    dailyGoal: DailyGoalXp;
    script: ScriptMode;
    soundEnabled: boolean;
    unlockAll: boolean;
  }>,
): Promise<void> {
  const prev = progressSignal.value;
  await commitProgress({
    ...prev,
    settings: {
      ...prev.settings,
      ...patch,
      updatedAt: Date.now(),
    },
  });
}

export async function addAnswerReport(input: {
  lessonId: string;
  exerciseKind: string;
  prompt: string;
  userAnswer: string;
  expectedAnswer: string;
}): Promise<AnswerReport> {
  const nowMs = Date.now();
  const id = `r_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const report: AnswerReport = {
    id,
    ...input,
    createdAt: nowMs,
    updatedAt: nowMs,
    sent: false,
  };
  const prev = progressSignal.value;
  await commitProgress({
    ...prev,
    reports: { ...prev.reports, [id]: report },
  });
  return report;
}

export async function markReportsSent(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const nowMs = Date.now();
  const prev = progressSignal.value;
  const nextReports = { ...prev.reports };
  for (const id of ids) {
    const existing = nextReports[id];
    if (existing) {
      nextReports[id] = { ...existing, sent: true, updatedAt: nowMs };
    }
  }
  await commitProgress({ ...prev, reports: nextReports }, true);
}

export function exportProgressJson(): string {
  return JSON.stringify(progressSignal.value, null, 2);
}

export async function importProgressJson(rawJson: string): Promise<void> {
  const parsed: unknown = JSON.parse(rawJson);
  const imported = applyContentRenames(sanitizeImportedProgress(parsed), course.renames);
  const merged = mergeProgress(progressSignal.value, imported);
  await commitProgress(merged, true);
}

export async function triggerManualSync(): Promise<void> {
  await syncManager?.syncNow();
}

export async function resetAllProgress(): Promise<void> {
  await syncManager?.resetAll();
}

export { allValidItemIds, stableSerialize };
