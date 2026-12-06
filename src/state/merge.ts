import type { XpLedger } from '../engine/xp';
import { CURRENT_SCHEMA, type AnswerReport, type LessonProgress, type Progress } from './types';

/** Canonical JSON string with sorted object keys for deterministic tie-breaking. */
export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(rec[k])}`).join(',')}}`;
}

function pickNewer<T extends { updatedAt: number }>(a: T, b: T): T {
  if (a.updatedAt > b.updatedAt) return a;
  if (b.updatedAt > a.updatedAt) return b;
  return stableSerialize(a) >= stableSerialize(b) ? a : b;
}

function mergeLessons(
  a: Readonly<Record<string, LessonProgress>>,
  b: Readonly<Record<string, LessonProgress>>,
): Record<string, LessonProgress> {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const out: Record<string, LessonProgress> = {};
  for (const k of keys) {
    const la = a[k];
    const lb = b[k];
    if (la && lb) {
      out[k] = {
        completions: Math.max(la.completions, lb.completions),
        bestAccuracy: Math.max(la.bestAccuracy, lb.bestAccuracy),
        lastAt: Math.max(la.lastAt, lb.lastAt),
      };
    } else {
      out[k] = { ...(la ?? lb)! };
    }
  }
  return out;
}

function mergeXp(a: XpLedger, b: XpLedger): XpLedger {
  const dates = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const out: XpLedger = {};
  for (const d of dates) {
    const da = a[d] ?? {};
    const db = b[d] ?? {};
    const devices = [...new Set([...Object.keys(da), ...Object.keys(db)])].sort();
    const mergedDevices: Record<string, number> = {};
    for (const dev of devices) {
      mergedDevices[dev] = Math.max(da[dev] ?? 0, db[dev] ?? 0);
    }
    out[d] = mergedDevices;
  }
  return out;
}

function mergeReports(
  a: Readonly<Record<string, AnswerReport>>,
  b: Readonly<Record<string, AnswerReport>>,
): Record<string, AnswerReport> {
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const out: Record<string, AnswerReport> = {};
  for (const id of ids) {
    const ra = a[id];
    const rb = b[id];
    if (ra && rb) {
      const winner = pickNewer(ra, rb);
      out[id] = {
        ...winner,
        sent: ra.sent || rb.sent,
        updatedAt: Math.max(ra.updatedAt, rb.updatedAt),
      };
    } else {
      out[id] = { ...(ra ?? rb)! };
    }
  }
  return out;
}

/**
 * Commutative, associative, and idempotent merge of two `Progress` snapshots.
 * Safe under concurrent multi-device edits without coordination.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const cardIds = [...new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])].sort();
  const cards: Progress['cards'] = {};
  for (const id of cardIds) {
    const ca = a.cards[id];
    const cb = b.cards[id];
    cards[id] = ca && cb ? { ...pickNewer(ca, cb) } : { ...(ca ?? cb)! };
  }

  return {
    schema: CURRENT_SCHEMA,
    lessons: mergeLessons(a.lessons, b.lessons),
    cards,
    xp: mergeXp(a.xp, b.xp),
    settings: { ...pickNewer(a.settings, b.settings) },
    reports: mergeReports(a.reports, b.reports),
  };
}

export function progressEquals(a: Progress, b: Progress): boolean {
  return stableSerialize(a) === stableSerialize(b);
}

/** Migrates SRS card keys when content IDs are renamed via `content/renames.yaml`. */
export function applyContentRenames(
  progress: Progress,
  renames: Readonly<Record<string, string>>,
): Progress {
  const entries = Object.entries(renames);
  if (entries.length === 0) return progress;

  let changed = false;
  const nextCards = { ...progress.cards };
  for (const [oldId, newId] of entries) {
    const oldCard = nextCards[oldId];
    if (!oldCard) continue;
    changed = true;
    const existingNew = nextCards[newId];
    nextCards[newId] = existingNew ? pickNewer(oldCard, existingNew) : oldCard;
    delete nextCards[oldId];
  }

  return changed ? { ...progress, cards: nextCards } : progress;
}
