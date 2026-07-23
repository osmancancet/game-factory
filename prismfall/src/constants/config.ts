/**
 * Every gameplay number in Prismfall lives here (GAME-FACTORY §5).
 * Nothing below is hard-coded anywhere else. Units are stated on each entry.
 *
 * The difficulty curves are not guesses: `npm run verify:levels` plays every
 * level a few hundred times with a random-legal-move policy and asserts the
 * win rate lands inside FAIRNESS.bands. Change a number here, re-run that.
 */
import type { BoardRules } from '../game/types';

/* ------------------------------------------------------------------- board */

export const BOARD = {
  /** grid width in cells */
  cols: 8,
  /** grid height in cells */
  rows: 8,
  /** palette size in worlds 1-2 (fewer colours = easier matches) */
  colorsEarly: 5,
  /** palette size from world 3 on */
  colorsLate: 6,
  /** world index (1-based) at which the palette widens */
  colorsLateFromWorld: 3,
} as const;

export const RULES: BoardRules = {
  /** bomb clears a (2*r+1)^2 square; 1 => 3x3 */
  bombRadius: 1,
  /** points awarded per tile removed */
  scorePerTile: 60,
  /** score multiplier at cascade depth 0,1,2,... (last value repeats) */
  cascadeMultipliers: [1, 1.5, 2, 2.5, 3, 4],
  /** boss damage per blast cell that lands on the core (specials are the real weapon) */
  bossBlastDamage: 3,
  /** ceiling on boss damage from one resolution step (stops one-shot kills) */
  bossDamageCapPerStep: 12,
  /** give up re-dealing a deadlocked board after this many tries */
  maxShuffleAttempts: 60,
};

/* -------------------------------------------------------------------- boss */

/**
 * A boss with only hit points is a wall you punch. Making it *act* gives the
 * fight a rhythm: hit the core, then deal with the frost it throws back.
 * The calibrator absorbs the extra pressure by resizing the core's hit points.
 */
export const BOSS = {
  /** the core retaliates after every N moves the player makes */
  retaliateEveryMoves: 3,
  /** tiles it freezes each time it retaliates */
  freezeTiles: 2,
  /** it freezes from this many of the nearest thawed tiles, so frost creeps outward */
  freezeFromNearest: 10,
} as const;

/* ------------------------------------------------------------------ worlds */

export const WORLD_COUNT = 8;
export const LEVELS_PER_WORLD = 15;
export const TOTAL_LEVELS = WORLD_COUNT * LEVELS_PER_WORLD;

/* -------------------------------------------------------------- difficulty */

export const DIFFICULTY = {
  /** goal targets grow by this fraction per world beyond the first */
  targetScalePerWorld: 0.18,
  /** move budgets shrink by this fraction per world beyond the first */
  movesScalePerWorld: 0.05,
  /** floor on the move-budget scale, so the last worlds never become impossible */
  movesScaleFloor: 0.78,
  /** goal targets grow by this fraction per level inside a world */
  targetRampPerLevel: 0.03,

  /**
   * Move budget by goal type, before scaling (moves). This sets *pacing* — how
   * long a level lasts. It is an input to the calibrator, which then sizes the
   * goal to fit the budget. Do not tune difficulty here; tune it in FAIRNESS.
   */
  baseMoves: {
    collect: 24,
    jelly: 26,
    crates: 24,
    /** a core has to be walked down the board, which costs moves nothing else does */
    drop: 32,
    mixed: 28,
    boss: 32,
  },

  /** obstacle counts on the board, before scaling */
  baseLayout: {
    ice: 6,
    holes: 2,
  },

  /**
   * Hits needed to break a crate. A 1-hp crate is barely an obstacle — every
   * match beside it cracks it — so the calibrator saturated the board with 28 of
   * them and the level was still trivial. Crates have to be *individually* hard,
   * not numerous.
   */
  crateHp: { early: 2, late: 3 },
  /** first world whose crates take `crateHp.late` hits */
  crateHpLateFromWorld: 3,

  /**
   * Obsidian. Unlike a crate it shrugs off the match beside it — only a blast
   * cell from a special chips it. It exists to make the late game about *building
   * specials* rather than grinding threes, so it arrives in world 6, once the
   * player has learned how specials are forged.
   */
  stoneHp: 2,
  stoneFromWorld: 6,
  /** obsidian blocks on the board, at `stoneFromWorld` and one more per world after */
  baseStones: 3,
  maxStones: 6,

  /** prism cores to bring down, on a `drop` level, before scaling */
  baseIngredients: 4,
} as const;

/** Star gates are fractions of the *measured* median winning score (see calibrator). */
export const STARS = {
  thresholds: [0.55, 0.85, 1.15] as [number, number, number],
} as const;

/* --------------------------------------------------------- fairness gates */

