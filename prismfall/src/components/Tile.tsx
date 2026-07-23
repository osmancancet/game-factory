/**
 * One board cell.
 *
 * The board is 64 cells and only changes on a move, so React re-renders it — but
 * every *animation* runs on shared values, i.e. on the Reanimated UI thread.
 * Nothing here animates by re-rendering.
 *
 * A tile's motion is described by props, not inferred:
 *   `entry`   where this tile came from (a cell above, or off the top of the board)
 *   `popSeq`  a special was just forged here
 *   `nudgeSeq` the player tried an illegal swap involving this cell
 *   `hinted`  the game is pointing at this cell
 *
 * Each carries a sequence number rather than a boolean, because two moves in a
 * row can produce an identical fall, and an effect keyed on the value alone
 * would never fire the second time.
 */
import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { JUICE } from '../constants/config';
import { COLORS, RADIUS } from '../constants/theme';
import { Special, type Cell } from '../game/types';
import { Gem, RainbowGem } from './Gem';
import { Icon, type IconName } from './Icon';

interface TileProps {
  cell: Cell;
  size: number;
  x: number;
  y: number;
  selected: boolean;
  targetable: boolean;
  hinted: boolean;
  entryDx: number;
  entryDy: number;
  entrySeq: number;
  popSeq: number;
  nudgeSeq: number;
}

const SPECIAL_ICON: Partial<Record<Special, IconName>> = {
  [Special.RocketH]: 'rocket-h',
  [Special.RocketV]: 'rocket-v',
  [Special.Bomb]: 'bomb',
};

function TileView({
  cell,
  size,
  x,
  y,
  selected,
  targetable,
  hinted,
  entryDx,
  entryDy,
  entrySeq,
  popSeq,
  nudgeSeq,
}: TileProps) {
  const fallX = useSharedValue(0);
  const fallY = useSharedValue(0);
  const nudge = useSharedValue(0);
  const pop = useSharedValue(1);
  const glow = useSharedValue(0);
  const hintPulse = useSharedValue(0);

  useEffect(() => {
    if (entrySeq <= 0) return;
    fallX.value = entryDx;
    fallY.value = entryDy;
    const cells = Math.max(1, Math.abs(entryDy) / Math.max(size, 1));
    const duration = Math.min(JUICE.fallMsMax, 70 + cells * JUICE.fallMsPerCell);
    const easing = Easing.in(Easing.quad);
    fallX.value = withTiming(0, { duration, easing });
    fallY.value = withSequence(
      withTiming(size * 0.05, { duration, easing }),
      withSpring(0, { damping: 14, stiffness: 340 }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrySeq]);

  useEffect(() => {
    if (popSeq <= 0) return;
    pop.value = withSequence(
      withTiming(1.22, { duration: JUICE.popMs / 2 }),
      withSpring(1, { damping: 9, stiffness: 260 }),
    );
  }, [pop, popSeq]);

  useEffect(() => {
    if (nudgeSeq <= 0) return;
    const amp = JUICE.wigglePx;
    nudge.value = withSequence(
      withTiming(amp, { duration: 55 }),
      withTiming(-amp, { duration: 70 }),
      withTiming(0, { duration: 55 }),
    );
  }, [nudge, nudgeSeq]);

  useEffect(() => {
    glow.value = withTiming(selected || targetable ? 1 : 0, { duration: 140 });
  }, [glow, selected, targetable]);

  useEffect(() => {
    if (!hinted) {
      cancelAnimation(hintPulse);
      hintPulse.value = withTiming(0, { duration: 160 });
      return;
    }
    hintPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: JUICE.hintPulseMs / 2 }),
        withTiming(0, { duration: JUICE.hintPulseMs / 2 }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(hintPulse);
  }, [hintPulse, hinted]);

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: fallX.value + nudge.value },
      { translateY: fallY.value },
      { scale: pop.value * (1 + glow.value * 0.08 + hintPulse.value * 0.12) },
    ],
  }));

  const hintStyle = useAnimatedStyle(() => ({ opacity: hintPulse.value }));

  if (cell.hole) return null;

  const box = { left: x, top: y, width: size, height: size };
  const pad = size * 0.08;
  const inner = size - pad * 2;

  /* ------------------------------------------------------------- blockers */

  if (cell.crate > 0) {
    return (
      <Blocker
        box={box}
        pad={pad}
        icon="crate"
        grad={['#7a5330', '#4a3118']}
        edge="#2c1c0e"
        tint="#f0cfa0"
        hp={cell.crate}
        size={inner}
      />
    );
  }

  if (cell.stone > 0) {
    return (
      <Blocker
        box={box}
        pad={pad}
        icon="obsidian"
        grad={['#322c4e', '#161226']}
        edge="#0a0814"
        tint="#b3aede"
        hp={cell.stone}
        size={inner}
        sharp
      />
    );
  }

  if (cell.boss) return null; // drawn as one panel by BossCore

  /* ------------------------------------------------------------- content */

  const isRainbow = cell.special === Special.Rainbow;
  const empty = cell.color < 0 && !isRainbow && !cell.ingredient;

  return (
    <View style={[styles.cell, box]} pointerEvents="none">
      {cell.jelly > 0 && <View style={[styles.jelly, { borderRadius: RADIUS.sm }]} />}

      {!empty && (
        <Animated.View style={[styles.content, contentStyle]}>
          {cell.ingredient ? (
            <LinearGradient
              colors={['#fff2c2', '#ffcf47', '#b5791a']}
              start={{ x: 0.3, y: 0.1 }}
              end={{ x: 0.7, y: 1 }}
              style={[styles.core, { width: inner, height: inner, borderRadius: inner / 2 }]}
            >
              <Icon name="core" size={inner * 0.6} color="#6a4a0a" />
            </LinearGradient>
          ) : isRainbow ? (
            <RainbowGem size={inner} />
          ) : (
            <Gem color={cell.color} size={inner} />
          )}

          {cell.special !== Special.None && !isRainbow && (
            <View style={styles.specialBadge} pointerEvents="none">
              <Icon name={SPECIAL_ICON[cell.special] ?? 'bomb'} size={inner * 0.5} color="#fff" />
            </View>
          )}
        </Animated.View>
      )}

      {cell.ice > 0 && (
        <View style={[styles.ice, { borderRadius: RADIUS.sm }]}>
          <Icon name="snowflake" size={size * 0.44} color="#eaffff" />
        </View>
      )}

      {selected && <View style={[styles.selection, { borderRadius: RADIUS.md }]} />}
      {hinted && (
        <Animated.View style={[styles.hint, { borderRadius: RADIUS.md }, hintStyle]} pointerEvents="none" />
      )}
    </View>
  );
}

