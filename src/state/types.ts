import type { ScriptMode } from '../content/types';
import type { SrsCardRecord } from '../engine/srs';
import type { XpLedger } from '../engine/xp';

export const CURRENT_SCHEMA = 1 as const;

export type DailyGoalXp = 10 | 20 | 30 | 50;

export interface Settings {
  dailyGoal: DailyGoalXp;
  script: ScriptMode;
  soundEnabled: boolean;
  unlockAll: boolean;
  updatedAt: number;
}

export interface LessonProgress {
  completions: number;
  bestAccuracy: number;
  lastAt: number;
}

export interface AnswerReport {
  id: string;
  lessonId: string;
  exerciseKind: string;
  prompt: string;
  userAnswer: string;
  expectedAnswer: string;
  createdAt: number;
  updatedAt: number;
  /** Tombstone flag so sent reports stay deleted across device merges. */
  sent: boolean;
}

export interface Progress {
  schema: typeof CURRENT_SCHEMA;
  lessons: Record<string, LessonProgress>;
  cards: Record<string, SrsCardRecord>;
  xp: XpLedger;
  settings: Settings;
  reports: Record<string, AnswerReport>;
}

export type SyncStatus = 'local_only' | 'synced' | 'syncing' | 'error' | 'update_required';

export interface SyncInfo {
  status: SyncStatus;
  lastSyncedAt: number | null;
  errorMessage?: string;
}

export function createEmptyProgress(): Progress {
  return {
    schema: CURRENT_SCHEMA,
    lessons: {},
    cards: {},
    xp: {},
    settings: {
      dailyGoal: 20,
      script: 'lat',
      soundEnabled: true,
      unlockAll: false,
      updatedAt: 0,
    },
    reports: {},
  };
}
