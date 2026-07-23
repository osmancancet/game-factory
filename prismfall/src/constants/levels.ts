/**
 * The 120 levels (8 worlds x 15).
 *
 * A level is built in two halves:
 *
 *   1. a *skeleton* — board size, palette, move budget, obstacle counts, and
 *      which goal shape the slot uses. These come from the capped curves in
 *      `config.ts` and describe the level's pacing and texture.
 *
 *   2. a *tuning* — the actual goal size and star gates. These are NOT guessed.
 *      `npm run calibrate:levels` measures each skeleton's real throughput
 *      (tiles of each colour cleared, jelly reached, crates cracked, boss damage
 *      dealt) over a few hundred random-play trials and picks the goal size whose
 *      win rate lands on `targetWinRate()`. The result is `levelTable.ts`.
 *
 * `npm run verify:levels` then independently replays the finished levels and
 * asserts every one is within tolerance. That is GAME-FACTORY §5 for a match-3:
 * the move budget is provably enough, not hopefully enough.
 */
import type { LevelGoal, LevelSpec } from '../game/types';
import { BOARD, DIFFICULTY, LEVELS_PER_WORLD, TOTAL_LEVELS, WORLD_COUNT } from './config';
import { LEVEL_TABLE, type LevelTuning } from './levelTable';

/** Goal shape for each slot in a world, so a world has rhythm rather than 15 clones. */
export type Recipe =
  | 'collect1'
  | 'collect2'
  | 'jelly'
  | 'crates'
  | 'drop'
  | 'jellyCrates'
  | 'boss';

/**
 * Fifteen slots. The shape repeats every world, but never twice in a row, so the
 * player meets each idea, loses it, and meets it again with more on the board.
 */
const WORLD_RHYTHM: readonly Recipe[] = [
  'collect1',
  'jelly',
  'crates',
  'drop',
  'collect2',
  'jelly',
  'crates',
  'collect1',
  'drop',
  'jellyCrates',
  'jelly',
  'collect1',
  'drop',
  'jellyCrates',
  'boss',
];

const recipeBaseMoves: Record<Recipe, number> = {
  collect1: DIFFICULTY.baseMoves.collect,
  collect2: DIFFICULTY.baseMoves.mixed,
  jelly: DIFFICULTY.baseMoves.jelly,
  crates: DIFFICULTY.baseMoves.crates,
  drop: DIFFICULTY.baseMoves.drop,
  jellyCrates: DIFFICULTY.baseMoves.mixed,
  boss: DIFFICULTY.baseMoves.boss,
};

const worldMovesScale = (world: number): number =>
  Math.max(DIFFICULTY.movesScaleFloor, 1 - DIFFICULTY.movesScalePerWorld * (world - 1));

const colorsForWorld = (world: number): number =>
  world >= BOARD.colorsLateFromWorld ? BOARD.colorsLate : BOARD.colorsEarly;

/** Spreads collect-goal colours around the palette so worlds don't all chase red. */
export const collectColor = (levelId: number, slot: number, colors: number): number =>
  (levelId * 3 + slot * 2) % colors;

/* ---------------------------------------------------------------- skeleton */

export interface LevelSkeleton {
  id: number;
  world: number;
  indexInWorld: number;
  recipe: Recipe;
  cols: number;
  rows: number;
  colors: number;
  moves: number;
  ice: number;
  holes: number;
  crateHp: number;
  stones: number;
  stoneHp: number;
  isBoss: boolean;
}

