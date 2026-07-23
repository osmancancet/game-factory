/**
 * Banner slot. Menu and post-level screens only — never during active gameplay
 * (GAME-FACTORY §6).
 *
 * When the native ads module is absent the component renders nothing and the
 * slot collapses to zero height, so layouts don't reserve a grey rectangle in
 * Expo Go or on web.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { bannerUnitId } from '../ads/AdManager';
import { getAdsModule } from '../ads/native';

export function BannerAdSlot() {
  const mod = getAdsModule();
  const unitId = bannerUnitId();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [unitId]);

  if (!mod || !unitId || failed) return null;

  const { BannerAd, BannerAdSize } = mod;

  return (
    <View style={{ alignItems: 'center' }}>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}
