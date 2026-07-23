/**
 * Level calibrator — turns measured play into goal sizes.
 *
 *   npm run calibrate:levels        # rewrites src/constants/levelTable.ts
 *   npm run calibrate:levels -- --dry
 *
 * For each level skeleton we want the goal size whose win rate, for the
 * reference bot in `src/game/policy.ts`, equals `targetWinRate(...)`.
 * How we find it depends on whether the goal *size* changes how the bot plays:
 *
 *   collect / boss-hp — the size is inert. The bot chases the goal colour (or
 *     the boss) just as hard whether it needs 10 or 40. So one sampling pass
 *     with the target set unreachable yields the whole distribution of what the
 *     bot achieves, and the right target is simply its (1 - p) quantile.
 *
 *   jelly / crates — the size *is* the board. Jelly cells and crates are placed
 *     according to the count, so changing the count changes both the layout the
 *     bot sees and the moves it prefers. Win rate is monotonically decreasing in
 *     the count, so we binary-search it, re-simulating at every step.
 *
 * (An earlier version treated jelly as inert and scored every candidate count
 * from one pass. That is valid for a blind random player, but not for a player
 * that aims at jelly — so it is a binary search now.)
 */
import { FAIRNESS, RULES, STARS, targetWinRate, TOTAL_LEVELS } from '../src/constants/config';
import { SKELETONS, collectColor, specWith, type LevelSkeleton } from '../src/constants/levels';
import type { LevelTuning } from '../src/constants/levelTable';
import { createRun } from '../src/game/levelRun';
import { playOut } from '../src/game/policy';
import type { LevelGoal, LevelSpec } from '../src/game/types';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNREACHABLE = Number.MAX_SAFE_INTEGER;
const TRIALS = FAIRNESS.calibrationTrials;
const SEARCH_TRIALS = Math.max(40, Math.floor(TRIALS / 2));
const CAP = FAIRNESS.policySampleCap;

/**
 * Three disjoint sets of tile deals — train / validate / test.
 *
 * A level's obstacle layout is fixed by its id, but the deal comes from the
 * attempt number, so shifting the attempt base gives fresh puzzles on the same
 * board. Goal *counts* are searched on TRAIN. The move budget — the last and by
 * far the most sensitive lever — is picked on VALIDATE, because picking it on
 * the same deals the counts were fitted to is how calibration overfits. TEST
 * (used by verify-levels.ts) is never touched here.
 */
const TRAIN_BASE = 0;
const VALIDATE_BASE = 5_000;
const AUDIT_BASE = 7_500;

/**
 * Measurement probes must never end early on a win, or every sample is cut off
 * at the moment the goal happened to land. Unreachable goals let the bot play
 * its whole move budget; the win condition is then scored offline.
 */
const withUnreachableGoals = (spec: LevelSpec): LevelSpec => ({
  ...spec,
  goals: spec.goals.map((g): LevelGoal => ({ ...g, target: UNREACHABLE })),
});

interface Sample {
  /** parallel to spec.goals — for a collect goal this is tiles gathered, for boss it is damage */
  goalProgress: number[];
  score: number;
  won: boolean;
}

function sample(spec: LevelSpec, attempt: number): Sample {
  const result = playOut(createRun(spec, RULES, attempt), attempt, CAP);
  return {
    goalProgress: [...result.run.goalProgress],
    score: result.score,
    won: result.won,
  };
}

const gather = (spec: LevelSpec, trials: number, base: number = TRAIN_BASE): Sample[] =>
  Array.from({ length: trials }, (_, t) => sample(spec, base + t + 1));

const winRate = (spec: LevelSpec, trials: number, base: number = TRAIN_BASE): number =>
  gather(spec, trials, base).filter((s) => s.won).length / trials;

/**
 * Win rate over two disjoint deal sets. The move budget is the most sensitive
 * lever and lands within a couple of points of `p`, which is the same order as
 * the sampling error of a single set — so the final pick averages two, halving
 * the variance rather than widening the tolerance to hide it.
 */
