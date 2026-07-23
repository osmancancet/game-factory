/** Spend coins on boosters. No real-money IAP — the game monetises purely through ads. */
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { play } from '../audio/sfx';
import { BannerAdSlot } from '../components/BannerAdSlot';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/Icon';
import { SceneBackground } from '../components/SceneBackground';
import { Button, Panel, Pill } from '../components/ui';
import { BOOSTERS } from '../constants/boosters';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { WORLDS } from '../constants/worlds';
import { useGameStore } from '../store/gameStore';
import { notifySuccess, notifyWarning } from '../utils/haptics';

const EARN_TIPS: { icon: IconName; text: string }[] = [
  { icon: 'star', text: T.shopEarnLevels },
  { icon: 'play-ad', text: T.shopEarnDouble },
  { icon: 'gift', text: T.shopEarnDaily },
];

export function ShopScreen({ onBack }: { onBack: () => void }) {
  const coins = useGameStore((s) => s.coins);
  const owned = useGameStore((s) => s.boosters);
  const buyBooster = useGameStore((s) => s.buyBooster);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <SceneBackground gradient={WORLDS[0].gradient} accent={COLORS.gold} seed={40} intensity={0.5} />

      <View style={styles.header}>
        <Button label={T.back} icon="back" variant="ghost" compact onPress={onBack} />
        <Text style={styles.title}>{T.shop}</Text>
        <Pill icon="coin" value={coins} tint={COLORS.gold} />
      </View>

      <View style={styles.content}>
        {BOOSTERS.map((booster) => {
          const affordable = coins >= booster.cost;
          return (
            <Panel key={booster.id} style={styles.card}>
              <View style={styles.iconBox}>
                <Icon name={booster.icon} size={30} color={COLORS.text} />
              </View>
              <View style={styles.body}>
                <Text style={styles.name}>
                  {booster.name} <Text style={styles.owned}>×{owned[booster.id] ?? 0}</Text>
                </Text>
                <Text style={styles.desc}>{booster.description}</Text>
              </View>
              <Button
                label={`${booster.cost}`}
                icon="coin"
                compact
                variant={affordable ? 'gold' : 'ghost'}
                disabled={!affordable}
                onPress={() => {
                  if (buyBooster(booster.id, booster.cost)) {
                    notifySuccess();
                    play('coin');
                  } else {
                    notifyWarning();
                  }
                }}
              />
            </Panel>
          );
        })}

        <Panel style={styles.earnPanel}>
          <Text style={styles.earnTitle}>{T.shopEarnTitle}</Text>
          {EARN_TIPS.map((tip) => (
            <View key={tip.icon} style={styles.earnRow}>
              <View style={styles.earnIcon}>
                <Icon name={tip.icon} size={18} color={COLORS.gold} />
              </View>
              <Text style={styles.earnText}>{tip.text}</Text>
            </View>
          ))}
        </Panel>
      </View>

      <BannerAdSlot />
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
    paddingVertical: SPACING.sm,
  },
  title: { ...TYPE.heading, color: COLORS.text },
  content: { flex: 1, justifyContent: 'center', padding: SPACING.lg, gap: SPACING.md },
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.md },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  name: { ...TYPE.heading, color: COLORS.text },
  owned: { ...TYPE.label, color: COLORS.textDim },
  desc: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },

  earnPanel: { marginTop: SPACING.md, gap: SPACING.sm },
  earnTitle: { ...TYPE.heading, color: COLORS.text, marginBottom: 2 },
  earnRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  earnIcon: { width: 24, alignItems: 'center' },
  earnText: { ...TYPE.label, color: COLORS.textDim, flexShrink: 1 },
});
