/** Minimal async key-value interface implemented by every storage backend. */
export interface KV {
  get(keys: string[]): Promise<Record<string, string | undefined>>;
  set(key: string, value: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  keys(): Promise<string[]>;
}