const winRateStable = (spec: LevelSpec, trials: number): number =>
  (winRate(spec, trials, VALIDATE_BASE) + winRate(spec, trials, AUDIT_BASE)) / 2;

/** Largest N such that at least `p` of the samples reached N. */
function quantileTarget(values: number[], p: number): number {
  const sorted = [...values].sort((a, z) => z - a); // descending
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length) - 1));
  return Math.max(1, sorted[at]);
}

/**
 * Largest count in [lo, hi] whose win rate still reaches p.
 *
 * The search runs on half-size samples for speed, which makes it noisy enough to
 * overshoot by one or two. So the winner and its neighbours are then re-measured
 * at full sample size and the closest to p wins. Without this the binary search's
 * sampling noise leaked straight into shipped difficulty.
 */
function searchMaxCount(
  lo: number,
  hi: number,
  p: number,
  rateFor: (n: number, trials: number) => number,
): number {
  let best = lo;
  if (rateFor(lo, SEARCH_TRIALS) >= p) {
    let low = lo;
    let high = hi;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (rateFor(mid, SEARCH_TRIALS) >= p) low = mid;
      else high = mid - 1;
    }
    best = low;
  }

  let winner = best;
  let winnerErr = Infinity;
  for (const n of [best - 1, best, best + 1]) {
    if (n < lo || n > hi) continue;
    const err = Math.abs(rateFor(n, TRIALS) - p);
    if (err < winnerErr) {
      winnerErr = err;
      winner = n;
    }
  }
  return winner;
}

/* --------------------------------------------------------------- per-recipe */

function solveCollect(sk: LevelSkeleton, moves: number, p: number, slots: number): number {
  const probe = withUnreachableGoals(specWith(sk, { moves, collect: 1, stars: [0, 0, 0] }));
  const samples = gather(probe, TRIALS);

  // With two colours both goals must land, so each trial is scored by its weaker one.
  const achieved =
    slots === 1
      ? samples.map((s) => s.goalProgress[0])
      : samples.map((s) => Math.min(s.goalProgress[0], s.goalProgress[1]));

  return Math.max(quantileTarget(achieved, p), FAIRNESS.minTargets.collect);
}

function solveBoss(sk: LevelSkeleton, moves: number, p: number): number {
  // An unkillable core means the bot plays its whole budget and we read the
  // total damage it managed to deal.
  const probe = specWith(sk, { moves, bossHp: UNREACHABLE, stars: [0, 0, 0] });
  const samples = gather(probe, TRIALS);
  return Math.max(quantileTarget(samples.map((s) => s.goalProgress[0]), p), FAIRNESS.minTargets.boss);
}

/** How many crates fit in the middle band this board reserves for them. */
const crateCeiling = (sk: LevelSkeleton): number =>
  Math.max(FAIRNESS.minTargets.crates, Math.min(28, (sk.rows - 4) * sk.cols - sk.holes));

function solveCrates(sk: LevelSkeleton, moves: number, p: number, jelly: number): number {
  return searchMaxCount(FAIRNESS.minTargets.crates, crateCeiling(sk), p, (crates, trials) =>
    winRate(specWith(sk, { moves, jelly, crates, stars: [0, 0, 0] }), trials),
  );
}

/** Jelly count, scored against the *whole* win condition (both goals, when there are two). */
function solveJelly(
  sk: LevelSkeleton,
  moves: number,
  p: number,
  cap: number,
  crates: number,
): number {
  return searchMaxCount(FAIRNESS.minTargets.jelly, cap, p, (jelly, trials) =>
    winRate(specWith(sk, { moves, jelly, crates, stars: [0, 0, 0] }), trials),
  );
}

/**
 * Prism cores. The count *is* the board — one core per column, each needing its
 * own column cleared all the way down — so every candidate is re-simulated.
 * Capped at one per column, which is what `createBoard` can actually place.
 */
function solveDrop(sk: LevelSkeleton, moves: number, p: number): number {
  return searchMaxCount(FAIRNESS.minTargets.drop, sk.cols, p, (drop, trials) =>
    winRate(specWith(sk, { moves, drop, stars: [0, 0, 0] }), trials),
  );
}

/* ------------------------------------------------------------- move budget */

