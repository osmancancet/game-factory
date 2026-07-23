/**
 * A headless run of one level: board + moves + goal progress + win/lose.
 *
 * Both the React hook (`useMatchEngine`) and the offline fairness verifier
 * (`scripts/verify-levels.ts`) drive *this* module. That is the whole point —
 * the rules the verifier proves are, by construction, the rules the player gets.
 */
import { BOSS } from '../constants/config';
import { createRng, type Rng } from '../utils/rng';
import {
  cloneBoard,
  colOf,
  createBoard,
  dealSeed,
  findAllValidSwaps,
  findTappableSpecials,
  hasAnyMove,
  layoutSeed,
  resolve,
  rowOf,
  shuffle,
  tapSpecial,
  trySwap,
  isWall,
} from './board';
import {
  Special,
  type Board,
  type BoardRules,
  type FxEvent,
  type LevelSpec,
  type ResolveResult,
} from './types';

export type RunStatus = 'playing' | 'won' | 'lost';

export interface RunStats {
  tilesCleared: number;
  bestCascade: number;
  specialsCreated: number;
  cratesBroken: number;
  stonesBroken: number;
  jellyCleared: number;
  ingredientsDropped: number;
}

export interface LevelRun {
  spec: LevelSpec;
  board: Board;
  rules: BoardRules;
  rng: Rng;
  movesLeft: number;
  score: number;
  /** parallel to `spec.goals` */
  goalProgress: number[];
  status: RunStatus;
  stats: RunStats;
  /**
   * Moves the player has actually made. Not `spec.moves - movesLeft`: a rewarded
   * continue tops the budget back up, which would rewind that subtraction and
   * let the boss's retaliation clock run backwards.
   */
  movesPlayed: number;
  /** how many rewarded "+moves" continues this attempt has already used */
  continuesUsed: number;
  /** set when the last action forced an automatic reshuffle */
  didShuffle: boolean;
}

export function createRun(spec: LevelSpec, rules: BoardRules, attempt: number): LevelRun {
  const deal = dealSeed(spec.id, attempt);
  const rng = createRng(deal ^ 0x5bf03635);
  return {
    spec,
    board: createBoard(spec, rules, layoutSeed(spec.id), deal),
    rules,
    rng,
    movesLeft: spec.moves,
    score: 0,
    goalProgress: spec.goals.map(() => 0),
    status: 'playing',
    stats: {
      tilesCleared: 0,
      bestCascade: 0,
      specialsCreated: 0,
      cratesBroken: 0,
      stonesBroken: 0,
      jellyCleared: 0,
      ingredientsDropped: 0,
    },
    movesPlayed: 0,
    continuesUsed: 0,
    didShuffle: false,
  };
}

export const goalsMet = (run: LevelRun): boolean =>
  run.spec.goals.every((goal, i) => run.goalProgress[i] >= goal.target);

/**
 * A throwaway copy for lookahead. The clone gets its own RNG so simulating a
 * move on it cannot perturb the real game's deal.
 */
export function cloneRun(run: LevelRun, seed: number): LevelRun {
  return {
    spec: run.spec,
    board: cloneBoard(run.board),
    rules: run.rules,
    rng: createRng(seed),
    movesLeft: run.movesLeft,
    score: run.score,
    goalProgress: [...run.goalProgress],
    status: run.status,
    stats: { ...run.stats },
    movesPlayed: run.movesPlayed,
    continuesUsed: run.continuesUsed,
    didShuffle: false,
  };
}

/**
 * The boss core's turn: every few player moves it freezes tiles, starting with
 * the ones nearest itself, so the frost visibly creeps outward from the core.
 *
 * It never acts on the move that killed it, and never on a move that ended the
 * level — losing to a retaliation you had no chance to answer is a cheap death.
 */
function bossTurn(run: LevelRun, events: FxEvent[]): void {
  const b = run.board;
  if (b.bossMaxHp <= 0 || b.bossHp <= 0 || run.status !== 'playing') return;
  if (run.movesPlayed % BOSS.retaliateEveryMoves !== 0) return;

  const bossCells: number[] = [];
  for (let i = 0; i < b.cells.length; i += 1) if (b.cells[i].boss) bossCells.push(i);
  if (bossCells.length === 0) return;

  const distanceToCore = (i: number): number =>
    Math.min(
      ...bossCells.map(
        (core) => Math.abs(rowOf(b, i) - rowOf(b, core)) + Math.abs(colOf(b, i) - colOf(b, core)),
      ),
    );

  const thawed: number[] = [];
  for (let i = 0; i < b.cells.length; i += 1) {
    const cell = b.cells[i];
    if (isWall(cell) || cell.ice > 0 || cell.color < 0) continue;
    thawed.push(i);
  }
  if (thawed.length === 0) return;

  thawed.sort((a, z) => distanceToCore(a) - distanceToCore(z) || a - z);
  const pool = thawed.slice(0, BOSS.freezeFromNearest);

  for (let n = 0; n < BOSS.freezeTiles && pool.length > 0; n += 1) {
    const picked = pool.splice(run.rng.int(pool.length), 1)[0];
    b.cells[picked].ice = 1;
    events.push({ k: 'freeze', idx: picked });
  }
}

