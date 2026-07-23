/**
 * Deterministic PRNG (mulberry32).
 *
 * Every board is generated from a seed derived from the level id, so a level
 * always looks the same for every player on every device — which is what makes
 * the offline fairness verifier (`scripts/verify-levels.ts`) meaningful: the
 * board it proves clearable is the board the player actually gets.
 */
export interface Rng {
  /** float in [0, 1) */
  next(): number;
  /** integer in [0, max) */
  int(max: number): number;
  /** picks a random element; `items` must be non-empty */
  pick<T>(items: readonly T[]): T;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (max: number): number => Math.floor(next() * max);

  return {
    next,
    int,
    pick<T>(items: readonly T[]): T {
      return items[int(items.length)] as T;
    },
  };
}

/** Mixes two integers into a well-distributed seed (levelId + attempt/trial). */
export function mixSeed(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ b, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
