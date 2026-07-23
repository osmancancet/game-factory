/** In-level heads-up display: moves, score, goals, boosters. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BOOSTERS, type BoosterId } from '../constants/boosters';
import { GEM_COLORS, COLORS, RADIUS, SHADOW, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import type { LevelGoal } from '../game/types';
import { tapLight } from '../utils/haptics';
import { Gem } from './Gem';
import { Icon, type IconName } from './Icon';
import { Pill } from './ui';

interface HudProps {
  level: number;
  movesLeft: number;
  score: number;
  goals: readonly LevelGoal[];
  progress: readonly number[];
  isBoss: boolean;
  accent: string;
}

interface GoalVisual {
  icon?: IconName;
  gem?: number;
  text: string;
  tint: string;
}

function goalVisual(goal: LevelGoal): GoalVisual {
  switch (goal.type) {
    case 'collect':
      return { gem: goal.color, text: T.goalCollect(goal.target), tint: GEM_COLORS[goal.color].base };
    case 'jelly':
      return { icon: 'jelly', text: T.goalJelly(goal.target), tint: '#b98cff' };
    case 'crates':
      return { icon: 'crate', text: T.goalCrates(goal.target), tint: '#e7b98a' };
    case 'drop':
      return { icon: 'core', text: T.goalDrop(goal.target), tint: COLORS.gold };
    case 'boss':
      return { icon: 'boss', text: T.goalBoss, tint: '#ff5fa8' };
  }
}

export function HUD({ level, movesLeft, score, goals, progress, isBoss, accent }: HudProps) {
  const low = movesLeft <= 4;

  return (
    <View style={styles.root}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.levelLabel}>{T.level(level)}</Text>
          {isBoss ? (
            <View style={styles.bossTag}>
              <Icon name="boss" size={12} color={accent} />
              <Text style={[styles.bossText, { color: accent }]}>{T.bossFight}</Text>
            </View>
          ) : null}
        </View>

        <View style={[styles.moves, low && styles.movesLow]}>
          <Text style={[styles.movesValue, low && { color: COLORS.danger }]}>{movesLeft}</Text>
          <Text style={styles.movesLabel}>{T.moves.toUpperCase()}</Text>
        </View>

        <Pill icon="star" value={score} tint={COLORS.star} />
      </View>

      <View style={styles.goals}>
        {goals.map((goal, i) => {
          const v = goalVisual(goal);
          const done = progress[i] >= goal.target;
          return (
            <View key={i} style={[styles.goal, done && { borderColor: COLORS.success }]}>
              <View style={styles.goalIcon}>
                {v.gem !== undefined ? (
                  <Gem color={v.gem} size={26} />
                ) : (
                  <Icon name={v.icon ?? 'boss'} size={22} color={v.tint} />
                )}
              </View>
              <View style={styles.goalText}>
                <Text style={styles.goalCount}>
                  {done ? '✓' : `${Math.min(progress[i], goal.target)}/${goal.target}`}
                </Text>
                <Text style={styles.goalCaption} numberOfLines={1}>
                  {v.text}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

interface BoosterBarProps {
  counts: Record<BoosterId, number>;
  armed: BoosterId | null;
  onUse: (id: BoosterId) => void;
  disabled: boolean;
}

export function BoosterBar({ counts, armed, onUse, disabled }: BoosterBarProps) {
  return (
    <View style={styles.boosterBar}>
      {BOOSTERS.map((booster) => {
        const count = counts[booster.id] ?? 0;
        const empty = count <= 0;
        return (
          <Pressable
            key={booster.id}
            disabled={disabled || empty}
            onPress={() => {
              tapLight();
              onUse(booster.id);
            }}
            style={({ pressed }) => [
              styles.booster,
              armed === booster.id && styles.boosterArmed,
              (empty || disabled) && styles.boosterEmpty,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Icon name={booster.icon} size={26} color={armed === booster.id ? COLORS.gold : COLORS.text} />
            <Text style={styles.boosterName}>{booster.name}</Text>
            <View style={[styles.boosterCount, count > 0 && styles.boosterCountFilled]}>
              <Text style={styles.boosterCountText}>{count}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.md },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  levelLabel: { ...TYPE.heading, color: COLORS.text },
  bossTag: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  bossText: { ...TYPE.tiny, letterSpacing: 1.5 },

  moves: {
    alignItems: 'center',
    minWidth: 66,
    paddingVertical: 5,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.hudSurface,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.borderBright,
  },
  movesLow: { borderColor: COLORS.danger },
  movesValue: { fontSize: 26, fontWeight: '900', color: COLORS.text, lineHeight: 29 },
  movesLabel: { ...TYPE.tiny, color: COLORS.textDim, letterSpacing: 1 },

  goals: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.sm },
  goal: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: 7,
    paddingHorizontal: SPACING.lg,
    backgroundColor: COLORS.hudSurface,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  goalIcon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  goalText: { flexShrink: 1 },
  goalCount: { ...TYPE.label, color: COLORS.text, fontSize: 15 },
  goalCaption: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },

  boosterBar: { flexDirection: 'row', gap: SPACING.sm },
  booster: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    ...SHADOW.button,
  },
  boosterArmed: { borderColor: COLORS.gold, backgroundColor: 'rgba(255,201,60,0.16)' },
  boosterEmpty: { opacity: 0.42 },
  boosterName: { ...TYPE.tiny, color: COLORS.textDim },
  boosterCount: {
    position: 'absolute',
    top: 4,
    right: 6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boosterCountFilled: { backgroundColor: COLORS.gold, borderColor: '#ffe9a6' },
  boosterCountText: { color: COLORS.bg, fontSize: 11, fontWeight: '900' },
});
