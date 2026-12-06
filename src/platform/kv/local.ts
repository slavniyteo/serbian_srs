import type { KV } from './types';

/** localStorage-backed KV. All keys are namespaced with a prefix. */
export class LocalKV implements KV {
  constructor(
    private readonly prefix = 'srpski.',
    private readonly storage: Storage = globalThis.localStorage,
  ) {}

  async get(keys: string[]): Promise<Record<string, string | undefined>> {
    const out: Record<string, string | undefined> = {};
    for (const k of keys) out[k] = this.storage.getItem(this.prefix + k) ?? undefined;
    return out;
  }

  async set(key: string, value: string): Promise<void> {
    this.storage.setItem(this.prefix + key, value);
  }

  async remove(keys: string[]): Promise<void> {
    for (const k of keys) this.storage.removeItem(this.prefix + k);
  }

  async keys(): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < this.storage.length; i++) {
      const k = this.storage.key(i);
      if (k?.startsWith(this.prefix)) out.push(k.slice(this.prefix.length));
    }
    return out;
  }
}