/**
 * The fine lever.
 *
 * Goal *counts* are coarse: one more crate can swing the win rate 15 points,
 * because every crate is a hard requirement. The move budget moves it a few
 * points at a time, so after the count is fixed we nudge `moves` until the win
 * rate actually lands on p. This is the same knob GAME-FACTORY §5 calls the
 * move budget, tuned the same way it says to: by proving it, not guessing it.
 *
 * Scored on VALIDATE deals, never on the TRAIN deals the counts were fitted to.
 */
function tuneMoves(sk: LevelSkeleton, tuning: LevelTuning, p: number): number {
  const rateAt = (moves: number, trials: number): number =>
    winRate(specWith(sk, { ...tuning, moves }), trials, VALIDATE_BASE);

  /*
   * Win rate rises monotonically with the move budget, so bisect for the smallest
   * budget that reaches p. Do NOT take the argmin of a grid: each grid point is an
   * 80-sample estimate with a ~5.5-point standard error, and one lucky reading far
   * from the answer wins outright. That is not hypothetical — level 66's true curve
   * crossed 56% at 25 moves, but a fluke 57.5% reading at 35 moves (true value 68%)
   * beat it by 1.5 points, and the local refine could not escape. Bisection is
   * robust to that: a single bad reading shifts the bracket by one step, no more.
   *
   * The range is skewed upward because when a goal count bottoms out at its floor,
   * extra moves are the only lever left.
   */
  const base = tuning.moves;
  const lowest = Math.max(10, base - 8);
  const highest = base + 14;

  if (rateAt(highest, SEARCH_TRIALS) < p) return highest;
  let coarse = lowest;
  if (rateAt(lowest, SEARCH_TRIALS) < p) {
    let lo = lowest;
    let hi = highest;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (rateAt(mid, SEARCH_TRIALS) >= p) hi = mid;
      else lo = mid + 1;
    }
    coarse = lo;
  }

  // Now spend the big sample where it counts: the two moves either side of the crossing.
  let best = coarse;
  let bestErr = Infinity;
  for (const moves of [coarse - 2, coarse - 1, coarse, coarse + 1, coarse + 2]) {
    if (moves < 10) continue;
    const err = Math.abs(winRateStable(specWith(sk, { ...tuning, moves }), TRIALS) - p);
    if (err < bestErr) {
      bestErr = err;
      best = moves;
    }
  }
  return best;
}

/* ------------------------------------------------------------- star gates */

/** Star gates hang off the median score of a *winning* run, not a made-up par. */
function starGates(spec: LevelSpec): [number, number, number] {
  const samples = gather(spec, TRIALS, VALIDATE_BASE);
  const winning = samples.filter((s) => s.won).map((s) => s.score);
  const scores = (winning.length >= 10 ? winning : samples.map((s) => s.score)).sort((a, z) => a - z);
  const median = scores[Math.floor(scores.length / 2)] || 1;
  const round = (n: number) => Math.max(100, Math.round(n / 100) * 100);
  return [
    round(median * STARS.thresholds[0]),
    round(median * STARS.thresholds[1]),
    round(median * STARS.thresholds[2]),
  ];
}

/* -------------------------------------------------------------------- main */

function calibrate(sk: LevelSkeleton): LevelTuning {
  const p = targetWinRate(sk.world, sk.indexInWorld, sk.isBoss);
  const moves = sk.moves;
  const freeCells = sk.cols * sk.rows - sk.holes - (sk.isBoss ? 4 : 0);
  const jellyCap = Math.floor(freeCells * 0.55);

  const tuning: LevelTuning = { moves, stars: [0, 0, 0] };

  switch (sk.recipe) {
    case 'collect1':
      tuning.collect = solveCollect(sk, moves, p, 1);
      break;
    case 'collect2':
      tuning.collect = solveCollect(sk, moves, p, 2);
      break;
    case 'jelly':
      tuning.jelly = solveJelly(sk, moves, p, jellyCap, 0);
      break;
    case 'crates':
      tuning.crates = solveCrates(sk, moves, p, 0);
      break;
    case 'drop':
      tuning.drop = solveDrop(sk, moves, p);
      break;
    case 'jellyCrates': {
      // Crates first — they are walls, and they displace jelly's fill order.
      // Size them against a softer bar, then size jelly against the joint
      // win condition so the *pair* lands on p.
      tuning.crates = solveCrates(sk, moves, Math.sqrt(p), 0);
      tuning.jelly = solveJelly(sk, moves, p, jellyCap, tuning.crates);
      break;
    }
    case 'boss':
      tuning.bossHp = solveBoss(sk, moves, p);
      break;
  }

  // Counts are coarse; the move budget is the fine adjustment that lands on p.
  tuning.moves = tuneMoves(sk, tuning, p);
  tuning.stars = starGates(specWith(sk, tuning));
  return tuning;
}

