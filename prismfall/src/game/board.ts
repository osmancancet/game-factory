/**
 * The pure match-3 engine.
 *
 * Zero React, zero Reanimated, zero side effects beyond the `Board` you hand in.
 * That is deliberate: `scripts/verify-levels.ts` runs this same code headlessly a
 * few hundred thousand times to prove every level's move budget is actually
 * clearable (GAME-FACTORY §5 — "fairness is math, not vibes").
 *
 * Board conventions
 * -----------------
 *   idx = row * cols + col
 *   A cell is a *static wall* if it is a hole, a crate, or part of the boss core.
 *   Static walls never fall, never match, and tiles never fall through them.
 *   Ice freezes a tile in place: it cannot be swapped, but it can still be part
 *   of a match — matching it strips one ice layer instead of removing the tile.
 */
import { createRng, mixSeed, type Rng } from '../utils/rng';
import {
  NO_COLOR,
  Special,
  type Board,
  type BoardRules,
  type Cell,
  type FxEvent,
  type LevelSpec,
  type ResolveResult,
} from './types';

/* ------------------------------------------------------------------ helpers */

/** Safety net: a resolution can strip ice without removing tiles, so bound the loop. */
const MAX_RESOLVE_ITERATIONS = 200;

export const idx = (b: Board, r: number, c: number): number => r * b.cols + c;
export const rowOf = (b: Board, i: number): number => Math.floor(i / b.cols);
export const colOf = (b: Board, i: number): number => i % b.cols;

const emptyCell = (): Cell => ({
  color: NO_COLOR,
  special: Special.None,
  ice: 0,
  jelly: 0,
  crate: 0,
  stone: 0,
  ingredient: false,
  boss: false,
  hole: false,
});

/** A static wall: holds no tile and tiles cannot fall through it. */
export const isWall = (cell: Cell): boolean =>
  cell.hole || cell.crate > 0 || cell.stone > 0 || cell.boss;

/**
 * Does the cell hold something gravity should move? A prism core is not a tile —
 * it has no colour and cannot be matched — but it falls, so `collapse` must not
 * mistake it for a gap and drop the column through it.
 */
export const hasContent = (cell: Cell): boolean =>
  cell.color !== NO_COLOR || cell.special !== Special.None || cell.ingredient;

/** Can this tile take part in a colour match? (Rainbows and cores are colourless.) */
export const isMatchable = (cell: Cell): boolean => !isWall(cell) && cell.color !== NO_COLOR;

/** Can the player pick this tile up and swap it? Cores move only by being pushed down. */
export const isSwappable = (cell: Cell): boolean =>
  !isWall(cell) &&
  !cell.ingredient &&
  cell.ice === 0 &&
  (cell.color !== NO_COLOR || cell.special !== Special.None);

/** Can the player put a finger on this cell at all? */
export const isSelectable = (cell: Cell): boolean => isSwappable(cell) || cell.ingredient;

export const areAdjacent = (b: Board, a: number, z: number): boolean => {
  const dr = Math.abs(rowOf(b, a) - rowOf(b, z));
  const dc = Math.abs(colOf(b, a) - colOf(b, z));
  return dr + dc === 1;
};

function mostCommonColor(b: Board, rng: Rng): number {
  const counts = new Array<number>(b.colors).fill(0);
  for (const cell of b.cells) {
    if (isMatchable(cell)) counts[cell.color] += 1;
  }
  let best = -1;
  let bestCount = -1;
  for (let c = 0; c < b.colors; c += 1) {
    if (counts[c] > bestCount) {
      bestCount = counts[c];
      best = c;
    }
  }
  return bestCount > 0 ? best : rng.int(b.colors);
}

/* ------------------------------------------------------------- match finding */

interface MatchGroup {
  cells: number[];
  color: number;
  maxRun: number;
  /** true when the group spans >=3 horizontally AND >=3 vertically (an L or T) */
  isCorner: boolean;
  /** where a special should spawn if this group earns one */
  pivot: number;
}

