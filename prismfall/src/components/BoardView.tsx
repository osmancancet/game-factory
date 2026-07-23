/**
 * The playfield: tile grid, boss core, gestures, screen shake, and the FX the
 * engine reported.
 *
 * The engine is honest about what happened — it emits `fall`, `spawn`, `clear`,
 * `special`, `blast` and `freeze` events — and this file is the only place that
 * turns them into motion. Nothing here re-derives game state; it reads the story
 * of the last move and plays it back.
 */
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

import { JUICE } from '../constants/config';
import { COLORS, GEM_COLORS, RADIUS, SHADOW, TYPE } from '../constants/theme';

const GLOW = require('../../assets/sprites/glow.png');
const SPARK = require('../../assets/sprites/spark.png');
const RING = require('../../assets/sprites/ring.png');
import type { FxEvent } from '../game/types';
import type { BoardSnapshot, PendingBooster, RejectedSwap } from '../game/useMatchEngine';
import { Icon } from './Icon';
import { Tile } from './Tile';

interface BoardViewProps {
  board: BoardSnapshot;
  size: number;
  selected: number | null;
  pendingBooster: PendingBooster;
  hint: readonly [number, number] | null;
  rejected: RejectedSwap | null;
  fx: readonly FxEvent[];
  cascade: number;
  gain: number;
  /** changes on every move, so identical cascades still retrigger the FX */
  moveSeq: number;
  accent: string;
  onTouchCell: (index: number) => void;
  onSwipe: (from: number, to: number) => void;
}

/** Screen-space point -> cell index, or -1 when the touch is off-board. */
function cellAt(x: number, y: number, cell: number, cols: number, rows: number): number {
  'worklet';
  const c = Math.floor(x / cell);
  const r = Math.floor(y / cell);
  if (c < 0 || c >= cols || r < 0 || r >= rows) return -1;
  return r * cols + c;
}

/* ------------------------------------------------------------- fx decoding */

interface Entry {
  dx: number;
  dy: number;
}

/**
 * Resolves where each tile on the board travelled from during the last move.
 *
 * A tile can move several times in one resolution — fall into a gap, then fall
 * again when a cascade below it clears. The events record each hop, so the chain
 * is walked forward, carrying each tile's *original* position along with it.
 * `spawn` marks a tile that came from off the top of the board.
 */
function decodeEntries(fx: readonly FxEvent[], cols: number, cell: number): Map<number, Entry> {
  const ABOVE = -1;
  const origin = new Map<number, number>(); // destination -> original index (or ABOVE)

  for (const event of fx) {
    if (event.k === 'fall') {
      const from = origin.get(event.from) ?? event.from;
      origin.delete(event.from);
      origin.set(event.to, from);
    } else if (event.k === 'spawn') {
      origin.set(event.idx, ABOVE);
    }
  }

  const entries = new Map<number, Entry>();
  for (const [dest, src] of origin) {
    const destRow = Math.floor(dest / cols);
    const destCol = dest % cols;

    if (src === ABOVE) {
      // Drop it in from just above the top of the board.
      entries.set(dest, { dx: 0, dy: -(destRow + 1) * cell });
      continue;
    }
    const srcRow = Math.floor(src / cols);
    const srcCol = src % cols;
    entries.set(dest, { dx: (srcCol - destCol) * cell, dy: (srcRow - destRow) * cell });
  }
  return entries;
}

/* ----------------------------------------------------------------- bursts */

interface Burst {
  key: string;
  idx: number;
  /** gem colour index, or a negative sentinel: -1 rainbow, -2 core, -3 obsidian */
  color: number;
  frost: boolean;
}

const BURST_TINT: Record<number, string> = {
  [-1]: '#ffffff',
  [-2]: '#ffc93c',
  [-3]: '#8f8ab8',
};

/**
 * A cleared tile's burst: a coloured glow flash with a bright sparkle riding on
 * top and a thin expanding ring. Sprites (tinted white PNGs) rather than a plain
 * fading disc — that is the difference between "a circle shrinks" and "it pops".
 */
