/**
 * Ad lifecycle: one interstitial (retry-gated, 90s cooldown) and one rewarded
 * unit shared by four placements (GAME-FACTORY §6 + the rewarded layer this game
 * adds on top of it).
 *
 * Everything here degrades gracefully. If the native module is missing (Expo Go,
 * web, a build without the SDK) every method resolves to a sensible no-op and the
 * game plays exactly as it would with ads — that is the difference between a
 * blank slot and a crash.
 */
import { AD_POLICY, USE_TEST_ADS, realUnitId, realUnitsComplete, type RewardedPlacement } from './adConfig';
import { getAdsModule } from './native';

export type RewardedOutcome =
  /** the user watched it through and the reward is owed */
  | 'earned'
  /** the user closed it early — no reward */
  | 'dismissed'
  /** no module, no fill, or a load error — see AD_POLICY.grantRewardWhenAdUnavailable */
  | 'unavailable'
  /** another rewarded ad is already on screen; this request is refused outright */
  | 'busy';

type Unsubscribe = () => void;

let initialised = false;
let interstitialLastShownAt = 0;
let rewardedLastShownAt = 0;
let levelsCompleted = 0;

/** Unit id for a slot: Google's test ids while USE_TEST_ADS, real ids otherwise. */
function unitId(slot: 'banner' | 'interstitial' | 'rewarded'): string | null {
  const mod = getAdsModule();
  if (!mod) return null;
  if (USE_TEST_ADS) {
    return slot === 'banner'
      ? mod.TestIds.BANNER
      : slot === 'interstitial'
        ? mod.TestIds.INTERSTITIAL
        : mod.TestIds.REWARDED;
  }
  const id = realUnitId(slot);
  return id.length > 0 ? id : null;
}

export const bannerUnitId = (): string | null => unitId('banner');

/**
 * Shipping Google's Test IDs to a store is an auto-reject and an account risk
 * (GAME-FACTORY §6), so make the mistake loud rather than silent.
 */
export function assertAdConfigSane(): void {
  if (!USE_TEST_ADS && !realUnitsComplete()) {
    console.error(
      '[ads] USE_TEST_ADS is false but some real ad unit IDs are empty. ' +
        'Fill them in src/ads/adConfig.ts (PUBLISH-RUNBOOK FAZ 3).',
    );
  }
}

export async function initAds(): Promise<boolean> {
  if (initialised) return true;
  const mod = getAdsModule();
  if (!mod) return false;

  try {
    assertAdConfigSane();
    await mod.default().setRequestConfiguration({
      maxAdContentRating: mod.MaxAdContentRating.PG,
      tagForChildDirectedTreatment: false,
      tagForUnderAgeOfConsent: false,
    });
    await mod.default().initialize();
    initialised = true;
    void preloadInterstitial();
    void preloadRewarded();
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------ interstitial */

type InterstitialHandle = { load: () => void; show: () => Promise<void>; loaded: boolean } | null;

let interstitial: InterstitialHandle = null;
let interstitialLoaded = false;
let interstitialCleanup: Unsubscribe[] = [];

function preloadInterstitial(): void {
  const mod = getAdsModule();
  const id = unitId('interstitial');
  if (!mod || !id) return;

  interstitialCleanup.forEach((fn) => fn());
  interstitialCleanup = [];
  interstitialLoaded = false;

  const ad = mod.InterstitialAd.createForAdRequest(id, { requestNonPersonalizedAdsOnly: true });
  interstitialCleanup.push(
    ad.addAdEventListener(mod.AdEventType.LOADED, () => {
      interstitialLoaded = true;
    }),
    ad.addAdEventListener(mod.AdEventType.ERROR, () => {
      interstitialLoaded = false;
    }),
    ad.addAdEventListener(mod.AdEventType.CLOSED, () => {
      // A shown interstitial is spent; line up the next one.
      preloadInterstitial();
    }),
  );

  interstitial = {
    load: () => ad.load(),
    show: () => ad.show(),
    get loaded() {
      return interstitialLoaded;
    },
  };
  ad.load();
}

/** True when policy allows an interstitial *right now*. */
export function interstitialAllowed(): boolean {
  if (!initialised || !interstitial?.loaded) return false;
  if (levelsCompleted < AD_POLICY.interstitialGraceLevels) return false;
  const now = Date.now();
  if (now - interstitialLastShownAt < AD_POLICY.interstitialCooldownMs) return false;
  // Never stack an interstitial straight after a rewarded ad.
  if (now - rewardedLastShownAt < AD_POLICY.minGapAfterRewardedMs) return false;
  return true;
}

/**
 * Call on *retry from the fail screen only* — never during gameplay, never on a
 * level the player just won.
 */
export async function maybeShowInterstitial(): Promise<boolean> {
  if (!interstitialAllowed() || !interstitial) return false;
  try {
    await interstitial.show();
    interstitialLastShownAt = Date.now();
    return true;
  } catch {
    preloadInterstitial();
    return false;
  }
}

/** Interstitials stay off for a player's first few completed levels. */
export const noteLevelCompleted = (): void => {
  levelsCompleted += 1;
};

/* ---------------------------------------------------------------- rewarded */

let rewardedCleanup: Unsubscribe[] = [];
let rewardedReady = false;
let rewardedAd: ReturnType<NonNullable<ReturnType<typeof getAdsModule>>['RewardedAd']['createForAdRequest']> | null =
  null;

function preloadRewarded(): void {
  const mod = getAdsModule();
  const id = unitId('rewarded');
  if (!mod || !id) return;

  rewardedCleanup.forEach((fn) => fn());
  rewardedCleanup = [];
  rewardedReady = false;

  const ad = mod.RewardedAd.createForAdRequest(id, { requestNonPersonalizedAdsOnly: true });
  rewardedCleanup.push(
    ad.addAdEventListener(mod.RewardedAdEventType.LOADED, () => {
      rewardedReady = true;
    }),
    ad.addAdEventListener(mod.AdEventType.ERROR, () => {
      rewardedReady = false;
    }),
  );
  rewardedAd = ad;
  ad.load();
}

export const rewardedReadyNow = (): boolean => rewardedReady;

/** Resolves once the ad reports loaded, or false when the timeout expires. */
function waitForRewarded(timeoutMs: number): Promise<boolean> {
  if (rewardedReady) return Promise.resolve(true);
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = setInterval(() => {
      if (rewardedReady) {
        clearInterval(tick);
        resolve(true);
      } else if (Date.now() - started >= timeoutMs) {
        clearInterval(tick);
        resolve(false);
      }
    }, 120);
  });
}

