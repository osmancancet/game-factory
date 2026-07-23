/**
 * Fairness verifier — GAME-FACTORY §5, "fairness is math, not vibes".
 *
 * A runner proves fairness with `apex >= tallest obstacle`. A match-3 has no
 * such closed form, so we do the empirical equivalent: play every level with
 * the reference bot (`src/game/policy.ts` — one-ply greedy, no lookahead) and
 * check the win rate lands on the level's target.
 *
 * This is an *independent check*, not a re-run of the calibrator's search: it
 * plays the finished levels exactly as shipped, straight out of `levelTable.ts`.
 * A level outside tolerance means the table is stale — recalibrate.
 *
 *   npm run verify:levels          # all 60 levels
 *   npm run verify:levels -- 37    # one level: detail + move-budget sweep
 */
import { FAIRNESS, RULES, targetWinRate } from '../src/constants/config';
import { LEVELS, getLevel } from '../src/constants/levels';
import { WORLDS } from '../src/constants/worlds';
import { createRun } from '../src/game/levelRun';
import { playOut } from '../src/game/policy';
import type { LevelSpec } from '../src/game/types';

const CAP = FAIRNESS.policySampleCap;

/**
 * Verification must be a holdout, not a re-run of what the calibrator fitted to.
 * A level's obstacle layout is fixed by its id, but the tile deal comes from the
 * attempt number — so starting well past the calibrator's attempt range gives
 * every level a fresh set of deals it was never tuned against.
 */
const ATTEMPT_OFFSET = 10_000;

interface LevelReport {
  spec: LevelSpec;
  target: number;
  winRate: number;
  avgMovesOnWin: number;
  medianScoreOnWin: number;
  stuckRate: number;
  verdict: 'ok' | 'too-easy' | 'too-hard' | 'below-floor' | 'deadlock';
}

function evaluate(spec: LevelSpec, trials: number): LevelReport {
  let wins = 0;
  let stuck = 0;
  let movesOnWin = 0;
  const winScores: number[] = [];

  for (let i = 1; i <= trials; i += 1) {
    const t = ATTEMPT_OFFSET + i;
    const outcome = playOut(createRun(spec, RULES, t), t, CAP);
    if (outcome.stuck) stuck += 1;
    if (outcome.won) {
      wins += 1;
      movesOnWin += outcome.movesUsed;
      winScores.push(outcome.score);
    }
  }

  const winRate = wins / trials;
  const target = targetWinRate(spec.world, spec.indexInWorld, spec.isBoss);
  winScores.sort((a, z) => a - z);

  let verdict: LevelReport['verdict'] = 'ok';
  if (stuck / trials > 0.02) verdict = 'deadlock';
  else if (winRate < FAIRNESS.absoluteFloor) verdict = 'below-floor';
  else if (winRate < target - FAIRNESS.tolerance) verdict = 'too-hard';
  else if (winRate > target + FAIRNESS.tolerance) verdict = 'too-easy';

  return {
    spec,
    target,
    winRate,
    avgMovesOnWin: wins > 0 ? movesOnWin / wins : 0,
    medianScoreOnWin: winScores.length > 0 ? winScores[Math.floor(winScores.length / 2)] : 0,
    stuckRate: stuck / trials,
    verdict,
  };
}

/* ------------------------------------------------------------------ output */

const pct = (n: number): string => `${(n * 100).toFixed(1)}%`.padStart(6);
const pad = (s: string | number, n: number): string => String(s).padStart(n);

const MARK: Record<LevelReport['verdict'], string> = {
  ok: '  ok  ',
  'too-easy': ' EASY ',
  'too-hard': ' HARD ',
  'below-floor': ' BELOW-FLOOR ',
  deadlock: ' DEADLOCK ',
};

function goalLabel(spec: LevelSpec): string {
  return spec.goals
    .map((g) => {
      switch (g.type) {
        case 'collect':
          return `collect c${g.color}x${g.target}`;
        case 'jelly':
          return `jelly ${g.target}`;
        case 'crates':
          return `crates ${g.target}`;
        case 'drop':
          return `drop ${g.target}`;
        case 'boss':
          return `boss ${g.target}hp`;
      }
    })
    .join(' + ');
}