function BurstView({ burst, cell, cols }: { burst: Burst; cell: number; cols: number }) {
  const glowScale = useSharedValue(0.5);
  const glowOpacity = useSharedValue(1);
  const ringScale = useSharedValue(0.3);
  const ringOpacity = useSharedValue(0.8);
  const sparkScale = useSharedValue(0.4);
  const sparkOpacity = useSharedValue(1);

  useEffect(() => {
    glowScale.value = withTiming(1.5, { duration: JUICE.burstMs });
    glowOpacity.value = withTiming(0, { duration: JUICE.burstMs });
    ringScale.value = withTiming(2.1, { duration: JUICE.burstMs });
    ringOpacity.value = withTiming(0, { duration: JUICE.burstMs * 0.8 });
    sparkScale.value = withSequence(
      withTiming(1.3, { duration: JUICE.burstMs * 0.45 }),
      withTiming(0.6, { duration: JUICE.burstMs * 0.55 }),
    );
    sparkOpacity.value = withTiming(0, { duration: JUICE.burstMs });
  }, [glowScale, glowOpacity, ringScale, ringOpacity, sparkScale, sparkOpacity]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glowOpacity.value,
    transform: [{ scale: glowScale.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));
  const sparkStyle = useAnimatedStyle(() => ({
    opacity: sparkOpacity.value,
    transform: [{ scale: sparkScale.value }],
  }));

  const tint = burst.frost
    ? '#dff7ff'
    : burst.color >= 0
      ? GEM_COLORS[burst.color].light
      : (BURST_TINT[burst.color] ?? '#ffffff');

  const box = {
    position: 'absolute' as const,
    left: (burst.idx % cols) * cell,
    top: Math.floor(burst.idx / cols) * cell,
    width: cell,
    height: cell,
  };
  const fill = { width: '100%' as const, height: '100%' as const };

  return (
    <View pointerEvents="none" style={box}>
      <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
        <Image source={GLOW} tintColor={tint} contentFit="contain" style={fill} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, ringStyle]}>
        <Image source={RING} tintColor={tint} contentFit="contain" style={fill} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, sparkStyle]}>
        <Image source={SPARK} tintColor="#ffffff" contentFit="contain" style={fill} />
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------ score popup */

function ScorePopup({ gain, cascade }: { gain: number; cascade: number }) {
  const rise = useSharedValue(0);
  const fade = useSharedValue(0);

  useEffect(() => {
    rise.value = withTiming(-34, { duration: JUICE.scorePopupMs });
    fade.value = withSequence(
      withTiming(1, { duration: 110 }),
      withTiming(1, { duration: JUICE.scorePopupMs - 340 }),
      withTiming(0, { duration: 230 }),
    );
  }, [fade, rise]);

  const style = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateY: rise.value }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.popup, style]}>
      <Text style={styles.popupScore}>+{gain}</Text>
      {cascade > 1 && <Text style={styles.popupCascade}>×{cascade} ZİNCİR</Text>}
    </Animated.View>
  );
}

/* -------------------------------------------------------------- boss core */

