import type { KV } from '../platform/kv/types';
import {
  META_KEY,
  encodeProgress,
  makeGenerationId,
  parseGenerationTimestampMs,
  readProgressFromCloud,
  sanitizeImportedProgress,
} from './codec';
import { mergeProgress, progressEquals, stableSerialize } from './merge';
import { createEmptyProgress, type Progress, type SyncInfo } from './types';

const LOCAL_PROGRESS_KEY = 'progress.v1';
const LOCAL_DEVICE_ID_KEY = 'device_id';
const ORPHAN_GC_AGE_MS = 60 * 60 * 1000; // 1 hour

export interface SyncManagerOptions {
  localKv: KV;
  cloudKv: KV | null;
  debounceMs?: number;
  now?: () => number;
  onProgressUpdated?: (progress: Progress) => void;
  onStatusChanged?: (info: SyncInfo) => void;
}

/**
 * Coordinates local-first persistence in `localStorage` and background generation-safe
 * synchronization with Telegram CloudStorage (`02-architecture.md`).
 */
export class SyncManager {
  private readonly localKv: KV;
  private readonly cloudKv: KV | null;
  private readonly debounceMs: number;
  private readonly now: () => number;
  private readonly onProgressUpdated?: (progress: Progress) => void;
  private readonly onStatusChanged?: (info: SyncInfo) => void;

  private current: Progress = createEmptyProgress();
  private info: SyncInfo;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private dirtyForCloud = false;

  constructor(opts: SyncManagerOptions) {
    this.localKv = opts.localKv;
    this.cloudKv = opts.cloudKv;
    this.debounceMs = opts.debounceMs ?? 3000;
    this.now = opts.now ?? (() => Date.now());
    this.onProgressUpdated = opts.onProgressUpdated;
    this.onStatusChanged = opts.onStatusChanged;
    this.info = {
      status: this.cloudKv ? 'syncing' : 'local_only',
      lastSyncedAt: null,
    };
  }

  getProgress(): Progress {
    return this.current;
  }

  getSyncInfo(): SyncInfo {
    return this.info;
  }

