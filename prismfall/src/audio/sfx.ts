/**
 * Sound effects.
 *
 * Every call is crash-proof, exactly like `utils/haptics.ts`: audio is a
 * nice-to-have, never a reason for the game to die mid-cascade.
 *
 * `expo-audio` is loaded through a guarded `require`, not a static import, and
 * only after `requireOptionalNativeModule('ExpoAudio')` says the native side is
 * there. Its module body calls `requireNativeModule('ExpoAudio')` at import
 * scope, which *throws* in a build where the module was not autolinked. A
 * try/catch around the require is not enough: React Native's LogBox reports the
 * throw as an uncaught error and covers the game with a red screen. Ask the
 * non-throwing question first; only then load. (The ads probe in
 * `ads/native.ts` learned the same lesson the hard way, in the simulator.)
 *
 * Each sound owns a small pool of players. A match-3 retriggers the same clip
 * while the previous one is still ringing, and a single player would have to
 * `seekTo(0)` first — an async call whose race with `play()` produces an audible
 * blip. Round-robin over three voices lets them overlap instead, which is also
 * simply what a cascade should sound like.
 *
 * The clips themselves are generated: `npm run sounds`.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { AudioPlayer } from 'expo-audio';

// Asset requires are resolved by Metro into module ids; declaring `require` here
// avoids pulling @types/node into the app's type graph.
declare const require: (path: string) => number;

/** Metro resolves these at build time, so they must be literal requires. */
const SOURCES = {
  select: require('../../assets/sfx/select.wav'),
  reject: require('../../assets/sfx/reject.wav'),
  match1: require('../../assets/sfx/match1.wav'),
  match2: require('../../assets/sfx/match2.wav'),
  match3: require('../../assets/sfx/match3.wav'),
  match4: require('../../assets/sfx/match4.wav'),
  match5: require('../../assets/sfx/match5.wav'),
  match6: require('../../assets/sfx/match6.wav'),
  special: require('../../assets/sfx/special.wav'),
  blast: require('../../assets/sfx/blast.wav'),
  freeze: require('../../assets/sfx/freeze.wav'),
  coin: require('../../assets/sfx/coin.wav'),
  win: require('../../assets/sfx/win.wav'),
  lose: require('../../assets/sfx/lose.wav'),
} as const;

export type SfxName = keyof typeof SOURCES;

/** Per-clip trim, so the accents sit under the melody rather than over it. */
const VOLUME: Partial<Record<SfxName, number>> = {
  select: 0.35,
  reject: 0.5,
  blast: 0.7,
  freeze: 0.6,
  special: 0.8,
};

const CASCADE_STEPS = 6;
/** Voices per sound. Enough for a cascade to overlap itself, few enough to be cheap. */
const VOICES = 3;

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

type AudioModule = typeof import('expo-audio');

let audio: AudioModule | null | undefined;
let enabled = true;
let ready = false;

/** Loads `expo-audio` at most once, and never lets its absence take the app down. */
function getAudio(): AudioModule | null {
  if (audio !== undefined) return audio;
  if (!supported || requireOptionalNativeModule('ExpoAudio') == null) {
    audio = null;
    return audio;
  }
  try {
    const mod = require('expo-audio') as unknown as AudioModule;
    audio = typeof mod?.createAudioPlayer === 'function' ? mod : null;
  } catch {
    audio = null;
  }
  return audio;
}

interface Pool {
  players: AudioPlayer[];
  next: number;
}

const pools = new Map<SfxName, Pool>();

export async function initAudio(): Promise<boolean> {
  const mod = getAudio();
  if (!mod) return false;
  try {
    await mod.setAudioModeAsync({
      // Respect the hardware silent switch: a muted phone should stay muted.
      playsInSilentMode: false,
      shouldPlayInBackground: false,
      // Never stop someone's podcast to play a gem chime.
      interruptionMode: 'mixWithOthers',
    });
    ready = true;
  } catch {
    ready = false;
  }
  return ready;
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
  if (on) return;
  for (const pool of pools.values()) {
    for (const player of pool.players) {
      try {
        player.pause();
      } catch {
        /* nothing to stop */
      }
    }
  }
}

export const soundAvailable = (): boolean => ready;

export function play(name: SfxName): void {
  if (!enabled || !ready) return;
  const mod = getAudio();
  if (!mod) return;

  try {
    let pool = pools.get(name);
    if (!pool) {
      pool = {
        players: Array.from({ length: VOICES }, () => {
          const player = mod.createAudioPlayer(SOURCES[name]);
          player.volume = VOLUME[name] ?? 1;
          return player;
        }),
        next: 0,
      };
      pools.set(name, pool);
    }

    const player = pool.players[pool.next];
    pool.next = (pool.next + 1) % pool.players.length;

    // This voice last played `VOICES` triggers ago and is almost certainly done,
    // so the rewind is a no-op; if it isn't, we simply cut it — which is what
    // running out of voices should sound like.
    player.pause();
    void player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    /* sound is cosmetic — swallow */
  }
}

/** The chain ladder: deeper cascades climb the pentatonic scale. */
export const playCascade = (depth: number): void => {
  const step = Math.min(Math.max(depth, 1), CASCADE_STEPS);
  play(`match${step}` as SfxName);
};

/** Frees the native players. Call when the app tears down audio for good. */
export function releaseAudio(): void {
  for (const pool of pools.values()) {
    for (const player of pool.players) {
      try {
        player.remove();
      } catch {
        /* already gone */
      }
    }
  }
  pools.clear();
}
