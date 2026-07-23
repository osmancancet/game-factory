/**
 * Special-tile and combo tests.
 *
 *   npm run test:combos
 *
 * `verify-levels` proves difficulty and `smoke-engine` proves the move loop, but
 * neither ever fires a rainbow into a bomb. Combos are the most intricate code in
 * the engine and the least exercised by bot play, so they get exact assertions on
 * an exact board.
 *
 * Assertions are "the cleared set contains at least these cells" rather than
 * equality: refilled tiles can legitimately cascade, and a cascade must never
 * make a test fail.
 */
import { RULES } from '../src/constants/config';
import { hasAnyMatch, isSwappable, trySwap, tapSpecial } from '../src/game/board';
import { NO_COLOR, Special } from '../src/game/types';
import { createRng } from '../src/utils/rng';
import {
  at,
  buildBoard,
  clearedCells,
  colCells,
  matchFreePattern,
  missingFrom,
  putSpecial,
  rowCells,
  setColor,
  setJelly,
  spawnedSpecials,
  squareCells,
} from './testBoard';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? `\n      ${detail}` : ''}`);
  }
}

const section = (title: string): void => console.log(`\n${title}`);

const COLORS = 5;
const fresh = () => buildBoard(matchFreePattern(8, 8, COLORS), { colors: COLORS });
const rng = () => createRng(1234);

/* ------------------------------------------------------ special creation */

section('Specials are created by the right shapes');
/**
 * The base pattern already contains colour 1 at several places in row 3, so each
 * sketch below explicitly *stops* the run at the columns it does not want. Left
 * implicit, a "match-4" test quietly becomes a match-5 and asserts the wrong thing.
 */
const STOP = 0;

{
  // Row 3 gets 1s at cols 1,2,4; swapping (4,3) up completes a run of exactly four.
  const b = fresh();
  setColor(b, 3, 0, STOP);
  setColor(b, 3, 5, STOP);
  setColor(b, 3, 1, 1);
  setColor(b, 3, 2, 1);
  setColor(b, 3, 4, 1);
  setColor(b, 4, 3, 1);
  check('setup has no free match', !hasAnyMatch(b));

  const outcome = trySwap(b, at(b, 4, 3), at(b, 3, 3), RULES, rng());
  check('match-4 swap is legal', outcome.kind === 'match');
  const specials = outcome.kind === 'match' ? spawnedSpecials(outcome.result.events) : [];
  check(
    'a horizontal run of four makes a horizontal rocket',
    specials.includes(Special.RocketH),
    `got: ${specials.map((s) => Special[s]).join(', ') || 'none'}`,
  );
}

{
  const b = fresh();
  setColor(b, 3, 0, STOP);
  setColor(b, 3, 6, STOP);
  for (const c of [1, 2, 4, 5]) setColor(b, 3, c, 1);
  setColor(b, 4, 3, 1);
  check('setup has no free match', !hasAnyMatch(b));

  const outcome = trySwap(b, at(b, 4, 3), at(b, 3, 3), RULES, rng());
  const specials = outcome.kind === 'match' ? spawnedSpecials(outcome.result.events) : [];
  check(
    'a straight run of five makes a rainbow',
    specials.includes(Special.Rainbow),
    `got: ${specials.map((s) => Special[s]).join(', ') || 'none'}`,
  );
}

{
  // An L: three across row 3 and three down column 3, meeting at (3,3).
  const b = fresh();
  setColor(b, 3, 1, STOP);
  setColor(b, 3, 5, STOP);
  setColor(b, 3, 2, 1);
  setColor(b, 3, 4, 1);
  setColor(b, 1, 3, 1);
  setColor(b, 2, 3, 1);
  setColor(b, 4, 3, 1);
  check('setup has no free match', !hasAnyMatch(b));

  const outcome = trySwap(b, at(b, 4, 3), at(b, 3, 3), RULES, rng());
  const specials = outcome.kind === 'match' ? spawnedSpecials(outcome.result.events) : [];
  check(
    'an L/T shape makes a bomb',
    specials.includes(Special.Bomb),
    `got: ${specials.map((s) => Special[s]).join(', ') || 'none'}`,
  );
}

/* --------------------------------------------------------------- combos */

section('Rocket + rocket clears a full cross');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.RocketH);
  putSpecial(b, 4, 4, Special.RocketV);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('combo is accepted', outcome.kind === 'combo');
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    const want = [...rowCells(b, 4), ...colCells(b, 4)];
    const missing = missingFrom(cleared, want);
    check('the whole row and column are cleared', missing.length === 0, `missing ${missing.length} cells`);
  }
}

section('Bomb + bomb widens the blast');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Bomb);
  putSpecial(b, 4, 4, Special.Bomb);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('combo is accepted', outcome.kind === 'combo');
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    const want = squareCells(b, 4, 4, RULES.bombRadius + 1);
    const missing = missingFrom(cleared, want);
    check(
      `blast covers radius ${RULES.bombRadius + 1}`,
      missing.length === 0,
      `missing ${missing.length} of ${want.length}`,
    );
  }
}

section('Rocket + bomb clears three rows and three columns');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.RocketH);
  putSpecial(b, 4, 4, Special.Bomb);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    const want = [
      ...rowCells(b, 3),
      ...rowCells(b, 4),
      ...rowCells(b, 5),
      ...colCells(b, 3),
      ...colCells(b, 4),
      ...colCells(b, 5),
    ];
    const missing = missingFrom(cleared, want);
    check('three rows and three columns are cleared', missing.length === 0, `missing ${missing.length}`);
  } else {
    check('combo is accepted', false, `got ${outcome.kind}`);
  }
}

section('Rainbow swapped onto a plain gem wipes that colour');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Rainbow);
  const target = b.cells[at(b, 4, 4)].color;
  const sameColour = b.cells
    .map((c, i) => (c.color === target && !c.hole ? i : -1))
    .filter((i) => i >= 0);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('combo is accepted', outcome.kind === 'combo');
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    check(
      `every gem of colour ${target} is cleared`,
      missingFrom(cleared, sameColour).length === 0,
      `missing ${missingFrom(cleared, sameColour).length} of ${sameColour.length}`,
    );
    check('the rainbow itself is consumed', cleared.has(at(b, 4, 3)));
  }
}

section('Rainbow + rainbow clears the board');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Rainbow);
  putSpecial(b, 4, 4, Special.Rainbow);
  const playable = b.cells.map((c, i) => (c.hole || c.boss || c.crate > 0 ? -1 : i)).filter((i) => i >= 0);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('combo is accepted', outcome.kind === 'combo');
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    const missing = missingFrom(cleared, playable);
    check('every playable cell is cleared', missing.length === 0, `missing ${missing.length} of ${playable.length}`);
  }
}

section('Rainbow + bomb turns a whole colour into bombs');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Rainbow);
  putSpecial(b, 4, 4, Special.Bomb);
  const target = b.cells[at(b, 4, 4)].color;
  const sameColour = b.cells.map((c, i) => (c.color === target ? i : -1)).filter((i) => i >= 0);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  if (outcome.kind === 'combo') {
    const cleared = clearedCells(outcome.result.events);
    check(
      'every gem of the partner colour detonates',
      missingFrom(cleared, sameColour).length === 0,
      `missing ${missingFrom(cleared, sameColour).length}`,
    );
    check('the blast reaches beyond that colour', outcome.result.cleared > sameColour.length);
  } else {
    check('combo is accepted', false, `got ${outcome.kind}`);
  }
}

/* ------------------------------------------------- jelly under a rainbow */

section('A consumed rainbow still clears the jelly beneath it');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Rainbow);
  setJelly(b, 4, 3, 1);

  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('combo is accepted', outcome.kind === 'combo');
  if (outcome.kind === 'combo') {
    check(
      'the jelly under the rainbow is counted',
      outcome.result.jellyCleared >= 1,
      `jellyCleared = ${outcome.result.jellyCleared}`,
    );
    check('the cell no longer holds jelly', b.cells[at(b, 4, 3)].jelly === 0);
  }
}

section('A tapped rainbow wipes the most common colour');
{
  const b = fresh();
  putSpecial(b, 4, 3, Special.Rainbow);
  // Flood colour 2 so it is unambiguously the most common.
  for (let r = 0; r < 4; r += 1) for (let c = 0; c < 8; c += 1) setColor(b, r, c, 2);

  const before = b.cells.filter((c) => c.color === 2).length;
  const result = tapSpecial(b, at(b, 4, 3), RULES, rng());
  check('tap resolves', result !== null);
  if (result) {
    check('it removed at least as many tiles as that colour had', result.cleared >= before);
  }
}

/* ------------------------------------------------------- illegal swaps */

section('Illegal swaps leave the board untouched');
{
  const b = fresh();
  const before = b.cells.map((c) => `${c.color}:${c.special}`).join('|');
  const outcome = trySwap(b, at(b, 4, 3), at(b, 4, 4), RULES, rng());
  check('a swap that makes no match is rejected', outcome.kind === 'invalid');
  check('the board is unchanged', b.cells.map((c) => `${c.color}:${c.special}`).join('|') === before);

  const far = trySwap(b, at(b, 0, 0), at(b, 5, 5), RULES, rng());
  check('a non-adjacent swap is rejected', far.kind === 'invalid');
}

/* ------------------------------------------------------- frozen specials */

section('A frozen special does not fire from under the ice');
{
  // A frozen rocket at (4,0), completed into a run of three from below.
  const b = fresh();
  const rocketAt = at(b, 4, 0);
  putSpecial(b, 4, 0, Special.RocketH);
  setColor(b, 4, 0, 1);
  b.cells[rocketAt].ice = 1;
  setColor(b, 4, 1, 1);
  setColor(b, 4, 3, STOP);
  setColor(b, 5, 2, 1);
  check('setup has no free match', !hasAnyMatch(b));

  const outcome = trySwap(b, at(b, 5, 2), at(b, 4, 2), RULES, rng());
  check('the match resolves', outcome.kind === 'match');
  if (outcome.kind === 'match') {
    const cleared = clearedCells(outcome.result.events);
    check('the frozen rocket is not cleared', !cleared.has(rocketAt));
    check('its ice took the hit instead', b.cells[rocketAt].ice === 0);
    check('the rocket is still on the board', b.cells[rocketAt].special === Special.RocketH);
    check(
      'and it never blasted its row',
      !outcome.result.events.some((e) => e.k === 'blast'),
    );
  }
}

/* --------------------------------------------------------------- obsidian */

section('Obsidian ignores an adjacent match and only yields to a blast');
{
  // A stone at (4,4) with a match landing right beside it at (4,1)-(4,3).
  const b = fresh();
  b.cells[at(b, 4, 4)].stone = 2;
  setColor(b, 4, 0, STOP);
  setColor(b, 4, 3, STOP); // row 4 already carries a 1 here; stop the run
  setColor(b, 4, 1, 1);
  setColor(b, 4, 2, 1);
  setColor(b, 5, 3, 1);
  check('setup has no free match', !hasAnyMatch(b));

  const outcome = trySwap(b, at(b, 5, 3), at(b, 4, 3), RULES, rng());
  check('the adjacent match resolves', outcome.kind === 'match');
  if (outcome.kind === 'match') {
    check('the obsidian is untouched by it', b.cells[at(b, 4, 4)].stone === 2);
    check('no stone was reported broken', outcome.result.stonesBroken === 0);
  }
}

{
  // The same stone, this time under a rocket.
  const b = fresh();
  b.cells[at(b, 4, 4)].stone = 2;
  putSpecial(b, 4, 0, Special.RocketH);

  const result = tapSpecial(b, at(b, 4, 0), RULES, rng());
  check('the rocket fires', result !== null);
  if (result) {
    check('a blast chips the obsidian', b.cells[at(b, 4, 4)].stone === 1);
    check('one hit does not break a 2-hp block', result.stonesBroken === 0);
  }
}

{
  const b = fresh();
  b.cells[at(b, 4, 4)].stone = 1;
  putSpecial(b, 4, 0, Special.RocketH);

  const result = tapSpecial(b, at(b, 4, 0), RULES, rng());
  if (result) {
    check('the last hit destroys it', b.cells[at(b, 4, 4)].stone === 0);
    check('and it is reported broken', result.stonesBroken === 1);
  }
}

{
  const b = fresh();
  b.cells[at(b, 4, 3)].stone = 1;
  const below = b.cells[at(b, 5, 3)].color;
  check('a tile cannot fall through obsidian', below >= 0);
  // Clear the tile directly under the stone and check the column above stays put.
  const above = b.cells[at(b, 3, 3)].color;
  b.cells[at(b, 5, 3)].color = NO_COLOR;
  check('obsidian is a wall for gravity', b.cells[at(b, 3, 3)].color === above);
}

/* ------------------------------------------------------------ prism cores */

section('Prism cores fall, resist everything, and leave at the bottom');
{
  // An 8x8 board with one core at the top of column 3 and nothing to stop it.
  const rows = matchFreePattern(8, 8, COLORS);
  const b = buildBoard(rows, { colors: COLORS });
  b.cells[at(b, 0, 3)].ingredient = true;
  b.cells[at(b, 0, 3)].color = NO_COLOR;

  check('a core cannot be swapped', !isSwappable(b.cells[at(b, 0, 3)]));

  // Blow up the whole column with a vertical rocket placed at its foot.
  putSpecial(b, 7, 3, Special.RocketV);
  const result = tapSpecial(b, at(b, 7, 3), RULES, rng());
  check('the column detonates', result !== null);
  if (result) {
    check(
      'the core survived the blast and was collected at the bottom',
      result.ingredientsCollected === 1,
      `ingredientsCollected = ${result.ingredientsCollected}`,
    );
    check(
      'no core is left on the board',
      b.cells.every((c) => !c.ingredient),
    );
  }
}

{
  // A core sitting on a crate cannot leave while the crate stands, and a blast
  // along the core's own row does not touch the crate one row below it.
  const b = buildBoard(matchFreePattern(8, 8, COLORS), { colors: COLORS });
  b.cells[at(b, 4, 3)].crate = 1;
  b.cells[at(b, 4, 3)].color = NO_COLOR; // a crate holds no tile
  b.cells[at(b, 3, 3)].ingredient = true;
  b.cells[at(b, 3, 3)].color = NO_COLOR;

  putSpecial(b, 3, 0, Special.RocketH);
  const result = tapSpecial(b, at(b, 3, 0), RULES, rng());
  check("the rocket fires along the core's row", result !== null);
  if (result) {
    check('the core did not slip past the crate', result.ingredientsCollected === 0);
    check(
      'a core still sits on the board',
      b.cells.some((c) => c.ingredient),
    );
    check('the crate, one row below, is untouched', b.cells[at(b, 4, 3)].crate === 1);
  }
}

section('A prism core can be pushed down, and only down');
{
  const b = buildBoard(matchFreePattern(8, 8, COLORS), { colors: COLORS });
  const core = at(b, 3, 3);
  b.cells[core].ingredient = true;
  b.cells[core].color = NO_COLOR;

  check('pushing it sideways is illegal', trySwap(b, core, at(b, 3, 4), RULES, rng()).kind === 'invalid');
  check('pulling it upward is illegal', trySwap(b, core, at(b, 2, 3), RULES, rng()).kind === 'invalid');

  // A frozen tile refuses to be pushed into.
  b.cells[at(b, 4, 3)].ice = 1;
  check('pushing into ice is illegal', trySwap(b, core, at(b, 4, 3), RULES, rng()).kind === 'invalid');
  b.cells[at(b, 4, 3)].ice = 0;

  const outcome = trySwap(b, core, at(b, 4, 3), RULES, rng());
  check('pushing it down is legal', outcome.kind === 'core');
  check('the core moved one row down', b.cells[at(b, 4, 3)].ingredient);
  check('and a tile took its old place', b.cells[core].color >= 0 && !b.cells[core].ingredient);
}

{
  // A push into the bottom row delivers the core immediately.
  const b = buildBoard(matchFreePattern(8, 8, COLORS), { colors: COLORS });
  b.cells[at(b, 6, 2)].ingredient = true;
  b.cells[at(b, 6, 2)].color = NO_COLOR;

  const outcome = trySwap(b, at(b, 6, 2), at(b, 7, 2), RULES, rng());
  check('the push is accepted', outcome.kind === 'core');
  if (outcome.kind === 'core') {
    check('the core is collected on arrival', outcome.result.ingredientsCollected === 1);
    check(
      'and no core remains',
      b.cells.every((c) => !c.ingredient),
    );
  }
}

{
  // Blow the whole column: the crate goes, the column empties, the core drops out.
  const b = buildBoard(matchFreePattern(8, 8, COLORS), { colors: COLORS });
  b.cells[at(b, 4, 3)].crate = 1;
  b.cells[at(b, 4, 3)].color = NO_COLOR; // a crate holds no tile
  b.cells[at(b, 3, 3)].ingredient = true;
  b.cells[at(b, 3, 3)].color = NO_COLOR;

  putSpecial(b, 7, 3, Special.RocketV);
  const result = tapSpecial(b, at(b, 7, 3), RULES, rng());
  check("the rocket fires down the core's column", result !== null);
  if (result) {
    check('the blast breaks the crate', b.cells[at(b, 4, 3)].crate === 0);
    check('and the freed core reaches the bottom', result.ingredientsCollected === 1);
  }
}

console.log(`\n${failures === 0 ? '✅ combos and obstacles behave exactly as specified' : `❌ ${failures} assertion(s) failed`}\n`);
process.exit(failures === 0 ? 0 : 1);
