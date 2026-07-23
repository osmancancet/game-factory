/**
 * The one dialog behind all four rewarded placements.
 *
 * It owns the whole interaction: disable the button while the ad is in flight,
 * fold `unavailable` into a granted reward per AD_POLICY, and hand the caller a
 * single boolean. Screens never touch AdManager directly, so no screen can
 * forget to handle a dismissed ad or a missing SDK.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';

import { requestReward } from '../ads/AdManager';
import { adsAvailable } from '../ads/native';
import type { RewardedPlacement } from '../ads/adConfig';
import { COLORS, RADIUS, SPACING, TYPE } from '../constants/theme';
import { T } from '../constants/strings';
import { useGameStore } from '../store/gameStore';
import { Icon, type IconName } from './Icon';
import { Button, Panel } from './ui';

export interface RewardedOfferProps {
  visible: boolean;
  placement: RewardedPlacement;
  title: string;
  body: string;
  cta: string;
  icon: IconName;
  tint?: string;
  /** label for the decline button; omit to hide it (e.g. out-of-lives has a Back instead) */
  declineLabel?: string;
  onGranted: () => void;
  onDeclined: () => void;
}

export function RewardedOffer({
  visible,
  placement,
  title,
  body,
  cta,
  icon,
  tint = COLORS.gold,
  declineLabel = T.skip,
  onGranted,
  onDeclined,
}: RewardedOfferProps) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const addStats = useGameStore((s) => s.addStats);

  /**
   * An ad can be on screen for half a minute. If the player leaves the level
   * meanwhile, this dialog unmounts — and resolving then would grant a heart or
   * launch a level they already walked away from.
   */
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const watch = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);

    const { granted, outcome } = await requestReward(placement);
    if (!mounted.current) return;

    if (outcome === 'earned') addStats({ adsWatched: 1 });
    if (outcome === 'unavailable' && granted) setNotice(T.adUnavailable);

    setBusy(false);
    if (granted) onGranted();
    // A dismissed (or refused-as-busy) ad leaves the dialog up so they can retry.
  }, [addStats, busy, onGranted, placement]);

  // With no ads SDK linked the button is honest about what it does.
  const label = adsAvailable() ? cta : T.continueFree;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDeclined}>
      <View style={styles.backdrop}>
        <Panel style={styles.panel}>
          <View style={[styles.glyphRing, { borderColor: tint, shadowColor: tint }]}>
            <Icon name={icon} size={40} color={tint} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>

          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          {busy ? (
            <View style={styles.busy}>
              <ActivityIndicator color={COLORS.gold} />
              <Text style={styles.busyText}>{T.adLoading}</Text>
            </View>
          ) : (
            <Button label={label} icon="play-ad" variant="gold" onPress={watch} style={styles.cta} />
          )}

          {declineLabel ? (
            <Button label={declineLabel} variant="ghost" onPress={onDeclined} disabled={busy} />
          ) : null}
        </Panel>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  panel: { width: '100%', maxWidth: 380, alignItems: 'center', gap: SPACING.md },
  glyphRing: {
    width: 76,
    height: 76,
    borderRadius: RADIUS.pill,
    borderWidth: 2,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.6,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    marginBottom: SPACING.xs,
  },
  title: { ...TYPE.title, color: COLORS.text, textAlign: 'center' },
  body: { ...TYPE.body, color: COLORS.textDim, textAlign: 'center', lineHeight: 21 },
  notice: { ...TYPE.label, color: COLORS.success, textAlign: 'center' },
  cta: { alignSelf: 'stretch' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.md },
  busyText: { ...TYPE.label, color: COLORS.textDim },
});
