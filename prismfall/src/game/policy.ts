/**
 * A stand-in player, used to calibrate and verify level difficulty offline.
 *
 * Why not a purely random player? Because half of Prismfall's goals are
 * *targeted*: "clear every jelly cell", "break every crate", "damage the boss".
 * A random player never aims, so its win rate on those levels is governed by
 * whichever cell it happens to neglect — a corner jelly gets cleared in 34% of
 * random runs while a centre one gets cleared in 75%. Sizing a level against
 * that would make jelly levels absurd while collect levels stayed trivial.
 *
 * So the yardstick is a one-ply greedy player: it looks at a handful of legal
 * moves, simulates each, and takes the one that advances the level's *stated
 * goals* the most. It has no lookahead, no board reading, no sense of setting
 * up a cascade — it is clearly worse than a human, which is exactly what a
 * lower bound should be. If this player clears a level 60% of the time, a human
 * clears it comfortably.
 */
import { createRng, mixSeed, type Rng } from '../utils/rng';
import { rowOf } from './board';
import { applyMove, cloneRun, legalMoves, type LevelRun, type Move } from './levelRun';

export const POLICY_WEIGHTS = {
  /** one point of progress toward a stated goal */
  goal: 1,
  /** a cleared tile that does nothing for the goal is still mildly good */
  tile: 0.05,
  /** specials are the boss-killers and the cascade engines */
  special: 0.5,
  /**
   * One row of progress for a prism core, worth an eighth of delivering it.
   *
   * Without this the bot is *blind* to the drop goal: `goalProgress` stays at
   * zero until a core actually leaves the board, so nudging one six rows closer
   * looks identical to doing nothing. A human obviously sees that progress. Left
   * unshaped, the calibrator read the bot's flailing as "this level is brutal"
   * and shrank every drop level to two cores.
   */
  coreDescent: 0.15,
  /** breaks ties so identical-looking moves aren't always resolved the same way */
  jitter: 0.01,
} as const;

/**
 * How far the cores have got, counting a delivered core as a full board-height.
 * Monotonically increasing as cores fall and leave, which is what makes it usable
 * as a shaping term.
 */
function coreProgress(run: LevelRun, dropGoalIndex: number): number {
  const board = run.board;
  let total = run.goalProgress[dropGoalIndex] * board.rows;
  for (let i = 0; i < board.cells.length; i += 1) {
    if (board.cells[i].ingredient) total += rowOf(board, i);
  }
  return total;
}

/** Value of a candidate move: goal progress first, board damage as a tiebreak. */
function scoreMove(run: LevelRun, move: Move, seed: number, rng: Rng): number {
  const clone = cloneRun(run, seed);
  const report = applyMove(clone, move);
  if (!report.ok) return -Infinity;

  let score = 0;
  let dropGoalIndex = -1;
  run.spec.goals.forEach((goal, i) => {
    const remaining = Math.max(0, goal.target - run.goalProgress[i]);
    const gained = clone.goalProgress[i] - run.goalProgress[i];
    score += Math.min(gained, remaining) * POLICY_WEIGHTS.goal;
    if (goal.type === 'drop') dropGoalIndex = i;
  });

  if (dropGoalIndex >= 0) {
    const descent = coreProgress(clone, dropGoalIndex) - coreProgress(run, dropGoalIndex);
    score += descent * POLICY_WEIGHTS.coreDescent;
  }

  score += (clone.stats.tilesCleared - run.stats.tilesCleared) * POLICY_WEIGHTS.tile;
  score += (clone.stats.specialsCreated - run.stats.specialsCreated) * POLICY_WEIGHTS.special;
  return score + rng.next() * POLICY_WEIGHTS.jitter;
}

/**
 * Picks a move. `sampleCap` bounds how many candidates get simulated — a full
 * board can offer 30+ legal moves and simulating all of them is what makes an
 * exhaustive calibration run take minutes instead of seconds.
 */
export function goalAwareMove(run: LevelRun, rng: Rng, sampleCap: number): Move | null {
  const moves = legalMoves(run);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  // Sample without replacement when there are more candidates than we can afford.
  let candidates = moves;
  if (moves.length > sampleCap) {
    const pool = [...moves];
    candidates = [];
    for (let i = 0; i < sampleCap; i += 1) {
      candidates.push(pool.splice(rng.int(pool.length), 1)[0]);
    }
  }

  let best = candidates[0];
  let bestScore = -Infinity;
  candidates.forEach((move, i) => {
    const score = scoreMove(run, move, mixSeed(run.spec.id, i + run.movesLeft * 31), rng);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  });
  return best;
}

export interface PlayResult {
  won: boolean;
  movesUsed: number;
  score: number;
  /** the run ran out of legal moves and could not be reshuffled */
  stuck: boolean;
  run: LevelRun;
}

/** Plays an attempt to completion with the greedy policy. */
export function playOut(run: LevelRun, attempt: number, sampleCap: number): PlayResult {
  const rng = createRng(mixSeed(run.spec.id, attempt * 7919));
  const budget = run.spec.moves;
  let guard = budget * 4 + 50;

  while (run.status === 'playing' && guard > 0) {
    guard -= 1;
    const move = goalAwareMove(run, rng, sampleCap);
    if (!move) {
      return { won: false, movesUsed: budget - run.movesLeft, score: run.score, stuck: true, run };
    }
    if (!applyMove(run, move).ok) {
      throw new Error(`level ${run.spec.id}: legalMoves() offered a move the engine rejected`);
    }
  }

  return {
    won: run.status === 'won',
    movesUsed: budget - run.movesLeft,
    score: run.score,
    stuck: run.status === 'playing',
    run,
  };
}