/** Folds one engine result into the run: goals, score, stats, then win/lose. */
function absorb(run: LevelRun, result: ResolveResult): void {
  run.score += result.score;
  run.stats.tilesCleared += result.cleared;
  run.stats.bestCascade = Math.max(run.stats.bestCascade, result.cascades);
  run.stats.cratesBroken += result.cratesBroken;
  run.stats.stonesBroken += result.stonesBroken;
  run.stats.jellyCleared += result.jellyCleared;
  run.stats.ingredientsDropped += result.ingredientsCollected;
  run.stats.specialsCreated += result.events.filter((e) => e.k === 'special').length;

  run.spec.goals.forEach((goal, i) => {
    switch (goal.type) {
      case 'collect':
        run.goalProgress[i] += result.collected[goal.color] ?? 0;
        break;
      case 'jelly':
        run.goalProgress[i] += result.jellyCleared;
        break;
      case 'crates':
        run.goalProgress[i] += result.cratesBroken;
        break;
      case 'drop':
        run.goalProgress[i] += result.ingredientsCollected;
        break;
      case 'boss':
        run.goalProgress[i] = run.board.bossMaxHp - run.board.bossHp;
        break;
    }
  });

  if (goalsMet(run)) {
    run.status = 'won';
    return;
  }
  if (run.movesLeft <= 0) run.status = 'lost';
}

/**
 * Boards can deadlock after a cascade; re-deal rather than stranding the player.
 *
 * `shuffle` only re-deals *thawed* tiles, so a board that has frozen solid — heavy
 * layout ice plus a boss freezing two tiles every three moves — cannot be rescued
 * by shuffling alone. Left unhandled the player sits on a board with zero legal
 * moves, `status` still `'playing'`, forever. So the repair escalates:
 * shuffle, then melt ice, then admit defeat.
 */
function healDeadlock(run: LevelRun, events?: FxEvent[]): void {
  run.didShuffle = false;
  if (run.status !== 'playing') return;
  if (hasAnyMove(run.board)) return;

  run.didShuffle = shuffle(run.board, run.rules, run.rng);

  if (!run.didShuffle) {
    // Melt the frost one tile at a time until the board breathes again.
    const iced: number[] = [];
    for (let i = 0; i < run.board.cells.length; i += 1) {
      if (run.board.cells[i].ice > 0) iced.push(i);
    }
    while (iced.length > 0 && !hasAnyMove(run.board)) {
      const at = iced.splice(run.rng.int(iced.length), 1)[0];
      run.board.cells[at].ice = 0;
      events?.push({ k: 'thaw', idx: at });
    }
    if (!hasAnyMove(run.board)) {
      // Nothing left to thaw and still no move: the board is genuinely dead.
      run.status = 'lost';
      return;
    }
    run.didShuffle = true;
  }

  // A repair can drop a free match into place; settle it before handing back.
  const settled = resolve(run.board, run.rules, run.rng);
  if (settled.cleared > 0) absorb(run, settled);
}

export interface MoveReport {
  ok: boolean;
  result?: ResolveResult;
}

/** Swaps two adjacent cells. Costs a move only when something actually happened. */
export function playSwap(run: LevelRun, a: number, z: number): MoveReport {
  if (run.status !== 'playing') return { ok: false };
  const outcome = trySwap(run.board, a, z, run.rules, run.rng);
  if (outcome.kind === 'invalid') return { ok: false };

  run.movesLeft -= 1;
  run.movesPlayed += 1;
  absorb(run, outcome.result);
  bossTurn(run, outcome.result.events);
  healDeadlock(run, outcome.result.events);
  return { ok: true, result: outcome.result };
}

/** Detonates a special in place. Costs a move, exactly like a swap. */
export function playTap(run: LevelRun, i: number): MoveReport {
  if (run.status !== 'playing') return { ok: false };
  const result = tapSpecial(run.board, i, run.rules, run.rng);
  if (!result) return { ok: false };

  run.movesLeft -= 1;
  run.movesPlayed += 1;
  absorb(run, result);
  bossTurn(run, result.events);
  healDeadlock(run, result.events);
  return { ok: true, result };
}

/* -------------------------------------------------------------- boosters */

/**
 * Boosters never cost a move — that is what the player paid coins (or an ad) for.
 *
 * The hammer hits anything the player can see: a tile, a frozen tile, a crate, a
 * block of obsidian. Only holes, the boss core and prism cores are off-limits.
 */
export function playHammer(run: LevelRun, i: number): MoveReport {
  if (run.status !== 'playing') return { ok: false };
  const cell = run.board.cells[i];
  if (cell.hole || cell.boss || cell.ingredient) return { ok: false };

  const empty = cell.color < 0 && cell.special === Special.None;
  if (empty && cell.crate === 0 && cell.stone === 0) return { ok: false };

  // Melt ice first, then the tile — a hammer should never feel wasted.
  if (cell.ice > 0) cell.ice = 0;

  // A special under the hammer detonates; anything else is struck directly.
  let result: ResolveResult;
  if (cell.special !== Special.None) {
    const detonated = tapSpecial(run.board, i, run.rules, run.rng);
    if (!detonated) return { ok: false };
    result = detonated;
  } else {
    result = hammerPlain(run, i);
  }

  absorb(run, result);
  healDeadlock(run, result.events);
  return { ok: true, result };
}

