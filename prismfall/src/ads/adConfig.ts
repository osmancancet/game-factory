/**
 * ⭐ The single place real ad unit IDs live (GAME-FACTORY §6).
 *
 * Ship with USE_TEST_ADS = true. When the developer supplies real units:
 *   1. paste them below,
 *   2. flip USE_TEST_ADS to false,
 *   3. update `app.json` -> plugins -> react-native-google-mobile-ads app IDs.
 *
 * ⚠️ Never ship Google Test IDs to a store — auto-reject and account risk.
 */
import { Platform } from 'react-native';

export const USE_TEST_ADS = true;

/** Real AdMob unit IDs. Empty until the developer fills them in (PUBLISH-RUNBOOK FAZ 3). */
const REAL_UNITS = {
  ios: {
    banner: '',
    interstitial: '',
    rewarded: '',
  },
  android: {
    banner: '',
    interstitial: '',
    rewarded: '',
  },
} as const;

export type AdSlot = 'banner' | 'interstitial' | 'rewarded';

export function realUnitId(slot: AdSlot): string {
  const table = Platform.OS === 'ios' ? REAL_UNITS.ios : REAL_UNITS.android;
  return table[slot];
}

/** True when the build is configured for real ads and every unit is present. */
export function realUnitsComplete(): boolean {
  const slots: AdSlot[] = ['banner', 'interstitial', 'rewarded'];
  return slots.every((slot) => realUnitId(slot).length > 0);
}

/* --------------------------------------------------------------- placements */

/** Where a rewarded ad can be offered. One ad unit; the label is for analytics + copy. */
export type RewardedPlacement =
  /** hamle bitti -> +5 hamle */
  | 'out_of_moves'
  /** can bitti -> +1 kalp */
  | 'out_of_lives'
  /** bölüm sonu -> 2x altın */
  | 'double_reward'
  /** bölüm öncesi -> bedava güçlendirici */
  | 'free_booster';

/* ------------------------------------------------------------------ policy */

export const AD_POLICY = {
  /** interstitials only on retry, and never closer together than this (ms) */
  interstitialCooldownMs: 90_000,
  /** never stack an interstitial right after a rewarded ad (ms, AdMob guidance) */
  minGapAfterRewardedMs: 30_000,
  /** a fresh install gets this many level completions before its first interstitial */
  interstitialGraceLevels: 3,

  /**
   * When a rewarded ad cannot be shown (no native module, no fill, load error),
   * grant the reward anyway.
   *
   * `true` is the retention-first choice: a player stranded mid-level by *our*
   * ad failure churns, and the revenue lost is small because rewarded fill is
   * high and the failure cannot be farmed reliably. Flip to `false` to make the
   * reward strictly ad-gated.
   */
  grantRewardWhenAdUnavailable: true,

  /** how long to wait for a rewarded ad to load before giving up (ms) */
  rewardedLoadTimeoutMs: 6_000,
} as const;