  async getOrCreateDeviceId(): Promise<string> {
    const res = await this.localKv.get([LOCAL_DEVICE_ID_KEY]);
    const existing = res[LOCAL_DEVICE_ID_KEY];
    if (existing) return existing;
    const generated = `d_${this.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    await this.localKv.set(LOCAL_DEVICE_ID_KEY, generated);
    return generated;
  }

  /** Step 1: Load local snapshot immediately, then trigger background cloud sync if available. */
  async init(): Promise<Progress> {
    const res = await this.localKv.get([LOCAL_PROGRESS_KEY]);
    const raw = res[LOCAL_PROGRESS_KEY];
    if (raw) {
      try {
        this.current = sanitizeImportedProgress(JSON.parse(raw));
      } catch {
        this.current = createEmptyProgress();
      }
    }
    this.onProgressUpdated?.(this.current);

    if (this.cloudKv) {
      void this.syncNow();
    } else {
      this.setStatus({ status: 'local_only', lastSyncedAt: null });
    }
    return this.current;
  }

  /** Writes immediately to `localStorage` and schedules a debounced cloud push. */
  async saveLocal(next: Progress, immediateCloud = false): Promise<void> {
    this.current = next;
    await this.localKv.set(LOCAL_PROGRESS_KEY, stableSerialize(next));
    this.onProgressUpdated?.(this.current);

    if (!this.cloudKv || this.info.status === 'update_required') return;

    this.dirtyForCloud = true;
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (immediateCloud) {
      await this.syncNow();
    } else {
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        void this.syncNow();
      }, this.debounceMs);
    }
  }

  /** Hard reset (used only after double confirmation in Settings). Overwrites both local and cloud. */
  async resetAll(): Promise<void> {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const fresh = createEmptyProgress();
    this.current = fresh;
    await this.localKv.set(LOCAL_PROGRESS_KEY, stableSerialize(fresh));
    this.onProgressUpdated?.(fresh);

    if (this.cloudKv) {
      this.setStatus({ status: 'syncing', lastSyncedAt: this.info.lastSyncedAt });
      try {
        const allKeys = await this.cloudKv.keys();
        const ourKeys = allKeys.filter((k) => k === META_KEY || k.startsWith('p_'));
        if (ourKeys.length > 0) await this.cloudKv.remove(ourKeys);
        this.dirtyForCloud = false;
        this.setStatus({ status: 'synced', lastSyncedAt: this.now() });
      } catch (err) {
        this.setStatus({
          status: 'error',
          lastSyncedAt: this.info.lastSyncedAt,
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  /** Executes a single serialized pull → merge → push cycle against CloudStorage. */
  async syncNow(): Promise<void> {
    if (!this.cloudKv) return;
    if (this.inFlight) return this.inFlight;

    this.inFlight = this.performSync().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async performSync(): Promise<void> {
    const cloud = this.cloudKv;
    if (!cloud) return;

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    this.setStatus({ status: 'syncing', lastSyncedAt: this.info.lastSyncedAt });

    try {
      // Pull with 1 retry if a concurrent writer was mid-generation.
      let pulled = await readProgressFromCloud(cloud);
      if (pulled.status === 'missing_chunk') {
        pulled = await readProgressFromCloud(cloud);
      }

      if (pulled.status === 'newer_schema') {
        this.setStatus({
          status: 'update_required',
          lastSyncedAt: this.info.lastSyncedAt,
          errorMessage: 'Доступно обновление приложения. Перезапустите Mini App.',
        });
        return;
      }

      if (pulled.status === 'missing_chunk' || pulled.status === 'corrupt') {
        // Do not overwrite potentially concurrent/unreadable cloud state blindly unless cloud is empty.
        this.setStatus({
          status: 'error',
          lastSyncedAt: this.info.lastSyncedAt,
          errorMessage:
            pulled.status === 'corrupt'
              ? pulled.reason
              : 'Параллельная запись в облако, повторим позже',
        });
        return;
      }

      const prevGen = pulled.status === 'ok' ? pulled.gen : null;
      const cloudProgress = pulled.status === 'ok' ? pulled.progress : null;

      const merged = cloudProgress ? mergeProgress(this.current, cloudProgress) : this.current;

      if (!progressEquals(merged, this.current)) {
        this.current = merged;
        await this.localKv.set(LOCAL_PROGRESS_KEY, stableSerialize(merged));
        this.onProgressUpdated?.(this.current);
      }

      const cloudNeedsUpdate =
        !cloudProgress || !progressEquals(merged, cloudProgress) || this.dirtyForCloud;

      if (cloudNeedsUpdate) {
        const newGen = makeGenerationId(this.now());
        const encoded = encodeProgress(merged, newGen);

        // 1. Write all chunks of the new generation first.
        for (const chunk of encoded.chunks) {
          await cloud.set(chunk.key, chunk.value);
        }
        // 2. Flip p_meta pointer only after every chunk is safely stored.
        await cloud.set(META_KEY, encoded.metaJson);

        // 3. Clean up previous generation and stale orphan chunks (> 1 hour old).
        await this.cleanupOldGenerations(cloud, newGen, prevGen);
      }

      this.dirtyForCloud = false;
      this.setStatus({ status: 'synced', lastSyncedAt: this.now() });
    } catch (err) {
      this.setStatus({
        status: 'error',
        lastSyncedAt: this.info.lastSyncedAt,
        errorMessage: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async cleanupOldGenerations(
    cloud: KV,
    activeGen: string,
    prevGen: string | null,
  ): Promise<void> {
    const allKeys = await cloud.keys();
    const nowMs = this.now();
    const toRemove: string[] = [];

    for (const key of allKeys) {
      if (!key.startsWith('p_') || key === META_KEY) continue;
      if (key.startsWith(`p_${activeGen}_`)) continue;

      if (prevGen && key.startsWith(`p_${prevGen}_`)) {
        toRemove.push(key);
        continue;
      }

      // Parse `p_<ts36>_<nonce36>_<idx>`
      const parts = key.slice(2).split('_');
      if (parts.length >= 2) {
        const genCandidate = `${parts[0]}_${parts[1]}`;
        const ts = parseGenerationTimestampMs(genCandidate);
        if (ts !== null && nowMs - ts > ORPHAN_GC_AGE_MS) {
          toRemove.push(key);
        }
      }
    }

    if (toRemove.length > 0) {
      await cloud.remove(toRemove);
    }
  }

  private setStatus(next: SyncInfo): void {
    this.info = next;
    this.onStatusChanged?.(next);
  }
}
