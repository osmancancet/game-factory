/**
 * The scrolling level map — eight worlds, fifteen levels each, boss at the end.
 *
 * The path winds so the eye follows it, the next playable node pulses, and the
 * map opens scrolled to wherever the player left off. Locked worlds stay visible
 * (and greyed) because seeing what is next is most of why anyone keeps going.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Pressable } from 'react-native';

import { LEVELS_PER_WORLD } from '../constants/config';
import { getLevel, levelsOfWorld } from '../constants/levels';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { WORLDS, getWorld } from '../constants/worlds';
import { useGameStore } from '../store/gameStore';
import { tapLight } from '../utils/haptics';
import { Icon } from '../components/Icon';
import { SceneBackground } from '../components/SceneBackground';
import { Button, Pill, StarRow } from '../components/ui';
import { LivesBar } from '../components/LivesBar';

const NODE = 62;
const ROW_HEIGHT = 96;
/** Header + padding around each world block, used to aim the opening scroll. */
const WORLD_CHROME = 108;
const STARS_PER_WORLD = LEVELS_PER_WORLD * 3;

interface MapScreenProps {
  onPlay: (levelId: number) => void;
  onBack: () => void;
}

function LevelNode({
  levelId,
  unlocked,
  isNext,
  stars,
  accent,
  onPress,
}: {
  levelId: number;
  unlocked: boolean;
  isNext: boolean;
  stars: number;
  accent: string;
  onPress: () => void;
}) {
  const spec = getLevel(levelId);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!isNext) {
      cancelAnimation(pulse);
      pulse.value = 1;
      return;
    }
    pulse.value = withRepeat(
      withSequence(withTiming(1.08, { duration: 620 }), withTiming(1, { duration: 620 })),
      -1,
      false,
    );
    // An infinite repeat must be stopped by hand, or it runs on for the mount.
    return () => cancelAnimation(pulse);
  }, [isNext, pulse]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: isNext ? pulse.value : 1 }] }));

  return (
    <Animated.View style={style}>
      <Pressable
        disabled={!unlocked}
        accessibilityRole="button"
        accessibilityLabel={`${T.level(levelId)}${unlocked ? '' : ` — ${T.locked}`}`}
        onPress={() => {
          tapLight();
          onPress();
        }}
        style={({ pressed }) => [
          styles.node,
          spec.isBoss && styles.bossNode,
          { borderColor: unlocked ? accent : COLORS.border },
          !unlocked && styles.nodeLocked,
          pressed && { transform: [{ scale: 0.95 }] },
        ]}
      >
        {unlocked ? (
          <>
            {spec.isBoss ? (
              <Icon name="crown" size={30} color={accent} />
            ) : (
              <Text style={styles.nodeLabel}>{levelId}</Text>
            )}
            {stars > 0 && (
              <View style={styles.nodeStars}>
                <StarRow stars={stars} size={10} />
              </View>
            )}
          </>
        ) : (
          <Icon name="lock" size={22} color={COLORS.textFaint} />
        )}
      </Pressable>
    </Animated.View>
  );
}

