/** Milestones and lifetime stats. Claiming a finished achievement pays coins. */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { play } from '../audio/sfx';
import { BannerAdSlot } from '../components/BannerAdSlot';
import { Icon } from '../components/Icon';
import { SceneBackground } from '../components/SceneBackground';
import { Button, Panel, Pill, ProgressBar } from '../components/ui';
import { ACHIEVEMENTS, achievementProgress } from '../constants/achievements';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { WORLDS } from '../constants/worlds';
import { useGameStore } from '../store/gameStore';
import { notifySuccess } from '../utils/haptics';

export function AchievementsScreen({ onBack }: { onBack: () => void }) {
  const stats = useGameStore((s) => s.stats);
  const claimed = useGameStore((s) => s.claimedAchievements);
  const claimAchievement = useGameStore((s) => s.claimAchievement);
  const coins = useGameStore((s) => s.coins);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <SceneBackground gradient={WORLDS[0].gradient} accent={COLORS.star} seed={41} intensity={0.5} />

      <View style={styles.header}>
        <Button label={T.back} icon="back" variant="ghost" compact onPress={onBack} />
        <Text style={styles.title}>{T.achievements}</Text>
        <Pill icon="coin" value={coins} tint={COLORS.gold} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Panel style={styles.stats}>
          <Text style={styles.sectionTitle}>{T.stats}</Text>
          <View style={styles.statGrid}>
            <Stat label={T.statLevelsCleared} value={stats.levelsCleared} />
            <Stat label={T.statTilesCleared} value={stats.tilesCleared} />
            <Stat label={T.statBestCascade} value={stats.bestCascade} />
            <Stat label={T.statIngredients} value={stats.ingredientsDropped} />
            <Stat label={T.statAdsWatched} value={stats.adsWatched} />
          </View>
        </Panel>

        {ACHIEVEMENTS.map((achievement) => {
          const { current, done } = achievementProgress(achievement, stats);
          const isClaimed = claimed.includes(achievement.id);
          return (
            <Panel key={achievement.id} style={[styles.card, isClaimed && styles.cardClaimed]}>
              <View style={[styles.iconBox, done && styles.iconBoxDone]}>
                <Icon name={achievement.icon} size={26} color={done ? COLORS.success : COLORS.textDim} />
              </View>
              <View style={styles.body}>
                <Text style={styles.name}>{achievement.name}</Text>
                <Text style={styles.desc}>{achievement.description}</Text>
                <ProgressBar
                  value={current}
                  max={achievement.target}
                  tint={done ? COLORS.success : COLORS.star}
                />
              </View>
              {isClaimed ? (
                <View style={styles.claimedMark}>
                  <Icon name="check" size={22} color={COLORS.success} />
                </View>
              ) : (
                <Button
                  label={done ? `+${achievement.reward}` : `${current}/${achievement.target}`}
                  variant={done ? 'gold' : 'ghost'}
                  compact
                  disabled={!done}
                  onPress={() => {
                    if (claimAchievement(achievement.id)) {
                      notifySuccess();
                      play('coin');
                    }
                  }}
                  style={styles.claimButton}
                />
              )}
            </Panel>
          );
        })}
      </ScrollView>

      <BannerAdSlot />
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  title: { ...TYPE.heading, color: COLORS.text },
  scroll: { padding: SPACING.lg, gap: SPACING.md },

  sectionTitle: { ...TYPE.heading, color: COLORS.text, marginBottom: SPACING.md },
  stats: {},
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
  stat: { flexBasis: '45%', flexGrow: 1 },
  statValue: { ...TYPE.title, color: COLORS.star },
  statLabel: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },

  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.md },
  cardClaimed: { opacity: 0.6 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxDone: { borderColor: COLORS.success, backgroundColor: 'rgba(37,224,176,0.12)' },
  body: { flex: 1, gap: 4 },
  name: { ...TYPE.label, color: COLORS.text, fontSize: 15 },
  desc: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },
  claimButton: { minWidth: 78 },
  claimedMark: { width: 78, alignItems: 'center' },
});
