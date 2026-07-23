/** Title, hearts, daily reward + streak, daily missions. Banner lives at the bottom. */
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { play } from '../audio/sfx';
import { BannerAdSlot } from '../components/BannerAdSlot';
import { Gem } from '../components/Gem';
import { SceneBackground } from '../components/SceneBackground';
import { Icon } from '../components/Icon';
import { LivesBar } from '../components/LivesBar';
import { Button, Panel, Pill, ProgressBar } from '../components/ui';
import { missionDef } from '../constants/dailyMissions';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { WORLDS } from '../constants/worlds';
import { useGameStore } from '../store/gameStore';
import { dayKey } from '../utils/date';
import { notifySuccess } from '../utils/haptics';

interface MenuScreenProps {
  onPlay: () => void;
  onShop: () => void;
  onAchievements: () => void;
}

export function MenuScreen({ onPlay, onShop, onAchievements }: MenuScreenProps) {
  const coins = useGameStore((s) => s.coins);
  const totalStars = useGameStore((s) => s.totalStars());
  const unlockedLevel = useGameStore((s) => s.unlockedLevel);
  const missions = useGameStore((s) => s.missions);
  const streak = useGameStore((s) => s.streak);
  const lastDailyClaim = useGameStore((s) => s.lastDailyClaim);
  const claimDailyReward = useGameStore((s) => s.claimDailyReward);
  const claimMission = useGameStore((s) => s.claimMission);
  const soundOn = useGameStore((s) => s.soundOn);
  const toggleSound = useGameStore((s) => s.toggleSound);

  const [dailyToast, setDailyToast] = useState<number | null>(null);
  const canClaimDaily = lastDailyClaim !== dayKey();

  const claimDaily = useCallback(() => {
    const coinsWon = claimDailyReward();
    if (coinsWon > 0) {
      notifySuccess();
      play('coin');
      setDailyToast(coinsWon);
    }
  }, [claimDailyReward]);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <SceneBackground gradient={WORLDS[0].gradient} accent={WORLDS[0].accent} seed={1} />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.logoRow}>
            <Gem color={0} size={30} />
            <Text style={styles.title}>{T.appName}</Text>
            <Gem color={3} size={30} />
          </View>
          <Text style={styles.tagline}>{T.tagline}</Text>
        </View>

        <View style={styles.statsRow}>
          <Pill icon="star" value={totalStars} tint={COLORS.star} />
          <Pill icon="coin" value={coins} tint={COLORS.gold} />
        </View>

        <LivesBar />

        <Button label={T.play} variant="gold" onPress={onPlay} style={styles.play} />
        <Text style={styles.progressNote}>{T.level(unlockedLevel)}</Text>

        <Panel style={styles.daily}>
          <View style={styles.dailyHeader}>
            <Text style={styles.sectionTitle}>{T.dailyReward}</Text>
            {streak > 0 && <Pill icon="streak" value={T.dailyStreak(streak)} tint="#ff8a3c" />}
          </View>
          {dailyToast !== null ? (
            <View style={styles.coinLine}>
              <Icon name="coin" size={22} color={COLORS.gold} />
              <Text style={styles.dailyToast}>+{dailyToast}</Text>
            </View>
          ) : (
            <Button
              label={canClaimDaily ? T.dailyClaim : T.missionComplete}
              icon={canClaimDaily ? 'gift' : 'check'}
              variant={canClaimDaily ? 'gold' : 'ghost'}
              disabled={!canClaimDaily}
              onPress={claimDaily}
            />
          )}
        </Panel>

        <Panel style={styles.missions}>
          <Text style={styles.sectionTitle}>{T.dailyMissions}</Text>
          {missions.map((mission) => {
            const def = missionDef(mission.id);
            const done = mission.progress >= mission.target;
            return (
              <View key={mission.id} style={styles.mission}>
                <View style={styles.missionIcon}>
                  <Icon name={def.icon} size={22} color={done ? COLORS.success : COLORS.textDim} />
                </View>
                <View style={styles.missionBody}>
                  <Text style={styles.missionLabel}>{def.label(mission.target)}</Text>
                  <ProgressBar
                    value={mission.progress}
                    max={mission.target}
                    tint={done ? COLORS.success : COLORS.star}
                  />
                </View>
                {mission.claimed ? (
                  <View style={styles.missionDone}>
                    <Icon name="check" size={20} color={COLORS.success} />
                  </View>
                ) : (
                  <Button
                    label={done ? `+${mission.reward}` : `${mission.progress}/${mission.target}`}
                    variant={done ? 'gold' : 'ghost'}
                    compact
                    disabled={!done}
                    onPress={() => {
                      if (claimMission(mission.id) > 0) {
                        notifySuccess();
                        play('coin');
                      }
                    }}
                    style={styles.missionButton}
                  />
                )}
              </View>
            );
          })}
        </Panel>

        <View style={styles.navRow}>
          <Button label={T.shop} icon="shop" onPress={onShop} style={styles.navButton} />
          <Button label={T.achievements} icon="trophy" onPress={onAchievements} style={styles.navButton} />
        </View>

        <Button
          label={soundOn ? T.soundOn : T.soundOff}
          icon={soundOn ? 'sound-on' : 'sound-off'}
          variant="ghost"
          onPress={toggleSound}
        />
      </ScrollView>

      <BannerAdSlot />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, gap: SPACING.md, alignItems: 'stretch' },

  hero: { alignItems: 'center', marginTop: SPACING.lg, marginBottom: SPACING.sm },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  title: { ...TYPE.display, color: COLORS.text },
  tagline: { ...TYPE.label, color: COLORS.textDim, marginTop: 4, textAlign: 'center' },

  statsRow: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.sm },
  play: { marginTop: SPACING.sm },
  progressNote: { ...TYPE.tiny, color: COLORS.textDim, textAlign: 'center' },

  sectionTitle: { ...TYPE.heading, color: COLORS.text },
  coinLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm },
  daily: { gap: SPACING.md },
  dailyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dailyToast: { ...TYPE.title, color: COLORS.gold, textAlign: 'center' },

  missions: { gap: SPACING.md },
  mission: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  missionIcon: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  missionBody: { flex: 1, gap: 5 },
  missionLabel: { ...TYPE.label, color: COLORS.text },
  missionButton: { minWidth: 78 },
  missionDone: { width: 78, alignItems: 'center' },

  navRow: { flexDirection: 'row', gap: SPACING.sm },
  navButton: { flex: 1 },
});