/** Collects every horizontal/vertical run of >=3, then unions overlapping runs. */
function findMatchGroups(b: Board): MatchGroup[] {
  interface Run {
    cells: number[];
    horizontal: boolean;
  }
  const runs: Run[] = [];

  for (let r = 0; r < b.rows; r += 1) {
    let start = 0;
    while (start < b.cols) {
      const first = b.cells[idx(b, r, start)];
      if (!isMatchable(first)) {
        start += 1;
        continue;
      }
      let end = start + 1;
      while (end < b.cols) {
        const cell = b.cells[idx(b, r, end)];
        if (!isMatchable(cell) || cell.color !== first.color) break;
        end += 1;
      }
      if (end - start >= 3) {
        const cells: number[] = [];
        for (let c = start; c < end; c += 1) cells.push(idx(b, r, c));
        runs.push({ cells, horizontal: true });
      }
      start = end;
    }
  }

  for (let c = 0; c < b.cols; c += 1) {
    let start = 0;
    while (start < b.rows) {
      const first = b.cells[idx(b, start, c)];
      if (!isMatchable(first)) {
        start += 1;
        continue;
      }
      let end = start + 1;
      while (end < b.rows) {
        const cell = b.cells[idx(b, end, c)];
        if (!isMatchable(cell) || cell.color !== first.color) break;
        end += 1;
      }
      if (end - start >= 3) {
        const cells: number[] = [];
        for (let r = start; r < end; r += 1) cells.push(idx(b, r, c));
        runs.push({ cells, horizontal: false });
      }
      start = end;
    }
  }

  if (runs.length === 0) return [];

  // Union-find over runs that share a cell.
  const parent = runs.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    while (parent[i] !== root) {
      const next = parent[i];
      parent[i] = root;
      i = next;
    }
    return root;
  };
  const owner = new Map<number, number>();
  runs.forEach((run, i) => {
    for (const cell of run.cells) {
      const seen = owner.get(cell);
      if (seen === undefined) owner.set(cell, i);
      else parent[find(i)] = find(seen);
    }
  });

  const byRoot = new Map<number, Run[]>();
  runs.forEach((run, i) => {
    const root = find(i);
    const list = byRoot.get(root);
    if (list) list.push(run);
    else byRoot.set(root, [run]);
  });

  const groups: MatchGroup[] = [];
  for (const groupRuns of byRoot.values()) {
    const cells = [...new Set(groupRuns.flatMap((run) => run.cells))];
    const maxH = Math.max(0, ...groupRuns.filter((r) => r.horizontal).map((r) => r.cells.length));
    const maxV = Math.max(0, ...groupRuns.filter((r) => !r.horizontal).map((r) => r.cells.length));
    const isCorner = maxH >= 3 && maxV >= 3;

    // Pivot: the crossing cell of an L/T, else the middle of the longest run.
    let pivot = cells[0];
    if (isCorner) {
      const counts = new Map<number, number>();
      for (const run of groupRuns) {
        for (const cell of run.cells) counts.set(cell, (counts.get(cell) ?? 0) + 1);
      }
      for (const [cell, n] of counts) {
        if (n > 1) {
          pivot = cell;
          break;
        }
      }
    } else {
      const longest = groupRuns.reduce((a, z) => (z.cells.length > a.cells.length ? z : a));
      pivot = longest.cells[Math.floor(longest.cells.length / 2)];
    }

    groups.push({
      cells,
      color: b.cells[cells[0]].color,
      maxRun: Math.max(maxH, maxV),
      isCorner,
      pivot,
    });
  }
  return groups;
}

export function hasAnyMatch(b: Board): boolean {
  return findMatchGroups(b).length > 0;
}

/**
 * Is the tile at `i` part of a run of >=3? Only looks along the two lines
 * through `i`, which is all that's needed after a swap: a newly formed match
 * must contain one of the two swapped cells. Called on the order of 10^8 times
 * by the level verifier, so it never scans the whole board.
 */
function makesMatchAt(b: Board, i: number): boolean {
  const cell = b.cells[i];
  if (!isMatchable(cell)) return false;
  const color = cell.color;
  const r = rowOf(b, i);
  const c = colOf(b, i);

  let run = 1;
  for (let cc = c - 1; cc >= 0; cc -= 1) {
    const n = b.cells[idx(b, r, cc)];
    if (!isMatchable(n) || n.color !== color) break;
    run += 1;
  }
  for (let cc = c + 1; cc < b.cols; cc += 1) {
    const n = b.cells[idx(b, r, cc)];
    if (!isMatchable(n) || n.color !== color) break;
    run += 1;
  }
  if (run >= 3) return true;

  run = 1;
  for (let rr = r - 1; rr >= 0; rr -= 1) {
    const n = b.cells[idx(b, rr, c)];
    if (!isMatchable(n) || n.color !== color) break;
    run += 1;
  }
  for (let rr = r + 1; rr < b.rows; rr += 1) {
    const n = b.cells[idx(b, rr, c)];
    if (!isMatchable(n) || n.color !== color) break;
    run += 1;
  }
  return run >= 3;
}

/** Which special (if any) a group earns, given the longest run and its shape. */
function specialFor(group: MatchGroup, horizontalRun: boolean): Special {
  if (group.maxRun >= 5) return Special.Rainbow;
  if (group.isCorner) return Special.Bomb;
  if (group.maxRun === 4) return horizontalRun ? Special.RocketH : Special.RocketV;
  return Special.None;
}

function groupIsHorizontal(b: Board, group: MatchGroup): boolean {
  const row = rowOf(b, group.cells[0]);
  return group.cells.every((cell) => rowOf(b, cell) === row);
}

/* ------------------------------------------------------- clearing & blasting */

interface ClearContext {
  rules: BoardRules;
  rng: Rng;
  events: FxEvent[];
  collected: Record<number, number>;
  jellyCleared: number;
  cratesBroken: number;
  stonesBroken: number;
  ingredientsCollected: number;
  bossDamage: number;
  removed: number;
}

function newContext(rules: BoardRules, rng: Rng): ClearContext {
  return {
    rules,
    rng,
    events: [],
    collected: {},
    jellyCleared: 0,
    cratesBroken: 0,
    stonesBroken: 0,
    ingredientsCollected: 0,
    bossDamage: 0,
    removed: 0,
  };
}

/**
 * A blocker holds no tile, so the cell it vacates must be empty. `createBoard`
 * already deals no colour into a wall — this keeps that true no matter what puts
 * a blocker on the board, rather than letting a broken crate reveal a gem that
 * was never there. A phantom tile like that silently blocks a falling prism core.
 */
function clearBlockerRemains(cell: Cell): void {
  cell.color = NO_COLOR;
  cell.special = Special.None;
}

function bossAdjacency(b: Board): Set<number> {
  const adj = new Set<number>();
  for (let i = 0; i < b.cells.length; i += 1) {
    if (!b.cells[i].boss) continue;
    const r = rowOf(b, i);
    const c = colOf(b, i);
    const around: Array<[number, number]> = [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ];
    for (const [nr, nc] of around) {
      if (nr < 0 || nr >= b.rows || nc < 0 || nc >= b.cols) continue;
      const n = idx(b, nr, nc);
      if (!b.cells[n].boss) adj.add(n);
    }
  }
  return adj;
}

