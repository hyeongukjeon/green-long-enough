/** Everything lives in localStorage. Each call survives a browser that blocks it. */
import type { Draft } from './core/draft';

const PREFIX = 'green-long-enough.';

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Guards against old or damaged entries, so one bad record cannot blank the page. */
export function isDraft(value: unknown): value is Draft {
  const d = value as Draft | null;
  return (
    typeof d === 'object' &&
    d !== null &&
    typeof d.id === 'string' &&
    typeof d.place === 'string' &&
    typeof d.speed === 'number' &&
    d.speed > 0 &&
    typeof d.delayS === 'number' &&
    Array.isArray(d.runs) &&
    d.runs.every((r) => typeof r?.s === 'number') &&
    (d.lengthM === null || (typeof d.lengthM === 'number' && d.lengthM > 0)) &&
    (d.ends === null || (Array.isArray(d.ends) && d.ends.length === 2))
  );
}