/**
 * Difficulty is expressed as one number: the win rate of the reference player in
 * `game/policy.ts` — a one-ply greedy bot that always takes the move which most
 * advances the level's stated goals, with no lookahead and no board reading.
 * It is plainly worse than a human, so its win rate is a lower bound: a level
 * the bot clears 60% of the time is comfortable for a person.
 *
 * `scripts/calibrate-levels.ts` sizes each level's goal so the bot's win rate
 * lands on `targetWinRate()`. `scripts/verify-levels.ts` then independently
 * replays the finished levels and asserts each is within `tolerance`.
 *
 * This is the match-3 equivalent of the runner's `apex >= tallest obstacle`.
 */
export const FAIRNESS = {
  trialsPerLevel: 250,
  calibrationTrials: 160,
  /** candidate moves the reference bot simulates per turn (cost vs. fidelity) */
  policySampleCap: 8,
  /** target bot win rate at level 1 of each world */
  worldTargetWinRate: [0.88, 0.82, 0.75, 0.68, 0.61, 0.54, 0.47, 0.4] as readonly number[],
  /** the target drops this much between the first and last level of a world */
  withinWorldDrop: 0.14,
  /** boss levels are set pieces — give them a little slack */
  bossSlack: 0.05,
  /** verify passes when |winRate - target| <= tolerance */
  tolerance: 0.12,
  /** a level the reference bot clears less often than this is broken, not just hard */
  absoluteFloor: 0.15,
  /** floors so calibration never produces a degenerate goal */
  minTargets: { collect: 10, jelly: 4, crates: 3, drop: 3, boss: 12 },
} as const;

/** The reference-bot win rate a given level is tuned to hit. */
export function targetWinRate(world: number, indexInWorld: number, isBoss: boolean): number {
  const base = FAIRNESS.worldTargetWinRate[world - 1] ?? 0.3;
  const ramp = (FAIRNESS.withinWorldDrop * (indexInWorld - 1)) / (LEVELS_PER_WORLD - 1);
  return base - ramp + (isBoss ? FAIRNESS.bossSlack : 0);
}

/* ------------------------------------------------------------------- lives */

export const LIVES = {
  /** hearts the player can hold */
  max: 5,
  /** minutes for one heart to regenerate */
  regenMinutes: 30,
  /** hearts lost when a level is failed */
  costPerFail: 1,
  /** hearts granted by the rewarded "out of lives" ad */
  rewardedRefill: 1,
} as const;

/* ------------------------------------------------------------------ economy */

export const ECONOMY = {
  /** coins for finishing a level, by stars earned (index 0 = 1 star) */
  coinsPerStar: [30, 50, 80],
  /** coins for beating a boss level, on top of star coins */
  bossBonusCoins: 150,
  /** coins for each unused move at level completion */
  coinsPerLeftoverMove: 5,
  /** the rewarded "double your reward" offer multiplies coins by this */
  doubleRewardMultiplier: 2,
} as const;

/* ---------------------------------------------------------------- continues */

export const CONTINUE = {
  /** moves granted by the rewarded "out of moves" ad */
  movesPerRewardedContinue: 5,
  /** how many times one level attempt may be extended by ads (keeps levels honest) */
  maxRewardedContinuesPerAttempt: 2,
} as const;

/* ------------------------------------------------------------ daily systems */

export const DAILY = {
  /** coins granted on day n of the login streak (index 0 = day 1) */
  streakCoins: [50, 75, 100, 150, 200, 300, 500],
  /** a streak survives a gap of at most this many days */
  streakGraceDays: 1,
  /** missions offered per day */
  missionsPerDay: 3,
} as const;

/* ------------------------------------------------------------------- juice */

export const JUICE = {
  /** ms for a tile to travel one cell while falling */
  fallMsPerCell: 46,
  /** ceiling on a fall animation, so a full-column drop never feels sluggish (ms) */
  fallMsMax: 340,
  /** ms for a swap animation */
  swapMs: 150,
  /** ms for a tile pop */
  popMs: 190,
  /** ms a cleared-tile burst lives */
  burstMs: 280,
  /** most bursts drawn for one move; a rainbow+rainbow clears the whole board */
  maxBursts: 40,
  /** ms the floating "+score" reads for */
  scorePopupMs: 750,
  /** ms of stillness before the game points at a legal move */
  hintIdleMs: 5_000,
  /** ms for one breath of the hint pulse */
  hintPulseMs: 620,
  /** px an illegal swap nudges the two tiles */
  wigglePx: 6,
  /** screen shake amplitude, in px, at the strongest cascade */
  shakeMaxPx: 9,
  /** cascade depth at which shake reaches full amplitude */
  shakeFullAtCascade: 4,
  /** ms the "no moves left — shuffling" banner shows */
  shuffleNoticeMs: 900,
} as const;