/**
 * There is exactly one rewarded ad instance. Two overlapping `showRewarded`
 * calls would both attach listeners to it, and the single native EARNED_REWARD
 * would resolve both promises — one ad view, two rewards. The App-level
 * "out of hearts" dialog can sit on top of a GameScreen offer, so this is
 * reachable, not theoretical. One at a time.
 */
let rewardedInFlight = false;

/**
 * Shows a rewarded ad for one of the four placements.
 *
 * `earned` means the user actually watched it. `dismissed` means they chose to
 * close it early — that is a real choice and it costs them the reward.
 * `unavailable` means *we* failed, not them; the caller consults
 * AD_POLICY.grantRewardWhenAdUnavailable and normally hands over the reward anyway.
 * `busy` means a rewarded ad is already up, and never grants anything.
 */
export async function showRewarded(placement: RewardedPlacement): Promise<RewardedOutcome> {
  const mod = getAdsModule();
  if (!mod || !initialised || !rewardedAd) return 'unavailable';
  if (rewardedInFlight) return 'busy';

  rewardedInFlight = true;
  try {
    const ready = await waitForRewarded(AD_POLICY.rewardedLoadTimeoutMs);
    if (!ready || !rewardedAd) {
      rewardedInFlight = false;
      return 'unavailable';
    }

    const ad = rewardedAd;
    return await new Promise<RewardedOutcome>((resolve) => {
      let earned = false;
      let settled = false;
      const cleanups: Unsubscribe[] = [];

      const finish = (outcome: RewardedOutcome): void => {
        if (settled) return;
        settled = true;
        cleanups.forEach((fn) => fn());
        rewardedLastShownAt = Date.now();
        rewardedInFlight = false;
        preloadRewarded();
        resolve(outcome);
      };

      cleanups.push(
        ad.addAdEventListener(mod.RewardedAdEventType.EARNED_REWARD, () => {
          earned = true;
        }),
        ad.addAdEventListener(mod.AdEventType.CLOSED, () => {
          finish(earned ? 'earned' : 'dismissed');
        }),
        ad.addAdEventListener(mod.AdEventType.ERROR, () => {
          finish('unavailable');
        }),
      );

      try {
        // `show()` rejects on some presentation failures without emitting an
        // event; without this catch the dialog would spin forever.
        const shown = ad.show() as unknown;
        if (shown instanceof Promise) shown.catch(() => finish('unavailable'));
      } catch {
        finish('unavailable');
      }
      void placement; // reserved for per-placement analytics
    });
  } catch {
    rewardedInFlight = false;
    return 'unavailable';
  }
}

/**
 * The one call screens should make. Returns whether the reward is owed, folding
 * in the "don't punish the player for our ad failing" policy.
 */
export async function requestReward(
  placement: RewardedPlacement,
): Promise<{ granted: boolean; outcome: RewardedOutcome }> {
  const outcome = await showRewarded(placement);
  // `busy` never grants: it means another dialog is already collecting a reward
  // for this same ad view, and paying both is how one view becomes two rewards.
  const granted =
    outcome === 'earned' || (outcome === 'unavailable' && AD_POLICY.grantRewardWhenAdUnavailable);
  return { granted, outcome };
}

/** Test seam + a way for screens to reason about a cold start. */
export const adsReady = (): boolean => initialised;