export function levelSkeleton(world: number, indexInWorld: number): LevelSkeleton {
  const id = (world - 1) * LEVELS_PER_WORLD + indexInWorld;
  const recipe = WORLD_RHYTHM[indexInWorld - 1];
  const isBoss = recipe === 'boss';
  const isDrop = recipe === 'drop';
  const cells = BOARD.cols * BOARD.rows;

  /**
   * One structural obstacle per level.
   *
   * Obsidian never shares a board with prism cores (a core parked above an
   * unbreakable column is a level you cannot read) and never with a crate goal.
   * Crates die to the match beside them; obsidian does not. Asking the player to
   * break every crate while obsidian walls them off measured at a 25% clear rate
   * against a 34% target — dropping the obsidian took the same level to 57%.
   */
  const structuralGoal = recipe === 'crates' || recipe === 'jellyCrates';
  const stones =
    world >= DIFFICULTY.stoneFromWorld && !isDrop && !isBoss && !structuralGoal
      ? Math.min(DIFFICULTY.baseStones + (world - DIFFICULTY.stoneFromWorld), DIFFICULTY.maxStones)
      : 0;

  return {
    id,
    world,
    indexInWorld,
    recipe,
    cols: BOARD.cols,
    rows: BOARD.rows,
    /**
     * A drop level keeps the narrow five-colour palette for good. It is a level
     * about logistics — emptying the column under a core — not about hunting a
     * scarce colour. Measured, the sixth colour alone cut the reference bot's
     * clear rate on a world-5 drop level from 66% to 43%: matches dry up, the
     * column stops falling, and the core just sits there.
     */
    colors: isDrop ? BOARD.colorsEarly : colorsForWorld(world),
    moves: Math.max(12, Math.round(recipeBaseMoves[recipe] * worldMovesScale(world))),
    // Ice thickens with the world but never crowds the board out of legal moves.
    // A drop level carries half of it: ice under a core stops the column dead —
    // a frozen tile refuses to be pushed into and refuses to clear when matched —
    // and that reads as an unfair level rather than a hard one.
    ice: Math.round(
      Math.min(DIFFICULTY.baseLayout.ice + (world - 1) * 2, Math.floor(cells * 0.16)) *
        (isDrop ? 0.5 : 1),
    ),
    // A core has to reach the bottom row, so a drop level keeps a clean silhouette.
    holes: isBoss || isDrop ? 0 : Math.min(DIFFICULTY.baseLayout.holes * (world >= 3 ? 2 : 1), 8),
    crateHp:
      world >= DIFFICULTY.crateHpLateFromWorld
        ? DIFFICULTY.crateHp.late
        : DIFFICULTY.crateHp.early,
    stones,
    stoneHp: DIFFICULTY.stoneHp,
    isBoss,
  };
}

export const SKELETONS: readonly LevelSkeleton[] = (() => {
  const out: LevelSkeleton[] = [];
  for (let w = 1; w <= WORLD_COUNT; w += 1) {
    for (let i = 1; i <= LEVELS_PER_WORLD; i += 1) out.push(levelSkeleton(w, i));
  }
  return out;
})();

/* ----------------------------------------------------------- skeleton + tuning */

/** Builds a playable spec. Exported so the calibrator can probe candidate tunings. */
export function specWith(sk: LevelSkeleton, tuning: LevelTuning): LevelSpec {
  const goals: LevelGoal[] = [];
  const jelly = tuning.jelly ?? 0;
  const crates = tuning.crates ?? 0;

  switch (sk.recipe) {
    case 'collect1':
      goals.push({
        type: 'collect',
        color: collectColor(sk.id, 0, sk.colors),
        target: tuning.collect ?? 1,
      });
      break;
    case 'collect2': {
      const first = collectColor(sk.id, 0, sk.colors);
      let second = collectColor(sk.id, 1, sk.colors);
      if (second === first) second = (second + 1) % sk.colors;
      const each = tuning.collect ?? 1;
      goals.push({ type: 'collect', color: first, target: each });
      goals.push({ type: 'collect', color: second, target: each });
      break;
    }
    case 'jelly':
      goals.push({ type: 'jelly', target: jelly });
      break;
    case 'crates':
      goals.push({ type: 'crates', target: crates });
      break;
    case 'drop':
      goals.push({ type: 'drop', target: tuning.drop ?? 1 });
      break;
    case 'jellyCrates':
      goals.push({ type: 'jelly', target: jelly });
      goals.push({ type: 'crates', target: crates });
      break;
    case 'boss':
      goals.push({ type: 'boss', target: tuning.bossHp ?? 1 });
      break;
  }

  // A drop level places exactly as many cores as its goal asks for; they never respawn.
  const ingredients = sk.recipe === 'drop' ? (tuning.drop ?? 0) : 0;

  return {
    id: sk.id,
    world: sk.world,
    indexInWorld: sk.indexInWorld,
    cols: sk.cols,
    rows: sk.rows,
    colors: sk.colors,
    moves: tuning.moves,
    goals,
    layout: {
      jelly,
      ice: sk.ice,
      crates,
      crateHp: sk.crateHp,
      stones: sk.stones,
      stoneHp: sk.stoneHp,
      ingredients,
      holes: sk.holes,
      boss: sk.isBoss,
    },
    stars: tuning.stars,
    isBoss: sk.isBoss,
  };
}

export const LEVELS: readonly LevelSpec[] = SKELETONS.map((sk, i) => specWith(sk, LEVEL_TABLE[i]));

export const getLevel = (id: number): LevelSpec =>
  LEVELS[Math.min(Math.max(id, 1), TOTAL_LEVELS) - 1];

export const levelsOfWorld = (world: number): readonly LevelSpec[] =>
  LEVELS.filter((level) => level.world === world);

export const starsForScore = (spec: LevelSpec, score: number): number => {
  if (score >= spec.stars[2]) return 3;
  if (score >= spec.stars[1]) return 2;
  return 1; // finishing a level is always worth at least one star
};
