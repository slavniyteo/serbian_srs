import type { KV } from './types';

/** In-memory KV for tests. Can inject failures to exercise sync error paths. */
export class MemoryKV implements KV {
  readonly data = new Map<string, string>();
  /** If set, called before every operation; throw from it to simulate failure. */
  failHook: ((op: 'get' | 'set' | 'remove' | 'keys', key?: string) => void) | null = null;

  async get(keys: string[]): Promise<Record<string, string | undefined>> {
    this.failHook?.('get');
    const out: Record<string, string | undefined> = {};
    for (const k of keys) out[k] = this.data.get(k);
    return out;
  }

  async set(key: string, value: string): Promise<void> {
    this.failHook?.('set', key);
    this.data.set(key, value);
  }

  async remove(keys: string[]): Promise<void> {
    this.failHook?.('remove');
    for (const k of keys) this.data.delete(k);
  }

  async keys(): Promise<string[]> {
    this.failHook?.('keys');
    return [...this.data.keys()];
  }
}
