/** Shared types for the Prismfall match-3 engine. Pure data — no React, no Reanimated. */

export const NO_COLOR = -1;

export enum Special {
  None = 0,
  /** clears its entire row */
  RocketH = 1,
  /** clears its entire column */
  RocketV = 2,
  /** clears a square blast radius around itself */
  Bomb = 3,
  /** colorless; clears every tile of one colour */
  Rainbow = 4,
}

export interface Cell {
  /** palette index, or NO_COLOR when the cell holds no tile */
  color: number;
  special: Special;
  /** frozen layers on top of the tile; >0 locks the tile in place */
  ice: number;
  /** jelly layers underneath the tile; a layer clears when a tile above it is removed */
  jelly: number;
  /** crate hit points; >0 means the cell is a static blocker holding no tile */
  crate: number;
  /**
   * Obsidian hit points. Like a crate it is a static wall, but an adjacent match
   * does nothing to it — only a blast cell from a special can chip it. It is the
   * obstacle that makes you build a rocket instead of grinding threes.
   */
  stone: number;
  /**
   * A prism core: falls with gravity like a tile, cannot be swapped or matched,
   * is immune to blasts, and is collected the moment it reaches the bottom row.
   */
  ingredient: boolean;
  /** part of the boss core (static, indestructible, damaged via `Board.bossHp`) */
  boss: boolean;
  /** cell is not part of the playfield at all */
  hole: boolean;
}

export interface Board {
  cols: number;
  rows: number;
  /** size of the colour palette in play (5 in early worlds, 6 later) */
  colors: number;
  /** row-major, length = cols * rows */
  cells: Cell[];
  bossHp: number;
  bossMaxHp: number;
}

/* ------------------------------------------------------------------ levels */

export type LevelGoal =
  | { type: 'collect'; color: number; target: number }
  | { type: 'jelly'; target: number }
  | { type: 'crates'; target: number }
  /** bring N prism cores down to the bottom row */
  | { type: 'drop'; target: number }
  | { type: 'boss'; target: number };

export interface LevelLayout {
  jelly: number;
  ice: number;
  crates: number;
  /** hits needed to destroy one crate */
  crateHp: number;
  stones: number;
  /** blast hits needed to destroy one obsidian block */
  stoneHp: number;
  ingredients: number;
  holes: number;
  boss: boolean;
}

export interface LevelSpec {
  /** 1-based, globally unique across all worlds */
  id: number;
  /** 1-based world index */
  world: number;
  /** 1-based position inside its world (12 = boss level) */
  indexInWorld: number;
  cols: number;
  rows: number;
  colors: number;
  moves: number;
  goals: LevelGoal[];
  layout: LevelLayout;
  /** cumulative score thresholds for 1 / 2 / 3 stars */
  stars: [number, number, number];
  isBoss: boolean;
}

/* --------------------------------------------------------------- fx events */

/** Emitted by the engine so the view layer can animate what happened. */
export type FxEvent =
  | { k: 'clear'; idx: number; color: number }
  | { k: 'special'; idx: number; special: Special }
  | { k: 'blast'; idx: number; special: Special }
  | { k: 'ice'; idx: number; left: number }
  | { k: 'crate'; idx: number; left: number }
  | { k: 'stone'; idx: number; left: number }
  | { k: 'jelly'; idx: number; left: number }
  /** a prism core reached the bottom row and left the board */
  | { k: 'collect'; idx: number }
  | { k: 'boss'; dmg: number; hpLeft: number }
  /** the boss core retaliated and froze this cell */
  | { k: 'freeze'; idx: number }
  /** the board froze solid and had to be thawed to stay playable */
  | { k: 'thaw'; idx: number }
  | { k: 'fall'; from: number; to: number }
  | { k: 'spawn'; idx: number; color: number };

export interface ResolveResult {
  /** tiles actually removed from the board */
  cleared: number;
  score: number;
  /** how many chain reactions fired (1 = the initial match only) */
  cascades: number;
  /** colour index -> tiles of that colour removed */
  collected: Record<number, number>;
  jellyCleared: number;
  cratesBroken: number;
  stonesBroken: number;
  ingredientsCollected: number;
  bossDamage: number;
  events: FxEvent[];
}

/** Tunables the pure engine needs. Sourced from `constants/config.ts`. */
export interface BoardRules {
  bombRadius: number;
  scorePerTile: number;
  /** multiplier applied at cascade depth n (index 0 = first resolution) */
  cascadeMultipliers: readonly number[];
  /** damage a boss takes from one blast cell landing on it */
  bossBlastDamage: number;
  /** most damage a boss can take from a single resolution step */
  bossDamageCapPerStep: number;
  maxShuffleAttempts: number;
}