/** Cells a special covers when it detonates. */
function blastCells(b: Board, i: number, special: Special, rules: BoardRules, rng: Rng): number[] {
  const r = rowOf(b, i);
  const c = colOf(b, i);
  const out: number[] = [];

  switch (special) {
    case Special.RocketH:
      for (let cc = 0; cc < b.cols; cc += 1) out.push(idx(b, r, cc));
      break;
    case Special.RocketV:
      for (let rr = 0; rr < b.rows; rr += 1) out.push(idx(b, rr, c));
      break;
    case Special.Bomb: {
      const rad = rules.bombRadius;
      for (let rr = r - rad; rr <= r + rad; rr += 1) {
        for (let cc = c - rad; cc <= c + rad; cc += 1) {
          if (rr < 0 || rr >= b.rows || cc < 0 || cc >= b.cols) continue;
          out.push(idx(b, rr, cc));
        }
      }
      break;
    }
    case Special.Rainbow: {
      const target = mostCommonColor(b, rng);
      for (let k = 0; k < b.cells.length; k += 1) {
        if (isMatchable(b.cells[k]) && b.cells[k].color === target) out.push(k);
      }
      out.push(i);
      break;
    }
    case Special.None:
      break;
  }
  return out;
}

/**
 * Removes a set of cells, cascading through any specials caught in the blast.
 * Ice absorbs a hit instead of the tile; crates absorb a hit and never hold tiles.
 *
 * `spent` lists specials whose effect a caller has already applied by hand (the
 * combos do this). They are removed like any other tile — jelly and all — but
 * they do not fire a second time. Zeroing their `special` instead would be a
 * trap: a rainbow is colourless, so a rainbow with no special reads as an empty
 * cell and gets skipped, silently leaving the jelly under it uncleared.
 */
function clearCells(
  b: Board,
  seeds: Iterable<number>,
  ctx: ClearContext,
  spent: Iterable<number> = [],
): void {
  const { rules, rng } = ctx;
  const toRemove = new Set<number>(seeds);
  const detonated = new Set<number>(spent);
  const queue: number[] = [];

  /** Cells a special's blast physically landed on. Obsidian only yields to these. */
  const blasted = new Set<number>();

  /**
   * A frozen special does not fire. Ice locks the tile, and a special that fired
   * from under the ice would blast the board *and* stay on it — the ice branch of
   * the removal loop below strips a layer and leaves the special standing.
   * Breaking the ice first is the whole point of freezing it.
   */
  const canDetonate = (i: number): boolean =>
    b.cells[i].special !== Special.None && b.cells[i].ice === 0 && !detonated.has(i);

  // Any special caught in the initial set detonates too.
  for (const i of toRemove) {
    if (canDetonate(i)) {
      detonated.add(i);
      queue.push(i);
    }
  }

  let bossBlastHits = 0;

  while (queue.length > 0) {
    const i = queue.pop() as number;
    const special = b.cells[i].special;
    if (special === Special.None) continue;
    ctx.events.push({ k: 'blast', idx: i, special });

    for (const target of blastCells(b, i, special, rules, rng)) {
      const cell = b.cells[target];
      if (cell.hole) continue;
      if (cell.boss) {
        bossBlastHits += 1;
        continue;
      }
      blasted.add(target);
      if (!toRemove.has(target)) toRemove.add(target);
      if (canDetonate(target)) {
        detonated.add(target);
        queue.push(target);
      }
    }
  }

  // Apply the removal, honouring cores, obsidian, crates and ice.
  const actuallyRemoved: number[] = [];
  for (const i of toRemove) {
    const cell = b.cells[i];
    if (cell.hole || cell.boss) continue;

    // A prism core rides out everything. It only leaves via the bottom row.
    if (cell.ingredient) continue;

    // Obsidian ignores the match that happened beside it; only a blast chips it.
    if (cell.stone > 0) {
      if (!blasted.has(i)) continue;
      cell.stone -= 1;
      ctx.events.push({ k: 'stone', idx: i, left: cell.stone });
      if (cell.stone === 0) {
        ctx.stonesBroken += 1;
        clearBlockerRemains(cell);
      }
      continue;
    }

    if (cell.crate > 0) {
      cell.crate -= 1;
      ctx.events.push({ k: 'crate', idx: i, left: cell.crate });
      if (cell.crate === 0) {
        ctx.cratesBroken += 1;
        clearBlockerRemains(cell);
      }
      continue;
    }
    if (cell.ice > 0) {
      cell.ice -= 1;
      ctx.events.push({ k: 'ice', idx: i, left: cell.ice });
      continue;
    }
    if (cell.color === NO_COLOR && cell.special === Special.None) continue;

    if (cell.color !== NO_COLOR) {
      ctx.collected[cell.color] = (ctx.collected[cell.color] ?? 0) + 1;
    }
    ctx.events.push({ k: 'clear', idx: i, color: cell.color });
    cell.color = NO_COLOR;
    cell.special = Special.None;
    ctx.removed += 1;
    actuallyRemoved.push(i);

    if (cell.jelly > 0) {
      cell.jelly -= 1;
      ctx.jellyCleared += 1;
      ctx.events.push({ k: 'jelly', idx: i, left: cell.jelly });
    }
  }

  // Crates also crack when a tile next to them is removed.
  const crateNeighbours = new Set<number>();
  for (const i of actuallyRemoved) {
    const r = rowOf(b, i);
    const c = colOf(b, i);
    for (const [nr, nc] of [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1],
    ] as Array<[number, number]>) {
      if (nr < 0 || nr >= b.rows || nc < 0 || nc >= b.cols) continue;
      const n = idx(b, nr, nc);
      if (b.cells[n].crate > 0 && !toRemove.has(n)) crateNeighbours.add(n);
    }
  }
  for (const n of crateNeighbours) {
    const cell = b.cells[n];
    cell.crate -= 1;
    ctx.events.push({ k: 'crate', idx: n, left: cell.crate });
    if (cell.crate === 0) ctx.cratesBroken += 1;
  }

  // Boss damage: adjacency hits + direct blast hits, capped per resolution step.
  if (b.bossMaxHp > 0 && b.bossHp > 0) {
    const adj = bossAdjacency(b);
    let dmg = actuallyRemoved.filter((i) => adj.has(i)).length;
    dmg += bossBlastHits * rules.bossBlastDamage;
    dmg = Math.min(dmg, rules.bossDamageCapPerStep);
    if (dmg > 0) {
      b.bossHp = Math.max(0, b.bossHp - dmg);
      ctx.bossDamage += dmg;
      ctx.events.push({ k: 'boss', dmg, hpLeft: b.bossHp });
    }
  }
}

