/**
 * React binding for the pure engine.
 *
 * The engine mutates a `LevelRun` in place; React needs immutable snapshots to
 * re-render. So every action runs on the run, then publishes a fresh snapshot.
 * A match-3 board is 64 cells, not 60 physics bodies a frame — the expensive
 * thing here is not re-rendering, it is animating, and that happens on the
 * Reanimated UI thread inside `Tile` (GAME-FACTORY §3's spirit: no React
 * re-render drives an animation).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { play, playCascade } from '../audio/sfx';
import { CONTINUE, JUICE, RULES } from '../constants/config';
import { getLevel, starsForScore } from '../constants/levels';
import { cascadeFeedback, notifyError, notifySuccess, tapLight } from '../utils/haptics';
import { areAdjacent, findAllValidSwaps, isSelectable } from './board';
import {
  canContinue,
  createRun,
  grantRewardedMoves,
  playHammer,
  playRocketBooster,
  playShuffleBooster,
  playSwap,
  playTap,
  type LevelRun,
  type MoveReport,
  type RunStats,
  type RunStatus,
} from './levelRun';
import { Special, type Cell, type FxEvent, type LevelSpec } from './types';

export interface BoardSnapshot {
  cells: readonly Cell[];
  cols: number;
  rows: number;
  bossHp: number;
  bossMaxHp: number;
}

export interface EngineState {
  spec: LevelSpec;
  board: BoardSnapshot;
  movesLeft: number;
  score: number;
  goalProgress: readonly number[];
  status: RunStatus;
  continuesUsed: number;
  /** cumulative stats for this attempt — feeds achievements and daily missions */
  stats: RunStats;
  /** rendered as a transient banner when the board deadlocked and re-dealt */
  shuffling: boolean;
  /** last resolution's FX, for the view to animate */
  fx: readonly FxEvent[];
  /** cascade depth of the last resolution — drives screen shake */
  lastCascade: number;
  /** points the last move earned — drives the floating score popup */
  lastGain: number;
  /**
   * Increments on every published move. Two moves in a row can share a cascade
   * depth, so the view needs a value that always changes to retrigger its FX.
   */
  moveSeq: number;
}

/** Boosters that need the player to pick a target tile. */
export type PendingBooster = 'hammer' | 'rocket' | null;

export interface MatchEngineOptions {
  /**
   * Called only when a targeted booster actually applied. Charging the player up
   * front would eat a hammer for tapping a hole.
   */
  onBoosterConsumed?: (booster: NonNullable<PendingBooster>) => void;
}

const snapshot = (
  run: LevelRun,
  fx: readonly FxEvent[],
  cascade: number,
  shuffling: boolean,
  moveSeq: number,
  gain: number,
): EngineState => ({
  spec: run.spec,
  board: {
    cells: run.board.cells.map((c) => ({ ...c })),
    cols: run.board.cols,
    rows: run.board.rows,
    bossHp: run.board.bossHp,
    bossMaxHp: run.board.bossMaxHp,
  },
  movesLeft: run.movesLeft,
  score: run.score,
  goalProgress: [...run.goalProgress],
  status: run.status,
  continuesUsed: run.continuesUsed,
  stats: { ...run.stats },
  shuffling,
  fx,
  lastCascade: cascade,
  lastGain: gain,
  moveSeq,
});

/** The two cells of a swap the engine refused, so the view can nudge them back. */
export interface RejectedSwap {
  a: number;
  z: number;
  seq: number;
}

export interface UseMatchEngine {
  state: EngineState;
  selected: number | null;
  pendingBooster: PendingBooster;
  /** a legal swap, surfaced after the player has sat still for a while */
  hint: readonly [number, number] | null;
  rejected: RejectedSwap | null;
  /** tap a cell: select, swap with the selection, detonate a special, or aim a booster */
  touchCell: (index: number) => void;
  /** drag a tile onto a neighbour */
  swipe: (from: number, to: number) => void;
  armBooster: (booster: PendingBooster) => void;
  useShuffleBooster: () => boolean;
  continueWithMoves: () => boolean;
  canBuyContinue: boolean;
  restart: () => void;
  stars: number;
}