function BossCore({
  board,
  cell,
  accent,
}: {
  board: BoardSnapshot;
  cell: number;
  accent: string;
}) {
  const indices = board.cells.map((c, i) => (c.boss ? i : -1)).filter((i) => i >= 0);
  if (indices.length === 0 || board.bossMaxHp <= 0) return null;

  const rowsOf = indices.map((i) => Math.floor(i / board.cols));
  const colsOf = indices.map((i) => i % board.cols);
  const top = Math.min(...rowsOf) * cell;
  const left = Math.min(...colsOf) * cell;
  const width = (Math.max(...colsOf) - Math.min(...colsOf) + 1) * cell;
  const height = (Math.max(...rowsOf) - Math.min(...rowsOf) + 1) * cell;
  const pct = Math.max(0, board.bossHp / board.bossMaxHp);

  return (
    <View
      style={[styles.boss, { top, left, width, height, borderColor: accent, shadowColor: accent }]}
      pointerEvents="none"
    >
      <Icon name="boss" size={height * 0.34} color={accent} />
      <View style={styles.bossBarTrack}>
        <View style={[styles.bossBarFill, { width: `${pct * 100}%`, backgroundColor: accent }]} />
      </View>
      <Text style={styles.bossHp}>
        {board.bossHp}/{board.bossMaxHp}
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ board */

function BoardViewInner({
  board,
  size,
  selected,
  pendingBooster,
  hint,
  rejected,
  fx,
  cascade,
  gain,
  moveSeq,
  accent,
  onTouchCell,
  onSwipe,
}: BoardViewProps) {
  const cell = size / board.cols;
  const shake = useSharedValue(0);
  const [bursts, setBursts] = useState<Burst[]>([]);

  const entries = useMemo(() => decodeEntries(fx, board.cols, cell), [board.cols, cell, fx]);

  const popped = useMemo(() => {
    const set = new Set<number>();
    for (const event of fx) if (event.k === 'special') set.add(event.idx);
    return set;
  }, [fx]);

  // Screen shake scales with the chain the player just pulled off.
  useEffect(() => {
    if (cascade <= 1) return;
    const amplitude = Math.min(cascade / JUICE.shakeFullAtCascade, 1) * JUICE.shakeMaxPx;
    shake.value = withSequence(
      withTiming(amplitude, { duration: 40 }),
      withTiming(-amplitude, { duration: 60 }),
      withTiming(0, { duration: 70 }),
    );
    // moveSeq is the trigger; cascade is only the amplitude.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveSeq]);

  // One burst per cleared tile, a frost puff where the boss struck, a golden
  // flash where a prism core left the board, and a shard where obsidian gave.
  //
  // The key is seeded by the event's position in the fx stream, not by the cell
  // index: one resolution legitimately clears the same cell more than once (a
  // tile clears, a new tile falls into that cell and clears again in the same
  // cascade), and `${moveSeq}c${idx}` would collide on it. React warns loudly
  // about duplicate keys and drops one of the bursts — the simulator caught this.
  useEffect(() => {
    const clears: Burst[] = [];
    fx.forEach((event, n) => {
      const key = `${moveSeq}-${n}`;
      if (event.k === 'clear') {
        clears.push({ key, idx: event.idx, color: event.color, frost: false });
      } else if (event.k === 'freeze' || event.k === 'thaw') {
        clears.push({ key, idx: event.idx, color: -1, frost: true });
      } else if (event.k === 'collect') {
        clears.push({ key, idx: event.idx, color: -2, frost: false });
      } else if (event.k === 'stone' && event.left === 0) {
        clears.push({ key, idx: event.idx, color: -3, frost: false });
      }
    });
    if (clears.length === 0) return;

    // A rainbow+rainbow clears the whole board; drawing 64 fading circles buys
    // nothing, so the effect is capped rather than allowed to spike a frame.
    const batch = clears.slice(0, JUICE.maxBursts);
    const keys = new Set(batch.map((b) => b.key));
    setBursts((current) => [...current, ...batch]);

    const timer = setTimeout(
      () => setBursts((current) => current.filter((b) => !keys.has(b.key))),
      JUICE.burstMs + 60,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveSeq]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value }, { translateY: shake.value * 0.4 }],
  }));

  const handleTap = useCallback(
    (index: number) => {
      if (index >= 0) onTouchCell(index);
    },
    [onTouchCell],
  );

  const handleSwipe = useCallback(
    (from: number, to: number) => {
      if (from >= 0 && to >= 0 && from !== to) onSwipe(from, to);
    },
    [onSwipe],
  );

  const tap = Gesture.Tap()
    .maxDistance(cell * 0.4)
    .onEnd((e) => {
      const index = cellAt(e.x, e.y, cell, board.cols, board.rows);
      runOnJS(handleTap)(index);
    });

  const pan = Gesture.Pan()
    .minDistance(cell * 0.3)
    .onEnd((e) => {
      const from = cellAt(e.x, e.y, cell, board.cols, board.rows);
      if (from < 0) return;
      // Snap the drag to the dominant axis so a diagonal never swaps twice.
      const horizontal = Math.abs(e.translationX) > Math.abs(e.translationY);
      const dx = horizontal ? Math.sign(e.translationX) : 0;
      const dy = horizontal ? 0 : Math.sign(e.translationY);
      const r = Math.floor(from / board.cols) + dy;
      const c = (from % board.cols) + dx;
      if (r < 0 || r >= board.rows || c < 0 || c >= board.cols) return;
      runOnJS(handleSwipe)(from, r * board.cols + c);
    });

  const gesture = Gesture.Exclusive(pan, tap);
  const aiming = pendingBooster !== null;

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={[
          styles.board,
          SHADOW.glow(accent),
          { width: size, height: cell * board.rows, borderColor: accent },
          aiming && styles.aiming,
          shakeStyle,
        ]}
      >
        <LinearGradient
          colors={['#171433', '#0c0a1c', '#080611']}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Empty cell sockets — an embossed inset per cell so the grid reads as
            carved into the board even mid-fall. */}
        {board.cells.map((c, i) =>
          c.hole || c.boss ? null : (
            <View
              key={`s${i}`}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (i % board.cols) * cell + cell * 0.05,
                top: Math.floor(i / board.cols) * cell + cell * 0.05,
                width: cell * 0.9,
                height: cell * 0.9,
                borderRadius: RADIUS.sm,
                backgroundColor:
                  ((i % board.cols) + Math.floor(i / board.cols)) % 2 === 0
                    ? 'rgba(255,255,255,0.04)'
                    : 'rgba(0,0,0,0.18)',
              }}
            />
          ),
        )}

        {/* Top sheen across the whole board — a glass surface catching light. */}
        <LinearGradient
          colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.35 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {board.cells.map((c, i) => {
          const entry = entries.get(i);
          const nudged = rejected !== null && (rejected.a === i || rejected.z === i);
          return (
            <Tile
              key={i}
              cell={c}
              size={cell}
              x={(i % board.cols) * cell}
              y={Math.floor(i / board.cols) * cell}
              selected={selected === i}
              // Boosters refuse holes, the boss core and prism cores, so don't
              // light those up as if a tap would do something.
              targetable={aiming && !c.hole && !c.boss && !c.ingredient}
              hinted={hint !== null && (hint[0] === i || hint[1] === i)}
              entryDx={entry?.dx ?? 0}
              entryDy={entry?.dy ?? 0}
              entrySeq={entry ? moveSeq : 0}
              popSeq={popped.has(i) ? moveSeq : 0}
              nudgeSeq={nudged ? rejected.seq : 0}
            />
          );
        })}

        <BossCore board={board} cell={cell} accent={accent} />

        {bursts.map((burst) => (
          <BurstView key={burst.key} burst={burst} cell={cell} cols={board.cols} />
        ))}

        {gain > 0 && <ScorePopup key={moveSeq} gain={gain} cascade={cascade} />}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  board: {
    borderRadius: RADIUS.lg,
    borderWidth: 3,
    overflow: 'hidden',
  },
  aiming: { borderColor: COLORS.gold, borderWidth: 4 },
  socketShade: { ...StyleSheet.absoluteFill, opacity: 0.5 },

  burst: { position: 'absolute' },

  popup: {
    position: 'absolute',
    alignSelf: 'center',
    top: '38%',
    alignItems: 'center',
  },
  popupScore: {
    ...TYPE.display,
    fontSize: 34,
    color: COLORS.star,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 8,
  },
  popupCascade: {
    ...TYPE.label,
    color: COLORS.success,
    letterSpacing: 1.4,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 6,
  },

  boss: {
    position: 'absolute',
    backgroundColor: 'rgba(20,0,30,0.92)',
    borderWidth: 2.5,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bossBarTrack: {
    width: '78%',
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: RADIUS.pill,
    marginTop: 4,
    overflow: 'hidden',
  },
  bossBarFill: { height: '100%', borderRadius: RADIUS.pill },
  bossHp: { color: COLORS.text, fontSize: 10, fontWeight: '800', marginTop: 2 },
});

export const BoardView = memo(BoardViewInner);