/* ----------------------------------------------------------- gravity & refill */

/**
 * Tiles fall down each column, but never through a static wall. A column is
 * therefore a series of independent segments separated by walls; each segment
 * compacts downward and refills from its own top.
 */
function collapse(b: Board, rng: Rng, events: FxEvent[]): void {
  for (let c = 0; c < b.cols; c += 1) {
    let segmentBottom = b.rows - 1;

    while (segmentBottom >= 0) {
      if (isWall(b.cells[idx(b, segmentBottom, c)])) {
        segmentBottom -= 1;
        continue;
      }
      // Find the top of this wall-free segment.
      let segmentTop = segmentBottom;
      while (segmentTop - 1 >= 0 && !isWall(b.cells[idx(b, segmentTop - 1, c)])) segmentTop -= 1;

      // Compact downward.
      let write = segmentBottom;
      for (let read = segmentBottom; read >= segmentTop; read -= 1) {
        const from = idx(b, read, c);
        const cell = b.cells[from];
        if (!hasContent(cell)) continue;
        if (read !== write) {
          const to = idx(b, write, c);
          const dest = b.cells[to];
          dest.color = cell.color;
          dest.special = cell.special;
          dest.ice = cell.ice;
          dest.ingredient = cell.ingredient;
          cell.color = NO_COLOR;
          cell.special = Special.None;
          cell.ice = 0;
          cell.ingredient = false;
          events.push({ k: 'fall', from, to });
        }
        write -= 1;
      }

      // Refill the gap at the top of the segment. Cores never respawn: a level
      // ships with exactly as many as its goal asks for.
      for (let r = write; r >= segmentTop; r -= 1) {
        const i = idx(b, r, c);
        const cell = b.cells[i];
        cell.color = rng.int(b.colors);
        cell.special = Special.None;
        cell.ice = 0;
        cell.ingredient = false;
        events.push({ k: 'spawn', idx: i, color: cell.color });
      }

      segmentBottom = segmentTop - 1;
    }
  }
}

/** Cores that have reached the bottom row leave the board. */
function collectIngredients(b: Board, ctx: ClearContext): number {
  let collected = 0;
  const bottom = b.rows - 1;
  for (let c = 0; c < b.cols; c += 1) {
    const i = idx(b, bottom, c);
    const cell = b.cells[i];
    if (!cell.ingredient) continue;
    cell.ingredient = false;
    cell.color = NO_COLOR;
    cell.special = Special.None;
    collected += 1;
    ctx.events.push({ k: 'collect', idx: i });
  }
  ctx.ingredientsCollected += collected;
  return collected;
}

/**
 * Gravity, refill, and core collection, run to a fixed point.
 *
 * Collecting a core leaves a hole in the bottom row, which lets the column above
 * fall again — possibly delivering the next core. One pass is not enough.
 */
function settle(b: Board, rng: Rng, ctx: ClearContext): void {
  for (;;) {
    collapse(b, rng, ctx.events);
    if (collectIngredients(b, ctx) === 0) break;
  }
}

/* ---------------------------------------------------------------- resolution */

/** Runs match -> clear -> gravity -> refill until the board is stable. */
export function resolve(b: Board, rules: BoardRules, rng: Rng, swappedAt?: number): ResolveResult {
  const ctx = newContext(rules, rng);
  let cascades = 0;
  let score = 0;
  let iterations = 0;

  for (;;) {
    // A step can legitimately remove nothing (a match that only strips ice), so
    // the loop is bounded by an iteration guard rather than by "removed > 0".
    iterations += 1;
    if (iterations > MAX_RESOLVE_ITERATIONS) break;

    const groups = findMatchGroups(b);
    if (groups.length === 0) break;

    const before = ctx.removed;
    const spawns: Array<{ at: number; special: Special; color: number }> = [];

    for (const group of groups) {
      const special = specialFor(group, groupIsHorizontal(b, group));
      if (special === Special.None) continue;

      // Prefer spawning under the player's finger when they caused this group.
      const preferred =
        swappedAt !== undefined && cascades === 0 && group.cells.includes(swappedAt)
          ? swappedAt
          : group.pivot;

      // Never forge a special into a frozen tile: that would quietly melt the ice
      // for free and hand the player a special the level meant to lock away. Fall
      // back to any thawed cell in the group; if the whole group is frozen, the
      // match just strips ice and earns nothing.
      const at =
        b.cells[preferred].ice === 0
          ? preferred
          : (group.cells.find((i) => b.cells[i].ice === 0) ?? -1);
      if (at < 0) continue;

      spawns.push({ at, special, color: special === Special.Rainbow ? NO_COLOR : group.color });
    }

    const spawnCells = new Set(spawns.map((s) => s.at));
    const seeds = groups.flatMap((g) => g.cells).filter((i) => !spawnCells.has(i));
    clearCells(b, seeds, ctx);

    for (const spawn of spawns) {
      const cell = b.cells[spawn.at];
      // A spawn cell can be wiped out by another group's blast in the same step.
      if (isWall(cell) || cell.ingredient) continue;
      cell.color = spawn.color;
      cell.special = spawn.special;
      ctx.events.push({ k: 'special', idx: spawn.at, special: spawn.special });
    }

    const removedThisStep = ctx.removed - before;
    if (removedThisStep > 0) {
      const mult =
        rules.cascadeMultipliers[Math.min(cascades, rules.cascadeMultipliers.length - 1)] ?? 1;
      score += removedThisStep * rules.scorePerTile * mult;
      cascades += 1;
    }

    settle(b, rng, ctx);
  }

  return {
    cleared: ctx.removed,
    score: Math.round(score),
    cascades,
    collected: ctx.collected,
    jellyCleared: ctx.jellyCleared,
    cratesBroken: ctx.cratesBroken,
    stonesBroken: ctx.stonesBroken,
    ingredientsCollected: ctx.ingredientsCollected,
    bossDamage: ctx.bossDamage,
    events: ctx.events,
  };
}