export function useMatchEngine(
  levelId: number,
  attempt: number,
  options: MatchEngineOptions = {},
): UseMatchEngine {
  const { onBoosterConsumed } = options;
  const spec = useMemo(() => getLevel(levelId), [levelId]);
  const runRef = useRef<LevelRun>(createRun(spec, RULES, attempt));
  const seqRef = useRef(0);
  const [state, setState] = useState<EngineState>(() => snapshot(runRef.current, [], 0, false, 0, 0));
  const [selected, setSelected] = useState<number | null>(null);
  const [pendingBooster, setPendingBooster] = useState<PendingBooster>(null);
  const [hint, setHint] = useState<readonly [number, number] | null>(null);
  const [rejected, setRejected] = useState<RejectedSwap | null>(null);
  const shuffleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const publish = useCallback((report: MoveReport) => {
    const run = runRef.current;
    const cascade = report.result?.cascades ?? 0;
    const fx = report.result?.events ?? [];
    const gain = report.result?.score ?? 0;
    seqRef.current += 1;

    if (run.didShuffle) {
      if (shuffleTimer.current) clearTimeout(shuffleTimer.current);
      shuffleTimer.current = setTimeout(() => {
        setState((s) => ({ ...s, shuffling: false }));
      }, JUICE.shuffleNoticeMs);
    }

    setState(snapshot(run, fx, cascade, run.didShuffle, seqRef.current, gain));

    if (cascade > 0) {
      cascadeFeedback(cascade);
      playCascade(cascade);
    }

    // One accent on top of the chain note, never a pile-up: a forged special
    // outranks the blast that a special makes when it goes off.
    if (fx.some((e) => e.k === 'special')) play('special');
    else if (fx.some((e) => e.k === 'blast')) play('blast');

    if (fx.some((e) => e.k === 'freeze' || e.k === 'thaw')) play('freeze');
    if (fx.some((e) => e.k === 'collect')) play('coin');

    if (run.status === 'won') {
      notifySuccess();
      play('win');
    } else if (run.status === 'lost') {
      notifyError();
      play('lose');
    }
  }, []);

  const commit = useCallback(
    (report: MoveReport): boolean => {
      if (!report.ok) return false;
      publish(report);
      return true;
    },
    [publish],
  );

  /** Any touch means the player is thinking again: retire the hint. */
  const stirred = useCallback(() => setHint(null), []);

  /** An illegal swap is a wrong guess, not a failure — say so and cost nothing. */
  const reject = useCallback((a: number, z: number) => {
    seqRef.current += 1;
    setRejected({ a, z, seq: seqRef.current });
    tapLight();
    play('reject');
  }, []);

  const swipe = useCallback(
    (from: number, to: number) => {
      const run = runRef.current;
      if (run.status !== 'playing' || pendingBooster) return;
      if (!areAdjacent(run.board, from, to)) return;
      stirred();
      setSelected(null);
      if (!commit(playSwap(run, from, to))) reject(from, to);
    },
    [commit, pendingBooster, reject, stirred],
  );

  const touchCell = useCallback(
    (index: number) => {
      const run = runRef.current;
      if (run.status !== 'playing') return;
      stirred();

      // A booster is armed: this tap picks its target.
      if (pendingBooster) {
        const report =
          pendingBooster === 'hammer' ? playHammer(run, index) : playRocketBooster(run, index);
        if (!report.ok) {
          // An illegal target (a hole, a wall) costs nothing and stays armed.
          tapLight();
          return;
        }
        onBoosterConsumed?.(pendingBooster);
        setPendingBooster(null);
        publish(report);
        return;
      }

      const cell = run.board.cells[index];

      if (selected === null) {
        // Tapping a special with nothing selected detonates it.
        if (cell.special !== Special.None && cell.ice === 0) {
          commit(playTap(run, index));
          return;
        }
        if (isSelectable(cell)) {
          setSelected(index);
          tapLight();
          play('select');
        }
        return;
      }

      if (selected === index) {
        setSelected(null);
        return;
      }

      if (areAdjacent(run.board, selected, index)) {
        const from = selected;
        setSelected(null);
        if (!commit(playSwap(run, from, index))) reject(from, index);
        return;
      }

      // Not adjacent — treat it as re-selecting.
      setSelected(isSelectable(cell) ? index : null);
    },
    [commit, onBoosterConsumed, pendingBooster, publish, reject, selected, stirred],
  );

  const armBooster = useCallback((booster: PendingBooster) => {
    setSelected(null);
    setPendingBooster(booster);
  }, []);

  const useShuffleBooster = useCallback(() => commit(playShuffleBooster(runRef.current)), [commit]);

  /** The "+5 moves" rewarded continue. Only valid on a lost run, and bounded. */
  const continueWithMoves = useCallback(() => {
    const run = runRef.current;
    if (!grantRewardedMoves(run, CONTINUE.movesPerRewardedContinue, CONTINUE.maxRewardedContinuesPerAttempt)) {
      return false;
    }
    seqRef.current += 1;
    setState(snapshot(run, [], 0, run.didShuffle, seqRef.current, 0));
    return true;
  }, []);

  const restart = useCallback(() => {
    if (shuffleTimer.current) clearTimeout(shuffleTimer.current);
    runRef.current = createRun(spec, RULES, attempt);
    seqRef.current += 1;
    setSelected(null);
    setPendingBooster(null);
    setHint(null);
    setRejected(null);
    setState(snapshot(runRef.current, [], 0, false, seqRef.current, 0));
  }, [attempt, spec]);

  // The shuffle notice is the one timer that outlives a move; drop it on unmount.
  useEffect(
    () => () => {
      if (shuffleTimer.current) clearTimeout(shuffleTimer.current);
    },
    [],
  );

  /**
   * Coach an idle player. A match-3 board is dense enough that a stuck player
   * usually cannot see the move rather than lacking one — and a player who
   * cannot see a move is a player who closes the app.
   */
  useEffect(() => {
    setHint(null);
    if (state.status !== 'playing' || pendingBooster !== null) return;

    const timer = setTimeout(() => {
      const swaps = findAllValidSwaps(runRef.current.board);
      if (swaps.length > 0) setHint(swaps[0]);
    }, JUICE.hintIdleMs);

    return () => clearTimeout(timer);
  }, [pendingBooster, selected, state.moveSeq, state.status]);

  return {
    state,
    selected,
    pendingBooster,
    hint,
    rejected,
    touchCell,
    swipe,
    armBooster,
    useShuffleBooster,
    continueWithMoves,
    canBuyContinue: canContinue(runRef.current, CONTINUE.maxRewardedContinuesPerAttempt),
    restart,
    stars: starsForScore(spec, state.score),
  };
}