function serialise(tunings: LevelTuning[]): string {
  const rows = tunings
    .map((t, i) => {
      const parts = [`moves: ${t.moves}`];
      if (t.collect !== undefined) parts.push(`collect: ${t.collect}`);
      if (t.jelly !== undefined) parts.push(`jelly: ${t.jelly}`);
      if (t.crates !== undefined) parts.push(`crates: ${t.crates}`);
      if (t.drop !== undefined) parts.push(`drop: ${t.drop}`);
      if (t.bossHp !== undefined) parts.push(`bossHp: ${t.bossHp}`);
      parts.push(`stars: [${t.stars.join(', ')}]`);
      return `  /* ${String(i + 1).padStart(3)} */ { ${parts.join(', ')} },`;
    })
    .join('\n');

  return `/**
 * GENERATED — do not edit by hand.
 *
 *   npm run calibrate:levels
 *
 * Each row is the measured goal size that puts a level's reference-bot win rate
 * on its target (see config.ts FAIRNESS). Star gates are fractions of the median
 * winning score. Regenerate whenever DIFFICULTY, RULES or the board changes,
 * then re-run \`npm run verify:levels\`.
 */

export interface LevelTuning {
  moves: number;
  /** tiles to collect, per colour goal */
  collect?: number;
  /** jelly cells on the board (all must be cleared) */
  jelly?: number;
  /** crates on the board (all must be broken) */
  crates?: number;
  /** prism cores on the board (all must reach the bottom row) */
  drop?: number;
  bossHp?: number;
  stars: [number, number, number];
}

export const LEVEL_TABLE: readonly LevelTuning[] = [
${rows}
];
`;
}

function main(): void {
  const dry = process.argv.includes('--dry');
  console.log(`\nCalibrating ${TOTAL_LEVELS} levels x ${TRIALS} trials (reference bot, cap ${CAP})…\n`);
  console.log('  lvl  recipe        moves  target-win   goal');

  const started = Date.now();
  const tunings: LevelTuning[] = [];

  for (const sk of SKELETONS) {
    const tuning = calibrate(sk);
    tunings.push(tuning);

    const goal = [
      tuning.collect !== undefined ? `collect ${tuning.collect}` : '',
      tuning.jelly !== undefined ? `jelly ${tuning.jelly}` : '',
      tuning.crates !== undefined ? `crates ${tuning.crates}` : '',
      tuning.drop !== undefined ? `drop ${tuning.drop}` : '',
      tuning.bossHp !== undefined ? `boss ${tuning.bossHp}hp` : '',
    ]
      .filter(Boolean)
      .join(' + ');

    const p = targetWinRate(sk.world, sk.indexInWorld, sk.isBoss);
    console.log(
      `  ${String(sk.id).padStart(3)}  ${sk.recipe.padEnd(12)}  ${String(tuning.moves).padStart(5)}` +
        `  ${(p * 100).toFixed(1).padStart(8)}%   ${goal}`,
    );
  }

  console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s.`);

  if (dry) {
    console.log('(--dry: levelTable.ts not written)\n');
    return;
  }

  const out = join(process.cwd(), 'src', 'constants', 'levelTable.ts');
  writeFileSync(out, serialise(tunings), 'utf8');
  console.log(`Wrote ${out}`);
  console.log('Now run:  npm run verify:levels\n');
}

main();
