/**
 * Deterministic board construction for engine tests.
 *
 * `createBoard` deals at random, which is useless for asserting that a
 * rocket+rocket combo clears exactly one row and one column. These helpers build
 * an exact board from an ASCII sketch instead.
 */
import { NO_COLOR, Special, type Board, type Cell } from '../src/game/types';

const cell = (): Cell => ({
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

/**
 * A colour layout with no matches anywhere: neighbours differ by 1 across a row
 * and by 2 down a column, so no run of three can exist for any palette >= 3.
 */
export const matchFreePattern = (cols: number, rows: number, colors: number): string[] =>
  Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => String((2 * r + c) % colors)).join(''),
  );

export interface BuildOptions {
  colors?: number;
  bossHp?: number;
}

/**
 * Builds a board from row strings.
 *
 *   '0'..'5'  a gem of that colour
 *   '.'       hole
 *   'c' / 'C' crate with 1 / 2 hit points
 *   's' / 'S' obsidian with 1 / 2 hit points
 *   'o'       prism core (falls, collected at the bottom row)
 *   'B'       boss core cell
 *   '_'       empty cell (no tile)
 */
export function buildBoard(rows: string[], options: BuildOptions = {}): Board {
  const colors = options.colors ?? 6;
  const rowCount = rows.length;
  const colCount = rows[0].length;
  if (!rows.every((r) => r.length === colCount)) throw new Error('ragged board sketch');

  const cells: Cell[] = [];
  for (const row of rows) {
    for (const ch of row) {
      const c = cell();
      if (ch >= '0' && ch <= '9') c.color = Number(ch);
      else if (ch === '.') c.hole = true;
      else if (ch === 'c') c.crate = 1;
      else if (ch === 'C') c.crate = 2;
      else if (ch === 's') c.stone = 1;
      else if (ch === 'S') c.stone = 2;
      else if (ch === 'o') c.ingredient = true;
      else if (ch === 'B') c.boss = true;
      else if (ch === '_') c.color = NO_COLOR;
      else throw new Error(`unknown board char: ${ch}`);
      cells.push(c);
    }
  }

  return {
    cols: colCount,
    rows: rowCount,
    colors,
    cells,
    bossHp: options.bossHp ?? 0,
    bossMaxHp: options.bossHp ?? 0,
  };
}

export const at = (b: Board, r: number, c: number): number => r * b.cols + c;

/** Places a special on a cell. Rainbows are colourless by definition. */
export function putSpecial(b: Board, r: number, c: number, special: Special): void {
  const target = b.cells[at(b, r, c)];
  target.special = special;
  if (special === Special.Rainbow) target.color = NO_COLOR;
}

export const setColor = (b: Board, r: number, c: number, color: number): void => {
  b.cells[at(b, r, c)].color = color;
};

export const setJelly = (b: Board, r: number, c: number, layers: number): void => {
  b.cells[at(b, r, c)].jelly = layers;
};

/** Row indices covering an entire row / column / square, minus walls. */
export const rowCells = (b: Board, r: number): number[] =>
  Array.from({ length: b.cols }, (_, c) => at(b, r, c)).filter((i) => !b.cells[i].hole);

export const colCells = (b: Board, c: number): number[] =>
  Array.from({ length: b.rows }, (_, r) => at(b, r, c)).filter((i) => !b.cells[i].hole);

export function squareCells(b: Board, r: number, c: number, radius: number): number[] {
  const out: number[] = [];
  for (let rr = r - radius; rr <= r + radius; rr += 1) {
    for (let cc = c - radius; cc <= c + radius; cc += 1) {
      if (rr < 0 || rr >= b.rows || cc < 0 || cc >= b.cols) continue;
      out.push(at(b, rr, cc));
    }
  }
  return out;
}

/** Every cell the engine reported as removed, across the whole resolution. */
export const clearedCells = (events: readonly { k: string; idx?: number }[]): Set<number> =>
  new Set(events.filter((e) => e.k === 'clear').map((e) => e.idx as number));

export const spawnedSpecials = (events: readonly { k: string; special?: Special }[]): Special[] =>
  events.filter((e) => e.k === 'special').map((e) => e.special as Special);

/** `have` contains every element of `want`. Returns the missing ones. */
export const missingFrom = (have: Set<number>, want: number[]): number[] =>
  want.filter((i) => !have.has(i));
