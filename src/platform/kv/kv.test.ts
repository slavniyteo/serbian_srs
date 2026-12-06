import { describe, expect, it } from 'vitest';
import { LocalKV } from './local';
import { MemoryKV } from './memory';
import { TelegramCloudKV } from './telegram-cloud';
import type { TgCloudStorage } from '../telegram-types';

class FakeStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function makeFakeCloudStorage(): TgCloudStorage {
  const store = new Map<string, string>();
  return {
    setItem(key, value, cb) {
      store.set(key, value);
      cb?.(null, true);
    },
    getItem(key, cb) {
      cb(null, store.get(key) ?? '');
    },
    getItems(keys, cb) {
      const out: Record<string, string> = {};
      for (const k of keys) out[k] = store.get(k) ?? '';
      cb(null, out);
    },
    removeItem(key, cb) {
      store.delete(key);
      cb?.(null, true);
    },
    removeItems(keys, cb) {
      for (const k of keys) store.delete(k);
      cb?.(null, true);
    },
    getKeys(cb) {
      cb(null, [...store.keys()]);
    },
  };
}

describe('KV adapters', () => {
  it('LocalKV namespaces keys and supports CRUD', async () => {
    const raw = new FakeStorage();
    raw.setItem('other.key', 'untouched');
    const kv = new LocalKV('srpski.', raw);

    await kv.set('a', '1');
    await kv.set('b', '2');
    expect(await kv.keys()).toEqual(['a', 'b']);
    expect(await kv.get(['a', 'missing'])).toEqual({ a: '1', missing: undefined });

    await kv.remove(['a']);
    expect(await kv.keys()).toEqual(['b']);
    expect(raw.getItem('other.key')).toBe('untouched');
  });

  it('TelegramCloudKV normalizes empty strings and enforces limits', async () => {
    const kv = new TelegramCloudKV(makeFakeCloudStorage());

    await kv.set('p_meta', '{"v":1}');
    expect(await kv.get(['p_meta', 'missing'])).toEqual({
      p_meta: '{"v":1}',
      missing: undefined,
    });
    expect(await kv.keys()).toEqual(['p_meta']);

    await expect(kv.set('bad.key', 'x')).rejects.toThrow(/Invalid CloudStorage key/);
    await expect(kv.set('ok_key', 'x'.repeat(4097))).rejects.toThrow(/value too long/);

    await kv.remove(['p_meta']);
    expect(await kv.keys()).toEqual([]);
  });

  it('MemoryKV supports failure injection', async () => {
    const kv = new MemoryKV();
    await kv.set('k', 'v');
    kv.failHook = (op) => {
      if (op === 'get') throw new Error('boom');
    };
    await expect(kv.get(['k'])).rejects.toThrow('boom');
  });
});