/* ---------------------------------------------------------- special combos */

/** Swapping two specials produces an effect bigger than either alone. */
function applyCombo(b: Board, a: number, z: number, rules: BoardRules, rng: Rng, ctx: ClearContext): void {
  const sa = b.cells[a].special;
  const sz = b.cells[z].special;
  const isRocket = (s: Special) => s === Special.RocketH || s === Special.RocketV;

  if (sa === Special.Rainbow && sz === Special.Rainbow) {
    const all: number[] = [];
    for (let i = 0; i < b.cells.length; i += 1) if (!isWall(b.cells[i])) all.push(i);
    clearCells(b, all, ctx, [a, z]);
    return;
  }

  if (sa === Special.Rainbow || sz === Special.Rainbow) {
    const rainbowAt = sa === Special.Rainbow ? a : z;
    const otherAt = sa === Special.Rainbow ? z : a;
    const other = b.cells[otherAt];
    const otherSpecial = other.special;

    if (otherSpecial === Special.None) {
      // Classic rainbow: wipe every tile of the swapped colour.
      const target = other.color;
      const cells: number[] = [rainbowAt];
      for (let i = 0; i < b.cells.length; i += 1) {
        if (isMatchable(b.cells[i]) && b.cells[i].color === target) cells.push(i);
      }
      clearCells(b, cells, ctx, [rainbowAt]);
      return;
    }

    // Rainbow + special: convert every tile of that colour into the special, then fire.
    // Frozen tiles are skipped — a special written under the ice could never fire.
    const target = other.color;
    const converted: number[] = [];
    for (let i = 0; i < b.cells.length; i += 1) {
      const cell = b.cells[i];
      if (i === rainbowAt || cell.ice > 0) continue;
      if (isMatchable(cell) && cell.color === target) {
        cell.special =
          otherSpecial === Special.Bomb
            ? Special.Bomb
            : rng.next() < 0.5
              ? Special.RocketH
              : Special.RocketV;
        converted.push(i);
        ctx.events.push({ k: 'special', idx: i, special: cell.special });
      }
    }
    clearCells(b, [rainbowAt, ...converted], ctx, [rainbowAt]);
    return;
  }

  if (isRocket(sa) && isRocket(sz)) {
    // Cross blast: full row + full column through the swap point.
    b.cells[a].special = Special.RocketH;
    b.cells[z].special = Special.RocketV;
    clearCells(b, [a, z], ctx);
    return;
  }

  if ((isRocket(sa) && sz === Special.Bomb) || (sa === Special.Bomb && isRocket(sz))) {
    // Three rows + three columns through the swap point.
    const centre = sa === Special.Bomb ? a : z;
    const r = rowOf(b, centre);
    const c = colOf(b, centre);
    const cells: number[] = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      const rr = r + dr;
      if (rr < 0 || rr >= b.rows) continue;
      for (let cc = 0; cc < b.cols; cc += 1) cells.push(idx(b, rr, cc));
    }
    for (let dc = -1; dc <= 1; dc += 1) {
      const cc = c + dc;
      if (cc < 0 || cc >= b.cols) continue;
      for (let rr = 0; rr < b.rows; rr += 1) cells.push(idx(b, rr, cc));
    }
    b.cells[a].special = Special.None;
    b.cells[z].special = Special.None;
    clearCells(b, cells, ctx);
    return;
  }

  if (sa === Special.Bomb && sz === Special.Bomb) {
    b.cells[a].special = Special.None;
    b.cells[z].special = Special.Bomb;
    const bigger: BoardRules = { ...rules, bombRadius: rules.bombRadius + 1 };
    const wide = newContext(bigger, rng);
    clearCells(b, [z], wide);
    mergeContext(ctx, wide);
  }
}

function mergeContext(into: ClearContext, from: ClearContext): void {
  into.events.push(...from.events);
  into.jellyCleared += from.jellyCleared;
  into.cratesBroken += from.cratesBroken;
  into.stonesBroken += from.stonesBroken;
  into.ingredientsCollected += from.ingredientsCollected;
  into.bossDamage += from.bossDamage;
  into.removed += from.removed;
  for (const [color, n] of Object.entries(from.collected)) {
    const key = Number(color);
    into.collected[key] = (into.collected[key] ?? 0) + n;
  }
}

/* -------------------------------------------------------------- player moves */

/** True when swapping these two cells would produce at least one match. */
export function swapMakesMatch(b: Board, a: number, z: number): boolean {
  const ca = b.cells[a];
  const cz = b.cells[z];
  const colorA = ca.color;
  const colorZ = cz.color;
  ca.color = colorZ;
  cz.color = colorA;
  const ok = makesMatchAt(b, a) || makesMatchAt(b, z);
  ca.color = colorA;
  cz.color = colorZ;
  return ok;
}

