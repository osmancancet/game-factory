/** Local-day helpers for the daily reward and daily missions. */

/** `YYYY-MM-DD` in the device's local timezone (not UTC — the player's midnight is the one that matters). */
export function dayKey(at: number = Date.now()): string {
  const d = new Date(at);
  const month = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

const MS_PER_DAY = 86_400_000;

/** Whole local days between two day keys. Negative if `b` precedes `a`. */
export function daysBetween(a: string, b: string): number {
  const parse = (key: string): number => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  return Math.round((parse(b) - parse(a)) / MS_PER_DAY);
}

export const isSameDay = (a: string, b: string): boolean => a === b;