export function MapScreen({ onPlay, onBack }: MapScreenProps) {
  const { width } = useWindowDimensions();
  const unlockedLevel = useGameStore((s) => s.unlockedLevel);
  const records = useGameStore((s) => s.records);
  const coins = useGameStore((s) => s.coins);
  const totalStars = useGameStore((s) => s.totalStars());
  const scrollRef = useRef<ScrollView>(null);
  const [ready, setReady] = useState(false);

  // A winding path: three columns, alternating direction down the map.
  const columnFor = useCallback(
    (index: number): number => {
      const lane = index % 4;
      const offsets = [0.5, 0.22, 0.5, 0.78];
      return offsets[lane] * (width - NODE - SPACING.xl * 2) + SPACING.xl;
    },
    [width],
  );

  const currentWorld = Math.min(WORLDS.length, Math.floor((unlockedLevel - 1) / LEVELS_PER_WORLD) + 1);
  const indexInWorld = ((unlockedLevel - 1) % LEVELS_PER_WORLD) + 1;

  /**
   * The map is built bottom-up (world 8 at the top, level 1 at the very bottom)
   * so scrolling upward reads as climbing. Open it on the player's next level:
   * skip the worlds stacked above theirs, then walk down to their row.
   */
  const onLayoutReady = useCallback(() => {
    if (ready) return;
    setReady(true);
    const blockHeight = LEVELS_PER_WORLD * ROW_HEIGHT + WORLD_CHROME;
    const worldsAbove = WORLDS.length - currentWorld;
    const rowsIntoWorld = LEVELS_PER_WORLD - indexInWorld;
    const y = Math.max(0, worldsAbove * blockHeight + rowsIntoWorld * ROW_HEIGHT - ROW_HEIGHT * 2);
    scrollRef.current?.scrollTo({ y, animated: false });
  }, [currentWorld, indexInWorld, ready]);

  const starsInWorld = useCallback(
    (world: number): number => {
      let sum = 0;
      for (let i = 1; i <= LEVELS_PER_WORLD; i += 1) {
        sum += records[(world - 1) * LEVELS_PER_WORLD + i]?.stars ?? 0;
      }
      return sum;
    },
    [records],
  );

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <SceneBackground
        gradient={getWorld(currentWorld).gradient}
        accent={getWorld(currentWorld).accent}
        seed={currentWorld + 20}
        intensity={0.6}
      />
      <View style={styles.header}>
        <Button label={T.back} icon="back" variant="ghost" compact onPress={onBack} />
        <LivesBar compact />
        <View style={styles.headerRight}>
          <Pill icon="star" value={totalStars} tint={COLORS.star} />
          <Pill icon="coin" value={coins} tint={COLORS.gold} />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        onLayout={onLayoutReady}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Deepest world at the top, so scrolling *down* walks back to level 1. */}
        {[...WORLDS].reverse().map((world) => {
          const worldUnlocked = unlockedLevel > (world.id - 1) * LEVELS_PER_WORLD;
          const levels = [...levelsOfWorld(world.id)].reverse();

          return (
            <View key={world.id} style={styles.world}>
              <LinearGradient colors={world.gradient} style={styles.worldBg} pointerEvents="none" />

              <View style={styles.worldHeader}>
                <View style={[styles.worldIcon, { borderColor: world.accent }, !worldUnlocked && styles.dim]}>
                  <Icon name={world.icon} size={24} color={world.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.worldName, !worldUnlocked && styles.dim]}>{world.name}</Text>
                  <Text style={styles.worldTag}>
                    {worldUnlocked ? world.tagline : T.locked}
                  </Text>
                </View>
                <Pill icon="star" value={`${starsInWorld(world.id)}/${STARS_PER_WORLD}`} tint={COLORS.star} />
              </View>

              {levels.map((spec) => {
                const unlocked = spec.id <= unlockedLevel;
                const isNext = spec.id === unlockedLevel;
                return (
                  <View
                    key={spec.id}
                    style={[styles.row, { paddingLeft: columnFor(spec.indexInWorld - 1) }]}
                  >
                    <LevelNode
                      levelId={spec.id}
                      unlocked={unlocked}
                      isNext={isNext}
                      stars={records[spec.id]?.stars ?? 0}
                      accent={getWorld(spec.world).accent}
                      onPress={() => onPlay(spec.id)}
                    />
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  headerRight: { flexDirection: 'row', gap: SPACING.sm },

  scroll: { paddingBottom: SPACING.xl },
  world: { paddingVertical: SPACING.lg, borderRadius: RADIUS.lg, overflow: 'hidden', marginBottom: SPACING.md },
  worldBg: { ...StyleSheet.absoluteFill },
  worldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
  },
  worldIcon: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  worldName: { ...TYPE.heading, color: COLORS.text },
  worldTag: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },
  dim: { opacity: 0.45 },

  row: { height: ROW_HEIGHT, justifyContent: 'center' },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    borderWidth: 2.5,
    backgroundColor: 'rgba(10,10,20,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bossNode: { borderRadius: RADIUS.md, width: NODE + 10, height: NODE + 10 },
  nodeLocked: { backgroundColor: 'rgba(10,10,20,0.55)' },
  nodeLabel: { ...TYPE.heading, color: COLORS.text, fontSize: 21 },
  nodeStars: { position: 'absolute', bottom: 4 },
});