const emptyResult = (): ResolveResult => ({
  cleared: 0,
  score: 0,
  cascades: 0,
  collected: {},
  jellyCleared: 0,
  cratesBroken: 0,
  stonesBroken: 0,
  ingredientsCollected: 0,
  bossDamage: 0,
  events: [],
});

/** One direct hit on a single cell, then gravity and whatever cascade follows. */
function hammerPlain(run: LevelRun, i: number): ResolveResult {
  const { board, rules, rng } = run;
  const cell = board.cells[i];
  const struck = emptyResult();

  if (cell.stone > 0) {
    cell.stone -= 1;
    struck.events.push({ k: 'stone', idx: i, left: cell.stone });
    if (cell.stone === 0) struck.stonesBroken = 1;
  } else if (cell.crate > 0) {
    cell.crate -= 1;
    struck.events.push({ k: 'crate', idx: i, left: cell.crate });
    if (cell.crate === 0) struck.cratesBroken = 1;
  } else if (cell.color >= 0) {
    struck.events.push({ k: 'clear', idx: i, color: cell.color });
    struck.collected[cell.color] = 1;
    struck.cleared = 1;
    cell.color = -1;
    if (cell.jelly > 0) {
      cell.jelly -= 1;
      struck.jellyCleared = 1;
      struck.events.push({ k: 'jelly', idx: i, left: cell.jelly });
    }
  }

  // Let gravity, core collection and any resulting cascade run.
  const after = resolve(board, rules, rng);
  return {
    cleared: struck.cleared + after.cleared,
    score: after.score,
    cascades: after.cascades,
    collected: mergeCollected(struck.collected, after.collected),
    jellyCleared: struck.jellyCleared + after.jellyCleared,
    cratesBroken: struck.cratesBroken + after.cratesBroken,
    stonesBroken: struck.stonesBroken + after.stonesBroken,
    ingredientsCollected: struck.ingredientsCollected + after.ingredientsCollected,
    bossDamage: after.bossDamage,
    events: [...struck.events, ...after.events],
  };
}

function mergeCollected(
  a: Record<number, number>,
  z: Record<number, number>,
): Record<number, number> {
  const out: Record<number, number> = { ...a };
  for (const [color, n] of Object.entries(z)) {
    const key = Number(color);
    out[key] = (out[key] ?? 0) + n;
  }
  return out;
}

export function playShuffleBooster(run: LevelRun): MoveReport {
  if (run.status !== 'playing') return { ok: false };
  const ok = shuffle(run.board, run.rules, run.rng);
  if (!ok) return { ok: false };
  const settled = resolve(run.board, run.rules, run.rng);
  absorb(run, settled);
  healDeadlock(run, settled.events);
  return { ok: true, result: settled };
}

/**
 * Plants a rocket on the chosen tile and fires it. Refuses walls, prism cores and
 * empty cells; a rainbow is refused too, because overwriting one with a rocket is
 * a downgrade the player would not have meant.
 */
export function playRocketBooster(run: LevelRun, i: number): MoveReport {
  if (run.status !== 'playing') return { ok: false };
  const cell = run.board.cells[i];
  if (isWall(cell) || cell.ingredient || cell.color < 0) return { ok: false };

  cell.special = run.rng.next() < 0.5 ? Special.RocketH : Special.RocketV;
  // Melting the ice is part of what the booster buys — a frozen special never fires.
  cell.ice = 0;

  const result = tapSpecial(run.board, i, run.rules, run.rng);
  if (!result) return { ok: false };
  absorb(run, result);
  healDeadlock(run, result.events);
  return { ok: true, result };
}

/* ------------------------------------------------------- rewarded continue */

/** The "+5 moves" rewarded ad. Bounded so an ad can never trivialise a level. */
export function grantRewardedMoves(run: LevelRun, moves: number, maxContinues: number): boolean {
  if (run.status !== 'lost') return false;
  if (run.continuesUsed >= maxContinues) return false;
  run.continuesUsed += 1;
  run.movesLeft += moves;
  run.status = 'playing';
  healDeadlock(run);
  return true;
}

export const canContinue = (run: LevelRun, maxContinues: number): boolean =>
  run.status === 'lost' && run.continuesUsed < maxContinues;

/* -------------------------------------------------------------- ai policy */

export type Move = { kind: 'swap'; a: number; z: number } | { kind: 'tap'; i: number };

export function legalMoves(run: LevelRun): Move[] {
  const swaps = findAllValidSwaps(run.board).map(
    ([a, z]): Move => ({ kind: 'swap', a, z }),
  );
  const taps = findTappableSpecials(run.board).map((i): Move => ({ kind: 'tap', i }));
  return [...swaps, ...taps];
}

export function applyMove(run: LevelRun, move: Move): MoveReport {
  return move.kind === 'swap' ? playSwap(run, move.a, move.z) : playTap(run, move.i);
}
