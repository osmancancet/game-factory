/**
 * Engine smoke test — the paths the level verifier never touches.
 *
 *   npm run smoke
 *
 * `verify-levels` only ever makes bot moves, so it proves difficulty but says
 * nothing about boosters, rewarded continues, deadlock recovery, or the
 * invariants the UI relies on (a booster must not cost a move; an illegal move
 * must not cost anything). Those are exactly the places a live player finds bugs.
 *
 * Exits non-zero on the first broken invariant.
 */
import { CONTINUE, DIFFICULTY, RULES, TOTAL_LEVELS } from '../src/constants/config';
import { getLevel, LEVELS } from '../src/constants/levels';
import {
  canContinue,
  createRun,
  grantRewardedMoves,
  legalMoves,
  playHammer,
  playRocketBooster,
  playShuffleBooster,
  playSwap,
  playTap,
  type LevelRun,
} from '../src/game/levelRun';
import {
  findTappableSpecials,
  hasAnyMatch,
  hasAnyMove,
  isWall,
  jellyPlacementOrder,
} from '../src/game/board';
import { createRng } from '../src/utils/rng';
import { Special } from '../src/game/types';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? `  — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n${title}`);
}

const freshRun = (levelId = 1, attempt = 1): LevelRun => createRun(getLevel(levelId), RULES, attempt);

/* ------------------------------------------------------- board invariants */

section('Board construction');
{
  const run = freshRun();
  const b = run.board;
  check('board is the declared size', b.cells.length === b.cols * b.rows);
  // This used to assert `run.status === 'playing'`, which says nothing about
  // free matches. Ask the question the name promises.
  check('board starts with no free match', !hasAnyMatch(b));
  check('board starts unresolved', run.status === 'playing');
  check('board starts with a legal move', hasAnyMove(b));

  const crateCells = b.cells.filter((c) => c.crate > 0);
  check(
    'crates hold no tile',
    crateCells.every((c) => c.color < 0),
    `${crateCells.filter((c) => c.color >= 0).length} crates held a tile`,
  );
  check(
    'walls are never swappable',
    b.cells.every((c) => !isWall(c) || c.color < 0 || c.crate > 0 || c.boss),
  );

  // The calibrator's jelly maths depends on this ordering being stable.
  const orderA = jellyPlacementOrder(freshRun(3, 1).board);
  const orderB = jellyPlacementOrder(freshRun(3, 9).board);
  check(
    'jelly placement is identical across attempts (layout seed is fixed)',
    orderA.length === orderB.length && orderA.every((v, i) => v === orderB[i]),
  );

  const dealA = freshRun(3, 1).board.cells.map((c) => c.color).join(',');
  const dealB = freshRun(3, 9).board.cells.map((c) => c.color).join(',');
  check('tile deal differs across attempts (deal seed varies)', dealA !== dealB);
}

section('Every shipped board is match-free and playable');
{
  let dirty = 0;
  let dead = 0;
  let colouredCores = 0;
  for (const spec of LEVELS) {
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const board = createRun(spec, RULES, attempt).board;
      if (hasAnyMatch(board)) dirty += 1;
      if (!hasAnyMove(board)) dead += 1;
      // A core that got dealt a colour would be matchable, which it must never be.
      if (board.cells.some((c) => c.ingredient && c.color >= 0)) colouredCores += 1;
    }
  }
  check(`no level deals a free match (${LEVELS.length} levels x 6 deals)`, dirty === 0, `${dirty} dirty`);
  check('no level deals a board without a move', dead === 0, `${dead} dead`);
  check('no prism core is ever dealt a colour', colouredCores === 0, `${colouredCores} coloured`);
}

/* ------------------------------------------------------------ move costs */

section('Move accounting');
{
  const run = freshRun();
  const before = run.movesLeft;

  // An illegal swap (non-adjacent) must cost nothing.
  const illegal = playSwap(run, 0, 40);
  check('illegal swap is rejected', !illegal.ok);
  check('illegal swap costs no move', run.movesLeft === before);

  // A legal swap costs exactly one.
  const moves = legalMoves(run).filter((m) => m.kind === 'swap');
  if (moves.length === 0) throw new Error('fresh board offered no swap');
  const move = moves[0];
  if (move.kind !== 'swap') throw new Error('unreachable');
  const report = playSwap(run, move.a, move.z);
  check('legal swap is accepted', report.ok);
  check('legal swap costs exactly one move', run.movesLeft === before - 1);
  check('legal swap cleared at least three tiles', (report.result?.cleared ?? 0) >= 3);
}