export type MoveOutcome =
  | { kind: 'invalid' }
  | { kind: 'combo'; result: ResolveResult }
  | { kind: 'match'; result: ResolveResult }
  /** a prism core was pushed one row down */
  | { kind: 'core'; result: ResolveResult };

/** Moves a tile (or a core) from one cell to another. Jelly and blockers stay put. */
function swapContents(b: Board, a: number, z: number): void {
  const ca = b.cells[a];
  const cz = b.cells[z];
  const color = ca.color;
  const special = ca.special;
  const ice = ca.ice;
  const ingredient = ca.ingredient;
  ca.color = cz.color;
  ca.special = cz.special;
  ca.ice = cz.ice;
  ca.ingredient = cz.ingredient;
  cz.color = color;
  cz.special = special;
  cz.ice = ice;
  cz.ingredient = ingredient;
}

/**
 * Can this core be nudged into the cell below it?
 *
 * Cores block vertical matches in their own column, which means a core sitting
 * one row above the floor can *only* be freed by a horizontal match in the very
 * bottom row. Measured, that turns the last step of every drop level into a coin
 * flip — the reference bot cleared world-5 drop levels 6% of the time even when
 * shown every legal move. Letting the player push a core down costs a move and
 * gives them the agency the mechanic was missing.
 */
export function canPushCore(b: Board, coreAt: number, target: number): boolean {
  const core = b.cells[coreAt];
  if (!core.ingredient) return false;
  if (rowOf(b, target) !== rowOf(b, coreAt) + 1) return false;
  if (colOf(b, target) !== colOf(b, coreAt)) return false;
  const below = b.cells[target];
  return !isWall(below) && !below.ingredient && below.ice === 0 && hasContent(below);
}

/** Attempts a swap. Returns `invalid` (and leaves the board untouched) if it does nothing. */
export function trySwap(b: Board, a: number, z: number, rules: BoardRules, rng: Rng): MoveOutcome {
  if (a === z || !areAdjacent(b, a, z)) return { kind: 'invalid' };
  const ca = b.cells[a];
  const cz = b.cells[z];

  // A prism core takes part in exactly one move: being pushed straight down.
  if (ca.ingredient || cz.ingredient) {
    const coreAt = ca.ingredient ? a : z;
    const target = coreAt === a ? z : a;
    if (!canPushCore(b, coreAt, target)) return { kind: 'invalid' };

    swapContents(b, coreAt, target);
    const ctx = newContext(rules, rng);
    // The core may now be on the floor, and the tile it displaced may have made
    // a match on the way up.
    settle(b, rng, ctx);
    const after = resolve(b, rules, rng);
    return { kind: 'core', result: mergeResults(finishContext(ctx, rules), after) };
  }

  if (!isSwappable(ca) || !isSwappable(cz)) return { kind: 'invalid' };

  // Two specials: always legal, always spectacular.
  if (ca.special !== Special.None && cz.special !== Special.None) {
    const ctx = newContext(rules, rng);
    applyCombo(b, a, z, rules, rng, ctx);
    settle(b, rng, ctx);
    const after = resolve(b, rules, rng);
    const result = mergeResults(finishContext(ctx, rules), after);
    return { kind: 'combo', result };
  }

  // A rainbow swapped onto a plain tile wipes that colour.
  if (ca.special === Special.Rainbow || cz.special === Special.Rainbow) {
    const other = ca.special === Special.Rainbow ? cz : ca;
    if (other.color === NO_COLOR) return { kind: 'invalid' };
    const ctx = newContext(rules, rng);
    applyCombo(b, a, z, rules, rng, ctx);
    settle(b, rng, ctx);
    const after = resolve(b, rules, rng);
    return { kind: 'combo', result: mergeResults(finishContext(ctx, rules), after) };
  }

  const colorA = ca.color;
  const colorZ = cz.color;
  const specialA = ca.special;
  const specialZ = cz.special;
  ca.color = colorZ;
  ca.special = specialZ;
  cz.color = colorA;
  cz.special = specialA;

  if (!makesMatchAt(b, a) && !makesMatchAt(b, z)) {
    ca.color = colorA;
    ca.special = specialA;
    cz.color = colorZ;
    cz.special = specialZ;
    return { kind: 'invalid' };
  }

  return { kind: 'match', result: resolve(b, rules, rng, z) };
}

/** Taps a special to detonate it in place. */
export function tapSpecial(b: Board, i: number, rules: BoardRules, rng: Rng): ResolveResult | null {
  const cell = b.cells[i];
  if (cell.special === Special.None || cell.ice > 0) return null;
  const ctx = newContext(rules, rng);
  clearCells(b, [i], ctx);
  settle(b, rng, ctx);
  const after = resolve(b, rules, rng);
  return mergeResults(finishContext(ctx, rules), after);
}

function finishContext(ctx: ClearContext, rules: BoardRules): ResolveResult {
  return {
    cleared: ctx.removed,
    score: Math.round(ctx.removed * rules.scorePerTile * (rules.cascadeMultipliers[0] ?? 1)),
    cascades: 1,
    collected: ctx.collected,
    jellyCleared: ctx.jellyCleared,
    cratesBroken: ctx.cratesBroken,
    stonesBroken: ctx.stonesBroken,
    ingredientsCollected: ctx.ingredientsCollected,
    bossDamage: ctx.bossDamage,
    events: ctx.events,
  };
}

