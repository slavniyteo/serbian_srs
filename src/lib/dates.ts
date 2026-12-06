export type ISODate = string; // 'YYYY-MM-DD' in local timezone

/** Formats a timestamp (ms) into `'YYYY-MM-DD'` in the user's local timezone. */
export function toLocalISODate(ms = Date.now()): ISODate {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Adds `deltaDays` calendar days to `'YYYY-MM-DD'` using UTC noon to avoid DST edge cases. */
export function shiftISODate(iso: ISODate, deltaDays: number): ISODate {
  const [y = 2026, m = 1, d = 1] = iso.split('-').map(Number);
  const utcNoon = Date.UTC(y, m - 1, d, 12, 0, 0);
  const shifted = new Date(utcNoon + deltaDays * 86_400_000);
  const sy = shifted.getUTCFullYear();
  const sm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const sd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${sy}-${sm}-${sd}`;
}
