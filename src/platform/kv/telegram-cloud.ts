import type { TgCloudStorage } from '../telegram-types';
import type { KV } from './types';

/** Limits documented by Telegram for CloudStorage. */
export const CLOUD_LIMITS = {
  maxKeys: 1024,
  maxKeyLength: 128,
  maxValueLength: 4096,
  keyPattern: /^[A-Za-z0-9_-]{1,128}$/,
} as const;

function promisify<T>(fn: (cb: (err: string | null, res?: T) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    fn((err, res) => {
      if (err) reject(new Error(`CloudStorage: ${err}`));
      else resolve(res as T);
    });
  });
}

/** Telegram CloudStorage wrapped into the KV interface. */
export class TelegramCloudKV implements KV {
  constructor(private readonly cs: TgCloudStorage) {}

  async get(keys: string[]): Promise<Record<string, string | undefined>> {
    if (keys.length === 0) return {};
    const res = await promisify<Record<string, string>>((cb) => this.cs.getItems(keys, cb));
    const out: Record<string, string | undefined> = {};
    // Telegram returns '' for missing keys.
    for (const k of keys) out[k] = res[k] ? res[k] : undefined;
    return out;
  }

  async set(key: string, value: string): Promise<void> {
    if (!CLOUD_LIMITS.keyPattern.test(key)) throw new Error(`Invalid CloudStorage key: ${key}`);
    if (value.length > CLOUD_LIMITS.maxValueLength) {
      throw new Error(`CloudStorage value too long for ${key}: ${value.length}`);
    }
    await promisify<boolean>((cb) => this.cs.setItem(key, value, cb));
  }

  async remove(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await promisify<boolean>((cb) => this.cs.removeItems(keys, cb));
  }

  async keys(): Promise<string[]> {
    return promisify<string[]>((cb) => this.cs.getKeys(cb));
  }
}
