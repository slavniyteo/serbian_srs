import LZString from 'lz-string';
import type { KV } from '../platform/kv/types';
import { stableSerialize } from './merge';
import { CURRENT_SCHEMA, createEmptyProgress, type Progress } from './types';

export const META_KEY = 'p_meta';
export const CHUNK_SIZE = 4000; // Leaves comfortable headroom below CloudStorage's 4096-char limit.

export interface CloudMeta {
  v: 1;
  schema: number;
  gen: string;
  n: number;
  sum: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Hex(str: string): string {
  let crc = 0xffffffff;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    crc = CRC_TABLE[(crc ^ (code & 0xff)) & 0xff]! ^ (crc >>> 8);
    if (code > 0xff) {
      crc = CRC_TABLE[(crc ^ ((code >>> 8) & 0xff)) & 0xff]! ^ (crc >>> 8);
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

export function chunkKey(gen: string, index: number): string {
  return `p_${gen}_${index}`;
}

export function makeGenerationId(
  nowMs = Date.now(),
  nonce = Math.floor(Math.random() * 1296),
): string {
  return `${nowMs.toString(36)}_${nonce.toString(36)}`;
}

export function parseGenerationTimestampMs(gen: string): number | null {
  const [tsPart] = gen.split('_');
  if (!tsPart) return null;
  const parsed = Number.parseInt(tsPart, 36);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface EncodedPayload {
  meta: CloudMeta;
  metaJson: string;
  chunks: Array<{ key: string; value: string }>;
}

export function encodeProgress(progress: Progress, gen = makeGenerationId()): EncodedPayload {
  const json = stableSerialize(progress);
  const compressed = LZString.compressToBase64(json);
  const sum = crc32Hex(compressed);

  const chunks: Array<{ key: string; value: string }> = [];
  for (let i = 0; i < compressed.length; i += CHUNK_SIZE) {
    const idx = chunks.length;
    chunks.push({
      key: chunkKey(gen, idx),
      value: compressed.slice(i, i + CHUNK_SIZE),
    });
  }
  if (chunks.length === 0) {
    chunks.push({ key: chunkKey(gen, 0), value: '' });
  }

  const meta: CloudMeta = {
    v: 1,
    schema: progress.schema,
    gen,
    n: chunks.length,
    sum,
  };

  return {
    meta,
    metaJson: JSON.stringify(meta),
    chunks,
  };
}

export type DecodeCloudResult =
  | { status: 'empty' }
  | { status: 'newer_schema'; cloudSchema: number }
  | { status: 'missing_chunk'; gen: string }
  | { status: 'corrupt'; reason: string }
  | { status: 'ok'; gen: string; progress: Progress };

export function sanitizeImportedProgress(raw: unknown): Progress {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ожидался JSON-объект прогресса');
  }
  const obj = raw as Record<string, unknown>;
  const schema = typeof obj.schema === 'number' ? obj.schema : 1;
  if (schema > CURRENT_SCHEMA) {
    throw new Error(`Схема данных (${schema}) новее версии приложения (${CURRENT_SCHEMA})`);
  }
  const base = createEmptyProgress();
  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Partial<Progress['settings']>)
      : null;
  const mergedSettings = rawSettings ? { ...base.settings, ...rawSettings } : base.settings;
  if (!mergedSettings.updatedAt) {
    mergedSettings.script = base.settings.script;
  }
  return {
    schema: CURRENT_SCHEMA,
    lessons:
      obj.lessons && typeof obj.lessons === 'object'
        ? (obj.lessons as Progress['lessons'])
        : base.lessons,
    cards:
      obj.cards && typeof obj.cards === 'object' ? (obj.cards as Progress['cards']) : base.cards,
    xp: obj.xp && typeof obj.xp === 'object' ? (obj.xp as Progress['xp']) : base.xp,
    settings: mergedSettings,
    reports:
      obj.reports && typeof obj.reports === 'object'
        ? (obj.reports as Progress['reports'])
        : base.reports,
  };
}

export async function readProgressFromCloud(kv: KV): Promise<DecodeCloudResult> {
  const metaRes = await kv.get([META_KEY]);
  const metaRaw = metaRes[META_KEY];
  if (!metaRaw) return { status: 'empty' };

  let meta: CloudMeta;
  try {
    meta = JSON.parse(metaRaw) as CloudMeta;
  } catch {
    return { status: 'corrupt', reason: 'Повреждён манифест p_meta' };
  }

  if (
    typeof meta.schema !== 'number' ||
    typeof meta.gen !== 'string' ||
    typeof meta.n !== 'number'
  ) {
    return { status: 'corrupt', reason: 'Некорректные поля манифеста p_meta' };
  }

  if (meta.schema > CURRENT_SCHEMA) {
    return { status: 'newer_schema', cloudSchema: meta.schema };
  }

  const keys = Array.from({ length: meta.n }, (_, i) => chunkKey(meta.gen, i));
  const chunkValues = await kv.get(keys);
  let joined = '';
  for (const k of keys) {
    const val = chunkValues[k];
    if (val === undefined) {
      return { status: 'missing_chunk', gen: meta.gen };
    }
    joined += val;
  }

  if (crc32Hex(joined) !== meta.sum) {
    return { status: 'corrupt', reason: 'Не совпала контрольная сумма чанков' };
  }

  const decompressed = LZString.decompressFromBase64(joined);
  if (!decompressed) {
    return { status: 'corrupt', reason: 'Не удалось распаковать данные' };
  }

  try {
    const parsed: unknown = JSON.parse(decompressed);
    return { status: 'ok', gen: meta.gen, progress: sanitizeImportedProgress(parsed) };
  } catch (err) {
    return {
      status: 'corrupt',
      reason: err instanceof Error ? err.message : 'Ошибка разбора JSON',
    };
  }
}