/** For a single level: how the win rate responds to +/- moves. Guides retuning. */
function sweep(spec: LevelSpec): void {
  console.log(`\nMove-budget sweep for level ${spec.id} (current ${spec.moves} moves):`);
  for (let delta = -6; delta <= 6; delta += 2) {
    const variant: LevelSpec = { ...spec, moves: spec.moves + delta };
    if (variant.moves < 6) continue;
    const report = evaluate(variant, Math.max(40, Math.floor(FAIRNESS.trialsPerLevel / 2)));
    console.log(
      `  ${pad(variant.moves, 3)} moves  ->  win ${pct(report.winRate)}${delta === 0 ? ' <- current' : ''}`,
    );
  }
}

function main(): void {
  const arg = process.argv[2];

  if (arg) {
    const spec = getLevel(Number(arg));
    const report = evaluate(spec, FAIRNESS.trialsPerLevel);
    console.log(
      `\nLevel ${spec.id} (world ${spec.world}, ${goalLabel(spec)}, ${spec.moves} moves, ${spec.colors} colours)`,
    );
    console.log(
      `  bot win rate ${pct(report.winRate)}  target ${pct(report.target)} ±${pct(FAIRNESS.tolerance).trim()}  ${MARK[report.verdict].trim()}`,
    );
    console.log(`  avg moves used on a win: ${report.avgMovesOnWin.toFixed(1)} of ${spec.moves}`);
    console.log(`  median score on a win:   ${Math.round(report.medianScoreOnWin)}`);
    console.log(`  star gates:              ${spec.stars.join(' / ')}`);
    sweep(spec);
    process.exit(report.verdict === 'ok' ? 0 : 1);
  }

  console.log(
    `\nPrismfall level fairness — ${LEVELS.length} levels x ${FAIRNESS.trialsPerLevel} reference-bot trials\n`,
  );

  const started = Date.now();
  const reports: LevelReport[] = [];
  const failures: LevelReport[] = [];

  for (const world of WORLDS) {
    console.log(`\n── World ${world.id}: ${world.name} ${world.glyph}`);
    console.log('   lvl  moves  goal                       win     target   med.score');

    for (const spec of LEVELS.filter((l) => l.world === world.id)) {
      const report = evaluate(spec, FAIRNESS.trialsPerLevel);
      reports.push(report);
      if (report.verdict !== 'ok') failures.push(report);

      console.log(
        `   ${pad(spec.id, 3)}  ${pad(spec.moves, 5)}  ${goalLabel(spec).padEnd(25)}` +
          `${pct(report.winRate)}  ${pct(report.target)}  ${pad(Math.round(report.medianScoreOnWin), 8)}  ${MARK[report.verdict]}`,
      );
    }
  }

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  const avgWin = reports.reduce((a, r) => a + r.winRate, 0) / reports.length;

  console.log(`\n${'─'.repeat(78)}`);
  console.log(`  ${reports.length} levels checked in ${elapsed}s   mean bot win rate ${pct(avgWin)}`);

  if (failures.length === 0) {
    console.log('  ✅ every level sits inside its fairness band.\n');
    process.exit(0);
  }

  console.log(`\n  ❌ ${failures.length} level(s) outside tolerance:\n`);
  for (const f of failures) {
    console.log(
      `     level ${pad(f.spec.id, 2)} (w${f.spec.world})  ${MARK[f.verdict].trim().padEnd(11)}` +
        ` win ${pct(f.winRate)} vs target ${pct(f.target)}` +
        (f.stuckRate > 0 ? `  stuck ${pct(f.stuckRate)}` : ''),
    );
  }
  console.log('\n  Regenerate the table:  npm run calibrate:levels');
  console.log('  Inspect one level:     npm run verify:levels -- <id>\n');
  process.exit(1);
}

main();
