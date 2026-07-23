/**
 * Hearts, and the countdown to the next one.
 *
 * The countdown is display-only: the truth is `nextLifeAt`, a timestamp. The
 * interval below just re-renders the label, and the store settles the real
 * balance from the clock — so the count is right whether the app was open for
 * an hour or killed for a day.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LIVES } from '../constants/config';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T, formatCountdown } from '../constants/strings';
import { useGameStore } from '../store/gameStore';
import { msUntilNextLife } from '../utils/lives';
import { Icon } from './Icon';

export function LivesBar({ compact = false }: { compact?: boolean }) {
  const lives = useGameStore((s) => s.lives);
  const nextLifeAt = useGameStore((s) => s.nextLifeAt);
  const refreshLives = useGameStore((s) => s.refreshLives);

  const [remaining, setRemaining] = useState(() => msUntilNextLife({ lives, nextLifeAt }));

  useEffect(() => {
    const update = () => {
      const ms = msUntilNextLife({ lives, nextLifeAt });
      setRemaining(ms);
      // The timer hit zero: let the store hand out the heart.
      if (ms <= 0 && lives < LIVES.max) refreshLives();
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [lives, nextLifeAt, refreshLives]);

  const full = lives >= LIVES.max;

  return (
    <View style={[styles.root, compact && styles.compact]}>
      <View style={styles.hearts}>
        {Array.from({ length: LIVES.max }, (_, i) => (
          <Icon
            key={i}
            name={i < lives ? 'heart' : 'heart-outline'}
            size={compact ? 16 : 19}
            color={i < lives ? COLORS.heart : 'rgba(255,255,255,0.2)'}
          />
        ))}
      </View>
      {!compact && (
        <Text style={styles.timer}>
          {full ? T.livesFull : T.nextLifeIn(formatCountdown(remaining))}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: 5,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.hudSurface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  compact: { paddingVertical: 4 },
  hearts: { flexDirection: 'row', gap: 3 },
  timer: { ...TYPE.tiny, color: COLORS.textDim, fontWeight: '600' },
});