/* -------------------------------------------------------------- boosters */

section('Boosters never cost a move');
{
  const run = freshRun();
  const before = run.movesLeft;

  const target = run.board.cells.findIndex((c) => !isWall(c) && c.color >= 0);
  const hammer = playHammer(run, target);
  check('hammer applies', hammer.ok);
  check('hammer costs no move', run.movesLeft === before);

  const rocketTarget = run.board.cells.findIndex((c) => !isWall(c) && c.color >= 0);
  const rocket = playRocketBooster(run, rocketTarget);
  check('rocket booster applies', rocket.ok);
  check('rocket booster costs no move', run.movesLeft === before);
  check('rocket booster clears a whole line', (rocket.result?.cleared ?? 0) >= run.board.cols - 2);

  const shuffled = playShuffleBooster(run);
  check('shuffle booster applies', shuffled.ok);
  check('shuffle booster costs no move', run.movesLeft === before);
  check('board still has a move after shuffle', hasAnyMove(run.board));
}

section('Hammer on an illegal target is refused (so the UI can keep it armed)');
{
  const run = freshRun();
  const hole = run.board.cells.findIndex((c) => c.hole);
  if (hole >= 0) {
    const before = run.movesLeft;
    const report = playHammer(run, hole);
    check('hammer on a hole is refused', !report.ok);
    check('refused hammer costs no move', run.movesLeft === before);
  } else {
    console.log('  – level 1 has no holes; skipped');
  }
}

/* ------------------------------------------------------- rewarded continue */

section('Rewarded continue (+moves)');
{
  const run = freshRun();
  // Burn the budget with bot moves until the run resolves one way or the other.
  const rng = createRng(99);
  let guard = 400;
  while (run.status === 'playing' && guard-- > 0) {
    const moves = legalMoves(run);
    if (moves.length === 0) break;
    const move = moves[rng.int(moves.length)];
    if (move.kind === 'swap') playSwap(run, move.a, move.z);
    else playTap(run, move.i);
  }

  if (run.status === 'lost') {
    check('a lost run may continue', canContinue(run, CONTINUE.maxRewardedContinuesPerAttempt));
    const granted = grantRewardedMoves(
      run,
      CONTINUE.movesPerRewardedContinue,
      CONTINUE.maxRewardedContinuesPerAttempt,
    );
    check('continue is granted', granted);
    check('continue restores play', run.status === 'playing');
    check('continue adds the advertised moves', run.movesLeft === CONTINUE.movesPerRewardedContinue);

    // Exhaust the allowance.
    for (let i = 1; i < CONTINUE.maxRewardedContinuesPerAttempt; i += 1) {
      run.status = 'lost';
      grantRewardedMoves(run, CONTINUE.movesPerRewardedContinue, CONTINUE.maxRewardedContinuesPerAttempt);
    }
    run.status = 'lost';
    check(
      'continues are capped',
      !grantRewardedMoves(run, CONTINUE.movesPerRewardedContinue, CONTINUE.maxRewardedContinuesPerAttempt),
    );
  } else {
    console.log(`  – run ended '${run.status}', continue path not exercised`);
  }

  const won = freshRun();
  won.status = 'won';
  check(
    'a won run can never buy a continue',
    !grantRewardedMoves(won, CONTINUE.movesPerRewardedContinue, CONTINUE.maxRewardedContinuesPerAttempt),
  );
}

/* ------------------------------------------------------------- specials */