/* --------------------------------------------------------------- pieces */

function Blocker({
  box,
  pad,
  icon,
  grad,
  edge,
  tint,
  hp,
  size,
  sharp,
}: {
  box: { left: number; top: number; width: number; height: number };
  pad: number;
  icon: IconName;
  grad: [string, string];
  edge: string;
  tint: string;
  hp: number;
  size: number;
  sharp?: boolean;
}) {
  const radius = sharp ? 4 : RADIUS.sm;
  return (
    <View style={[styles.cell, box]} pointerEvents="none">
      <LinearGradient
        colors={grad}
        start={{ x: 0.3, y: 0 }}
        end={{ x: 0.7, y: 1 }}
        style={[styles.blocker, { margin: pad, borderColor: edge, borderRadius: radius }]}
      >
        {/* Top bevel highlight — a lit top edge gives the block volume. */}
        <View style={[styles.blockerBevel, { borderRadius: radius }]} />
        <Icon name={icon} size={size * 0.5} color={tint} />
        {hp > 1 && (
          <View style={styles.hpBadge}>
            <Text style={styles.hpText}>{hp}</Text>
          </View>
        )}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  cell: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },

  core: {
    backgroundColor: '#2a2410',
    borderWidth: 2.5,
    borderColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: COLORS.gold,
    shadowOpacity: 0.7,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  specialBadge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },

  jelly: {
    ...StyleSheet.absoluteFill,
    margin: 2,
    backgroundColor: 'rgba(168,120,255,0.34)',
    borderWidth: 1.5,
    borderColor: 'rgba(213,189,255,0.55)',
  },
  ice: {
    ...StyleSheet.absoluteFill,
    margin: 1,
    backgroundColor: 'rgba(190,235,255,0.4)',
    borderWidth: 2,
    borderColor: 'rgba(230,250,255,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selection: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: COLORS.gold,
  },
  hint: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: COLORS.success,
  },

  blocker: {
    flex: 1,
    alignSelf: 'stretch',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  blockerBevel: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  hpBadge: {
    position: 'absolute',
    right: 2,
    bottom: 1,
    minWidth: 15,
    paddingHorizontal: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  hpText: { color: '#fff', fontSize: 10, fontWeight: '900', textAlign: 'center' },
});

/** The board re-renders every move; only cells that actually changed should repaint. */
export const Tile = memo(TileView, (a, z) => {
  const c1 = a.cell;
  const c2 = z.cell;
  return (
    c1.color === c2.color &&
    c1.special === c2.special &&
    c1.ice === c2.ice &&
    c1.jelly === c2.jelly &&
    c1.crate === c2.crate &&
    c1.stone === c2.stone &&
    c1.ingredient === c2.ingredient &&
    c1.hole === c2.hole &&
    c1.boss === c2.boss &&
    a.selected === z.selected &&
    a.targetable === z.targetable &&
    a.hinted === z.hinted &&
    a.popSeq === z.popSeq &&
    a.nudgeSeq === z.nudgeSeq &&
    a.entrySeq === z.entrySeq &&
    a.size === z.size &&
    a.x === z.x &&
    a.y === z.y
  );
});