function mergeResults(a: ResolveResult, z: ResolveResult): ResolveResult {
  const collected: Record<number, number> = { ...a.collected };
  for (const [color, n] of Object.entries(z.collected)) {
    const key = Number(color);
    collected[key] = (collected[key] ?? 0) + n;
  }
  return {
    cleared: a.cleared + z.cleared,
    score: a.score + z.score,
    cascades: a.cascades + z.cascades,
    collected,
    jellyCleared: a.jellyCleared + z.jellyCleared,
    cratesBroken: a.cratesBroken + z.cratesBroken,
    stonesBroken: a.stonesBroken + z.stonesBroken,
    ingredientsCollected: a.ingredientsCollected + z.ingredientsCollected,
    bossDamage: a.bossDamage + z.bossDamage,
    events: [...a.events, ...z.events],
  };
}

/* ------------------------------------------------------- deadlock & shuffling */

export function findAllValidSwaps(b: Board): Array<[number, number]> {
  const moves: Array<[number, number]> = [];
  for (let r = 0; r < b.rows; r += 1) {
    for (let c = 0; c < b.cols; c += 1) {
      const i = idx(b, r, c);

      // Pushing a core down is always legal; it needs no match.
      if (b.cells[i].ingredient) {
        if (r + 1 < b.rows) {
          const below = idx(b, r + 1, c);
          if (canPushCore(b, i, below)) moves.push([i, below]);
        }
        continue;
      }

      if (!isSwappable(b.cells[i])) continue;
      for (const [nr, nc] of [
        [r, c + 1],
        [r + 1, c],
      ] as Array<[number, number]>) {
        if (nr >= b.rows || nc >= b.cols) continue;
        const n = idx(b, nr, nc);
        if (b.cells[n].ingredient) continue; // a core is never dragged upward
        if (!isSwappable(b.cells[n])) continue;
        const bothSpecial = b.cells[i].special !== Special.None && b.cells[n].special !== Special.None;
        const rainbowSwap =
          (b.cells[i].special === Special.Rainbow && b.cells[n].color !== NO_COLOR) ||
          (b.cells[n].special === Special.Rainbow && b.cells[i].color !== NO_COLOR);
        if (bothSpecial || rainbowSwap || swapMakesMatch(b, i, n)) moves.push([i, n]);
      }
    }
  }
  return moves;
}

export function findTappableSpecials(b: Board): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.cells.length; i += 1) {
    const cell = b.cells[i];
    if (cell.special !== Special.None && cell.ice === 0) out.push(i);
  }
  return out;
}

export const hasAnyMove = (b: Board): boolean =>
  findTappableSpecials(b).length > 0 || findAllValidSwaps(b).length > 0;

/** Re-deals the movable tiles until the board has a move and no free matches. */
export function shuffle(b: Board, rules: BoardRules, rng: Rng): boolean {
  const movable: number[] = [];
  for (let i = 0; i < b.cells.length; i += 1) {
    if (!isWall(b.cells[i]) && b.cells[i].ice === 0 && b.cells[i].color !== NO_COLOR) movable.push(i);
  }
  if (movable.length < 3) return false;

  for (let attempt = 0; attempt < rules.maxShuffleAttempts; attempt += 1) {
    for (let i = movable.length - 1; i > 0; i -= 1) {
      const j = rng.int(i + 1);
      const a = b.cells[movable[i]];
      const z = b.cells[movable[j]];
      const color = a.color;
      const special = a.special;
      a.color = z.color;
      a.special = z.special;
      z.color = color;
      z.special = special;
    }
    if (!hasAnyMatch(b) && hasAnyMove(b)) return true;
  }
  return false;
}

/* ------------------------------------------------------------ board creation */

/**
 * Lays out walls, jelly, ice and the boss core, then deals a match-free board.
 *
 * Two independent seeds, on purpose:
 *   `layoutSeed` places the obstacles. It depends only on the level id, so a
 *   level's silhouette is identical on every device and on every retry — which
 *   is what makes the offline calibration of "clear all jelly" meaningful.
 *   `dealSeed` deals the tile colours, and varies per attempt so a retry is a
 *   fresh puzzle rather than a memorisation exercise.
 */
