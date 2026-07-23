/**
 * Probes whether the Google Mobile Ads native module is actually linked.
 *
 * In Expo Go, on web, and in any build without the native SDK, this returns
 * null and the whole game runs ad-free with no crashes and no blank slots
 * (GAME-FACTORY §6, graceful degradation).
 *
 * The probe asks *before* it loads. `react-native-google-mobile-ads` calls
 * `TurboModuleRegistry.getEnforcing(...)` at module scope, which throws when the
 * native side is missing — so merely `require`-ing it to find out is already the
 * crash. Wrapping that require in a try/catch is not enough either: React
 * Native's LogBox reports the throw as an uncaught error and slaps a red screen
 * over the game on every launch in Expo Go. `TurboModuleRegistry.get()` is the
 * non-throwing question, and it is the only thing we ask until we know the
 * answer is yes.
 */
import { Platform, TurboModuleRegistry } from 'react-native';
import type * as GoogleMobileAds from 'react-native-google-mobile-ads';

// `require` is available in the React Native runtime; declaring it here avoids
// pulling @types/node into the app's type graph (it would shadow setTimeout etc).
declare const require: (name: string) => unknown;

export type AdsModule = typeof GoogleMobileAds;

/** The core TurboModule the library's own entry point demands. */
const CORE_NATIVE_MODULE = 'RNGoogleMobileAdsModule';

let cached: AdsModule | null | undefined;

/** True only when the native binary really carries the ads SDK. Never throws. */
function nativeAdsLinked(): boolean {
  try {
    return TurboModuleRegistry.get(CORE_NATIVE_MODULE) != null;
  } catch {
    return false;
  }
}

export function getAdsModule(): AdsModule | null {
  if (cached !== undefined) return cached;

  if (Platform.OS === 'web' || !nativeAdsLinked()) {
    cached = null;
    return cached;
  }

  try {
    const mod = require('react-native-google-mobile-ads') as AdsModule | undefined;
    if (!mod || typeof mod.default !== 'function' || !mod.TestIds) {
      cached = null;
      return cached;
    }
    cached = mod;
  } catch {
    cached = null;
  }
  return cached;
}

export const adsAvailable = (): boolean => getAdsModule() !== null;