section('Specials');
{
  // Drive a board until a special appears, then detonate it.
  let found = false;
  for (let attempt = 1; attempt <= 40 && !found; attempt += 1) {
    const run = freshRun(1, attempt);
    const rng = createRng(attempt * 31);
    let guard = 60;
    while (run.status === 'playing' && guard-- > 0) {
      const specials = findTappableSpecials(run.board);
      if (specials.length > 0) {
        const before = run.movesLeft;
        const kind = run.board.cells[specials[0]].special;
        const report = playTap(run, specials[0]);
        check(`tapping a special (${Special[kind]}) resolves`, report.ok);
        check('tapping a special costs one move', run.movesLeft === before - 1);
        check('tapping a special clears tiles', (report.result?.cleared ?? 0) > 0);
        found = true;
        break;
      }
      const moves = legalMoves(run);
      if (moves.length === 0) break;
      const move = moves[rng.int(moves.length)];
      if (move.kind === 'swap') playSwap(run, move.a, move.z);
      else playTap(run, move.i);
    }
  }
  check('a special was created within 40 attempts', found);
}

/* --------------------------------------------------------- goal integrity */

section('Level table integrity');
{
  check(`${TOTAL_LEVELS} levels`, LEVELS.length === TOTAL_LEVELS);
  check(
    'every level has at least one goal with a positive target',
    LEVELS.every((l) => l.goals.length > 0 && l.goals.every((g) => g.target > 0)),
  );
  check(
    'every level has a positive move budget',
    LEVELS.every((l) => l.moves > 0),
  );
  check(
    'star gates ascend',
    LEVELS.every((l) => l.stars[0] < l.stars[1] && l.stars[1] < l.stars[2]),
  );
  check(
    'jelly goals match the jelly actually placed on the board',
    LEVELS.every((l) => {
      const goal = l.goals.find((g) => g.type === 'jelly');
      if (!goal) return true;
      const board = createRun(l, RULES, 1).board;
      const placed = board.cells.reduce((sum, c) => sum + c.jelly, 0);
      return placed === goal.target;
    }),
  );
  check(
    'crate goals match the crates actually placed on the board',
    LEVELS.every((l) => {
      const goal = l.goals.find((g) => g.type === 'crates');
      if (!goal) return true;
      const board = createRun(l, RULES, 1).board;
      const placed = board.cells.filter((c) => c.crate > 0).length;
      return placed === goal.target;
    }),
  );
  check(
    'drop goals match the prism cores actually placed on the board',
    LEVELS.every((l) => {
      const goal = l.goals.find((g) => g.type === 'drop');
      if (!goal) return true;
      const board = createRun(l, RULES, 1).board;
      const placed = board.cells.filter((c) => c.ingredient).length;
      return placed === goal.target;
    }),
  );
  check(
    'a drop level never carries obsidian (an unbreakable column would trap a core)',
    LEVELS.filter((l) => l.layout.ingredients > 0).every((l) => l.layout.stones === 0),
  );
  check(
    'a drop level has no holes in the bottom row',
    LEVELS.filter((l) => l.layout.ingredients > 0).every((l) => {
      const board = createRun(l, RULES, 1).board;
      const bottom = board.rows - 1;
      for (let c = 0; c < board.cols; c += 1) {
        if (board.cells[bottom * board.cols + c].hole) return false;
      }
      return true;
    }),
  );
  check(
    'obsidian only appears from the world it is introduced in',
    LEVELS.every((l) => l.layout.stones === 0 || l.world >= DIFFICULTY.stoneFromWorld),
  );
  check(
    'one structural obstacle per level: obsidian never shares a board with a crate goal',
    LEVELS.every((l) => l.layout.stones === 0 || !l.goals.some((g) => g.type === 'crates')),
  );
  check(
    'boss levels place a boss core with matching hp',
    LEVELS.filter((l) => l.isBoss).every((l) => {
      const goal = l.goals.find((g) => g.type === 'boss');
      const board = createRun(l, RULES, 1).board;
      const cells = board.cells.filter((c) => c.boss).length;
      return !!goal && cells === 4 && board.bossMaxHp === goal.target;
    }),
  );
  check('only boss levels carry a boss', LEVELS.every((l) => l.isBoss === l.layout.boss));
}

console.log(`\n${failures === 0 ? '✅ all engine invariants hold' : `❌ ${failures} invariant(s) broken`}\n`);
process.exit(failures === 0 ? 0 : 1);