export function createBoard(
  spec: LevelSpec,
  rules: BoardRules,
  layoutSeed: number,
  dealSeed: number,
): Board {
  const layoutRng = createRng(layoutSeed);
  const rng = createRng(dealSeed);
  const cells: Cell[] = Array.from({ length: spec.cols * spec.rows }, emptyCell);
  const b: Board = {
    cols: spec.cols,
    rows: spec.rows,
    colors: spec.colors,
    cells,
    bossHp: 0,
    bossMaxHp: 0,
  };

  // Free cells, drawn in a stable order so the layout is reproducible.
  const all = Array.from({ length: cells.length }, (_, i) => i);

  if (spec.layout.boss) {
    // A 2x2 core, centred horizontally, parked two rows from the top.
    const r0 = 1;
    const c0 = Math.floor((spec.cols - 2) / 2);
    for (const [dr, dc] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ] as Array<[number, number]>) {
      cells[idx(b, r0 + dr, c0 + dc)].boss = true;
    }
    const bossGoal = spec.goals.find((g) => g.type === 'boss');
    b.bossMaxHp = bossGoal ? bossGoal.target : 0;
    b.bossHp = b.bossMaxHp;
  }

  const freeFor = (): number[] => all.filter((i) => !cells[i].boss && !cells[i].hole && cells[i].crate === 0);

  // Holes bite into the corners so the silhouette varies between levels.
  const holePool = freeFor().filter((i) => {
    const r = rowOf(b, i);
    const c = colOf(b, i);
    return (r < 2 || r >= b.rows - 2) && (c < 2 || c >= b.cols - 2);
  });
  for (let n = 0; n < spec.layout.holes && holePool.length > 0; n += 1) {
    const pickAt = layoutRng.int(holePool.length);
    cells[holePool[pickAt]].hole = true;
    holePool.splice(pickAt, 1);
  }

  // Crates and obsidian cluster in the middle band; they are the level's structure.
  // The bottom two rows stay clear so a prism core always has a way out.
  const blockerPool = freeFor().filter((i) => {
    const r = rowOf(b, i);
    return r >= 2 && r < b.rows - 2;
  });
  for (let n = 0; n < spec.layout.crates && blockerPool.length > 0; n += 1) {
    const pickAt = layoutRng.int(blockerPool.length);
    cells[blockerPool[pickAt]].crate = spec.layout.crateHp;
    blockerPool.splice(pickAt, 1);
  }
  for (let n = 0; n < spec.layout.stones && blockerPool.length > 0; n += 1) {
    const pickAt = layoutRng.int(blockerPool.length);
    cells[blockerPool[pickAt]].stone = spec.layout.stoneHp;
    blockerPool.splice(pickAt, 1);
  }

  // Prism cores start high, one per column, so they never stack and always have
  // a column to fall down. `settle()` collects them at the bottom row.
  if (spec.layout.ingredients > 0) {
    const columns: number[] = [];
    for (let c = 0; c < b.cols; c += 1) {
      const top = idx(b, 0, c);
      if (!isWall(cells[top]) && !cells[top].boss) columns.push(c);
    }
    for (let n = 0; n < spec.layout.ingredients && columns.length > 0; n += 1) {
      const pickAt = layoutRng.int(columns.length);
      const c = columns[pickAt];
      columns.splice(pickAt, 1);
      const cell = cells[idx(b, 0, c)];
      cell.ingredient = true;
      cell.color = NO_COLOR;
      cell.ice = 0;
    }
  }

  // Jelly fills from the bottom up, so it is always reachable. `jellyPlacementOrder`
  // mirrors this exactly — the calibrator depends on the two agreeing.
  const jellyPool = jellyPlacementOrder(b);
  for (let n = 0; n < spec.layout.jelly && n < jellyPool.length; n += 1) {
    cells[jellyPool[n]].jelly = 1;
  }

  // Ice sits high, so a frozen tile has to fall into reach before it can be used.
  // Never on a prism core: a frozen core cannot be pushed and would be a riddle
  // with no answer. `freeFor` only skips walls, and a core is not a wall.
  const icePool = freeFor().filter(
    (i) => !cells[i].ingredient && rowOf(b, i) < Math.ceil(b.rows / 2),
  );
  for (let n = 0; n < spec.layout.ice && icePool.length > 0; n += 1) {
    const pickAt = layoutRng.int(icePool.length);
    cells[icePool[pickAt]].ice = 1;
    icePool.splice(pickAt, 1);
  }

  // Deal colours, never creating a match on the initial board.
  // A prism core is not a wall, so it has to be skipped by name — otherwise the
  // deal paints a colour onto it and a thing that "cannot be matched" starts
  // showing up in match groups, rainbow targets and special-spawn pivots.
  for (const i of all) {
    const cell = cells[i];
    if (isWall(cell) || cell.ingredient) continue;
    const banned = new Set<number>();
    const r = rowOf(b, i);
    const c = colOf(b, i);
    if (c >= 2) {
      const a = cells[idx(b, r, c - 1)];
      const z = cells[idx(b, r, c - 2)];
      if (isMatchable(a) && isMatchable(z) && a.color === z.color) banned.add(a.color);
    }
    if (r >= 2) {
      const a = cells[idx(b, r - 1, c)];
      const z = cells[idx(b, r - 2, c)];
      if (isMatchable(a) && isMatchable(z) && a.color === z.color) banned.add(a.color);
    }
    const options: number[] = [];
    for (let k = 0; k < b.colors; k += 1) if (!banned.has(k)) options.push(k);
    cell.color = options.length > 0 ? rng.pick(options) : rng.int(b.colors);
  }

  if (!hasAnyMove(b)) shuffle(b, rules, rng);
  return b;
}

/**
 * The order jelly fills a board: a pool that grows from the bottom-centre outwards.
 *
 * Not bottom-row-first. Measured clear rates are wildly uneven across a board —
 * a bottom corner is only reached by ~34% of runs while a centre cell is ~75%,
 * because a corner can only be part of one run in each direction. Since the goal
 * is "clear *every* jelly cell", filling corners first made J=1 harder than J=10
 * in the middle. Growing from the centre keeps early jelly fair and saves the
 * stubborn corners for levels that ask for a lot of it.
 */
export function jellyPlacementOrder(b: Board): number[] {
  const free: number[] = [];
  for (let i = 0; i < b.cells.length; i += 1) {
    const cell = b.cells[i];
    if (!cell.hole && cell.crate === 0 && !cell.boss) free.push(i);
  }
  const centreCol = (b.cols - 1) / 2;
  const rank = (i: number): number => {
    const fromCentre = Math.abs(colOf(b, i) - centreCol);
    const fromBottom = b.rows - 1 - rowOf(b, i);
    return fromCentre * 2 + fromBottom;
  };
  return free.sort((a, z) => rank(a) - rank(z) || a - z);
}

/** Obstacle layout depends on the level alone — same silhouette every attempt. */
export const layoutSeed = (levelId: number): number => mixSeed(levelId, 0x1a7c0);

/** Tile colours depend on the attempt — a retry is a fresh puzzle. */
export const dealSeed = (levelId: number, attempt: number): number => mixSeed(levelId, attempt + 1);

/** Deep copy — the verifier plays thousands of throwaway boards. */
export function cloneBoard(b: Board): Board {
  return {
    cols: b.cols,
    rows: b.rows,
    colors: b.colors,
    bossHp: b.bossHp,
    bossMaxHp: b.bossMaxHp,
    cells: b.cells.map((cell) => ({ ...cell })),
  };
}
