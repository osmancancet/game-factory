/**
 * Persistent player state (zustand + AsyncStorage).
 *
 * Everything the player would be upset to lose lives here: progress, stars,
 * coins, hearts, boosters, streaks, achievements. `partialize` keeps transient
 * UI state out of storage and `onRehydrateStorage` heals data written by older
 * builds — a stored blob is untrusted input.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { setSoundEnabled } from '../audio/sfx';

import {
  ACHIEVEMENTS,
  EMPTY_STATS,
  achievementProgress,
  type PlayerStats,
} from '../constants/achievements';
import { BOOSTER_IDS, type BoosterId } from '../constants/boosters';
import { CONTINUE, DAILY, ECONOMY, TOTAL_LEVELS } from '../constants/config';
import { rollDailyMissions, type DailyMission, type MissionId } from '../constants/dailyMissions';
import { getLevel } from '../constants/levels';
import { dayKey, daysBetween } from '../utils/date';
import { addLife, settleLives, spendLife, type LivesState } from '../utils/lives';

export type Screen = 'menu' | 'map' | 'playing' | 'shop' | 'achievements';

export interface LevelRecord {
  stars: number;
  bestScore: number;
}

interface GameState {
  /* ---- navigation */
  screen: Screen;
  /** the level currently being played, or null */
  activeLevel: number | null;

  /* ---- progress */
  /** highest level unlocked; 1 means only level 1 is playable */
  unlockedLevel: number;
  records: Record<number, LevelRecord>;

  /* ---- economy */
  coins: number;
  boosters: Record<BoosterId, number>;

  /* ---- lives */
  lives: number;
  nextLifeAt: number;

  /* ---- daily */
  lastDailyClaim: string | null;
  streak: number;
  missionDay: string | null;
  missions: DailyMission[];

  /* ---- meta */
  stats: PlayerStats;
  claimedAchievements: string[];
  /** attempt counter per level, so a retry deals a different board */
  attempts: Record<number, number>;
  soundOn: boolean;

  /* ---- actions */
  go: (screen: Screen) => void;
  startLevel: (id: number) => boolean;
  exitLevel: () => void;

  /** Returns the coins awarded (before any rewarded doubling). */
  completeLevel: (id: number, stars: number, score: number, movesLeft: number) => number;
  failLevel: (id: number) => void;

  addCoins: (n: number) => void;
  spendCoins: (n: number) => boolean;

  grantLife: (n: number) => void;
  refreshLives: () => void;

  addBooster: (id: BoosterId, n: number) => void;
  useBooster: (id: BoosterId) => boolean;
  buyBooster: (id: BoosterId, cost: number) => boolean;
  grantRandomBooster: () => BoosterId;

  /** Accumulates a finished run's stats. Cumulative fields add; bestCascade is a high-water mark. */
  addStats: (delta: Partial<PlayerStats>) => void;
  claimAchievement: (id: string) => boolean;

  refreshDaily: () => void;
  claimDailyReward: () => number;
  progressMission: (id: MissionId, amount: number) => void;
  claimMission: (id: MissionId) => number;

  toggleSound: () => void;

  attemptOf: (levelId: number) => number;
  totalStars: () => number;
}

const emptyBoosters = (): Record<BoosterId, number> => ({ hammer: 1, shuffle: 1, rocket: 0 });

/* --------------------------------------------------- untrusted-input helpers */

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Coerces a persisted value into a sane integer; anything else becomes `min`. */
const clampInt = (value: unknown, min: number, max: number): number => {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : min;
  return Math.min(Math.max(n, min), max);
};

/** Mission counters that a finished level should advance. */
const MISSION_FROM_STATS: Partial<Record<MissionId, keyof PlayerStats>> = {
  'clear-tiles': 'tilesCleared',
  'make-specials': 'specialsCreated',
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      screen: 'menu',
      activeLevel: null,

      unlockedLevel: 1,
      records: {},

      coins: 200,
      boosters: emptyBoosters(),

      lives: 5,
      nextLifeAt: 0,

      lastDailyClaim: null,
      streak: 0,
      missionDay: null,
      missions: [],

      stats: { ...EMPTY_STATS },
      claimedAchievements: [],
      attempts: {},
      soundOn: true,

      /* ------------------------------------------------------- navigation */

      go: (screen) => set({ screen }),

      /**
       * Refuses to start without a heart — the caller then offers the rewarded refill.
       *
       * Entering does NOT advance the attempt counter. The counter seeds the tile
       * deal, so bumping it here would hand a free re-roll to anyone who opened a
       * level, disliked the board, and backed out before moving. A level's board
       * only changes when the player actually loses it (see `failLevel`).
       */
      startLevel: (id) => {
        const state = get();
        if (id > state.unlockedLevel) return false;
        const settled = settleLives({ lives: state.lives, nextLifeAt: state.nextLifeAt });
        if (settled.lives <= 0) {
          set({ ...settled });
          return false;
        }
        set({ ...settled, activeLevel: id, screen: 'playing' });
        return true;
      },

      exitLevel: () => set({ activeLevel: null, screen: 'map' }),

      /* --------------------------------------------------------- progress */

      /**
       * Banks a win. Returns the coins awarded (before any rewarded doubling).
       *
       * A win costs no heart, so a replay is free — which means every payout here
       * has to be idempotent or it is an infinite coin faucet. Replaying a boss
       * for its 150-coin bonus over and over was exactly that. So: the boss bonus
       * and the leftover-move coins are paid once, and the star coins pay only the
       * *difference* a better run earns over the record it beat.
       */
      completeLevel: (id, stars, score, movesLeft) => {
        const state = get();
        const spec = getLevel(id);
        const previous = state.records[id];
        const firstClear = previous === undefined;

        const prevStars = previous?.stars ?? 0;
        const bestStars = Math.max(prevStars, stars);
        const bestScore = Math.max(previous?.bestScore ?? 0, score);
        const newStars = Math.max(0, bestStars - prevStars);

        const starCoins = ECONOMY.coinsPerStar[Math.min(stars, 3) - 1] ?? 0;
        const alreadyPaid = prevStars > 0 ? (ECONOMY.coinsPerStar[prevStars - 1] ?? 0) : 0;

        let coins = Math.max(0, starCoins - alreadyPaid);
        if (firstClear) {
          coins += movesLeft * ECONOMY.coinsPerLeftoverMove;
          if (spec.isBoss) coins += ECONOMY.bossBonusCoins;
        }

        set({
          records: { ...state.records, [id]: { stars: bestStars, bestScore } },
          unlockedLevel: Math.max(state.unlockedLevel, Math.min(id + 1, TOTAL_LEVELS)),
          coins: state.coins + coins,
          stats: {
            ...state.stats,
            levelsCleared: firstClear ? state.stats.levelsCleared + 1 : state.stats.levelsCleared,
            totalStars: state.stats.totalStars + newStars,
            bossesDefeated:
              spec.isBoss && firstClear ? state.stats.bossesDefeated + 1 : state.stats.bossesDefeated,
          },
        });

        // Any win advances the daily "clear N levels" mission, replays included.
        get().progressMission('clear-levels', 1);
        return coins;
      },

      /**
       * Losing costs a heart *and* re-rolls the level's deal, so the next attempt
       * is a fresh puzzle. The attempt counter lives here rather than in
       * `startLevel` precisely so that entering and leaving cannot re-roll it.
       */
      failLevel: (id) => {
        const state = get();
        set({
          ...spendLife({ lives: state.lives, nextLifeAt: state.nextLifeAt }),
          attempts: { ...state.attempts, [id]: (state.attempts[id] ?? 1) + 1 },
        });
      },

      /* ---------------------------------------------------------- economy */

      addCoins: (n) => set((s) => ({ coins: Math.max(0, s.coins + n) })),

      spendCoins: (n) => {
        const state = get();
        if (state.coins < n) return false;
        set({ coins: state.coins - n });
        return true;
      },

      /* ------------------------------------------------------------ lives */

      grantLife: (n) => {
        const state = get();
        set(addLife({ lives: state.lives, nextLifeAt: state.nextLifeAt }, n));
      },

      refreshLives: () => {
        const state = get();
        const settled = settleLives({ lives: state.lives, nextLifeAt: state.nextLifeAt });
        if (settled.lives !== state.lives || settled.nextLifeAt !== state.nextLifeAt) set(settled);
      },

      /* --------------------------------------------------------- boosters */

      addBooster: (id, n) =>
        set((s) => ({ boosters: { ...s.boosters, [id]: (s.boosters[id] ?? 0) + n } })),

      useBooster: (id) => {
        const state = get();
        if ((state.boosters[id] ?? 0) <= 0) return false;
        set({ boosters: { ...state.boosters, [id]: state.boosters[id] - 1 } });
        return true;
      },

      buyBooster: (id, cost) => {
        if (!get().spendCoins(cost)) return false;
        get().addBooster(id, 1);
        return true;
      },

      /** The reward for the pre-level rewarded ad. */
      grantRandomBooster: () => {
        const state = get();
        // Favour the booster the player has least of, so the grant always feels useful.
        const scarcest = [...BOOSTER_IDS].sort(
          (a, z) => (state.boosters[a] ?? 0) - (state.boosters[z] ?? 0),
        )[0];
        get().addBooster(scarcest, 1);
        return scarcest;
      },

      /* ------------------------------------------------------------- meta */

      addStats: (delta) =>
        set((s) => ({
          stats: {
            ...s.stats,
            tilesCleared: s.stats.tilesCleared + (delta.tilesCleared ?? 0),
            specialsCreated: s.stats.specialsCreated + (delta.specialsCreated ?? 0),
            adsWatched: s.stats.adsWatched + (delta.adsWatched ?? 0),
            ingredientsDropped: s.stats.ingredientsDropped + (delta.ingredientsDropped ?? 0),
            // A chain length is a high-water mark, never a sum.
            bestCascade: Math.max(s.stats.bestCascade, delta.bestCascade ?? 0),
          },
        })),

      claimAchievement: (id) => {
        const state = get();
        if (state.claimedAchievements.includes(id)) return false;
        const achievement = ACHIEVEMENTS.find((a) => a.id === id);
        if (!achievement) return false;
        if (!achievementProgress(achievement, state.stats).done) return false;

        set({
          claimedAchievements: [...state.claimedAchievements, id],
          coins: state.coins + achievement.reward,
        });
        return true;
      },

      /* ------------------------------------------------------------ daily */

      refreshDaily: () => {
        const today = dayKey();
        const state = get();
        if (state.missionDay === today) return;
        set({ missionDay: today, missions: rollDailyMissions(today, DAILY.missionsPerDay) });
      },

      /** Returns coins granted, or 0 when today's reward is already claimed. */
      claimDailyReward: () => {
        const today = dayKey();
        const state = get();
        if (state.lastDailyClaim === today) return 0;

        const gap = state.lastDailyClaim ? daysBetween(state.lastDailyClaim, today) : Infinity;
        const streak = gap <= 1 + DAILY.streakGraceDays ? state.streak + 1 : 1;
        const coins = DAILY.streakCoins[Math.min(streak, DAILY.streakCoins.length) - 1];

        set({ lastDailyClaim: today, streak, coins: state.coins + coins });
        return coins;
      },

      progressMission: (id, amount) =>
        set((s) => ({
          missions: s.missions.map((m) =>
            m.id === id && !m.claimed ? { ...m, progress: Math.min(m.target, m.progress + amount) } : m,
          ),
        })),

      claimMission: (id) => {
        const state = get();
        const mission = state.missions.find((m) => m.id === id);
        if (!mission || mission.claimed || mission.progress < mission.target) return 0;
        set({
          missions: state.missions.map((m) => (m.id === id ? { ...m, claimed: true } : m)),
          coins: state.coins + mission.reward,
        });
        return mission.reward;
      },

      /* ---------------------------------------------------------- settings */

      toggleSound: () => {
        const on = !get().soundOn;
        set({ soundOn: on });
        setSoundEnabled(on);
      },

      /* -------------------------------------------------------- selectors */

      attemptOf: (levelId) => get().attempts[levelId] ?? 1,

      totalStars: () =>
        Object.values(get().records).reduce((sum, record) => sum + (record?.stars ?? 0), 0),
    }),
    {
      name: 'prismfall-v1',
      storage: createJSONStorage(() => AsyncStorage),

      // Screen and active level are session state, not save data.
      partialize: (s) => ({
        unlockedLevel: s.unlockedLevel,
        records: s.records,
        coins: s.coins,
        boosters: s.boosters,
        lives: s.lives,
        nextLifeAt: s.nextLifeAt,
        lastDailyClaim: s.lastDailyClaim,
        streak: s.streak,
        missionDay: s.missionDay,
        missions: s.missions,
        stats: s.stats,
        claimedAchievements: s.claimedAchievements,
        attempts: s.attempts,
        soundOn: s.soundOn,
      }),

      /** A persisted blob is untrusted input: an older build, or a corrupted write. */
      onRehydrateStorage: () => (state) => {
        if (!state) return;

        state.unlockedLevel = Math.min(Math.max(state.unlockedLevel || 1, 1), TOTAL_LEVELS);
        state.coins = Number.isFinite(state.coins) ? Math.max(0, Math.floor(state.coins)) : 0;
        state.claimedAchievements = Array.isArray(state.claimedAchievements)
          ? state.claimedAchievements
          : [];
        state.attempts = isPlainObject(state.attempts) ? state.attempts : {};

        // Records are read by `totalStars()` with a bare `r.stars`, so a single
        // malformed entry from an older build would crash the map on launch.
        const records: Record<number, LevelRecord> = {};
        if (isPlainObject(state.records)) {
          for (const [key, value] of Object.entries(state.records)) {
            const level = Number(key);
            if (!Number.isInteger(level) || level < 1 || level > TOTAL_LEVELS) continue;
            if (!isPlainObject(value)) continue;
            const record = value as Partial<LevelRecord>;
            records[level] = {
              stars: clampInt(record.stars, 0, 3),
              bestScore: clampInt(record.bestScore, 0, Number.MAX_SAFE_INTEGER),
            };
          }
        }
        state.records = records;

        // Stats are summed and compared, so a stored string would concatenate.
        const stats = { ...EMPTY_STATS, ...(isPlainObject(state.stats) ? state.stats : {}) };
        for (const key of Object.keys(EMPTY_STATS) as Array<keyof PlayerStats>) {
          stats[key] = clampInt(stats[key], 0, Number.MAX_SAFE_INTEGER);
        }
        state.stats = stats;

        // The audio layer holds the mute flag; a rehydrate has to hand it over.
        state.soundOn = typeof state.soundOn === 'boolean' ? state.soundOn : true;
        setSoundEnabled(state.soundOn);

        // Boosters gained ids across versions; backfill anything missing.
        const boosters = { ...emptyBoosters(), ...(state.boosters ?? {}) };
        for (const id of BOOSTER_IDS) {
          if (!Number.isFinite(boosters[id]) || boosters[id] < 0) boosters[id] = 0;
        }
        state.boosters = boosters;

        // Hearts accrue while the app is closed; settle them on the way in.
        const settled: LivesState = settleLives({
          lives: Number.isFinite(state.lives) ? state.lives : 5,
          nextLifeAt: Number.isFinite(state.nextLifeAt) ? state.nextLifeAt : 0,
        });
        state.lives = settled.lives;
        state.nextLifeAt = settled.nextLifeAt;

        // A stored mission set from another day is stale — and so is one that is
        // stamped with today but isn't a usable array. Rerolling on either
        // condition avoids the state where `refreshDaily` sees today's key, does
        // nothing, and the player stares at an empty mission list until midnight.
        const today = dayKey();
        const missionsUsable = Array.isArray(state.missions) && state.missions.length > 0;
        if (state.missionDay !== today || !missionsUsable) {
          state.missionDay = today;
          state.missions = rollDailyMissions(today, DAILY.missionsPerDay);
        }

        state.screen = 'menu';
        state.activeLevel = null;
      },
    },
  ),
);

/** Feeds a finished level's run stats into the mission counters. */
export function applyRunStatsToMissions(delta: Partial<PlayerStats> & {
  cratesBroken?: number;
  jellyCleared?: number;
  bestCascade?: number;
}): void {
  const store = useGameStore.getState();

  for (const [mission, stat] of Object.entries(MISSION_FROM_STATS) as Array<[MissionId, keyof PlayerStats]>) {
    const amount = delta[stat];
    if (typeof amount === 'number' && amount > 0) store.progressMission(mission, amount);
  }
  if (delta.cratesBroken) store.progressMission('break-crates', delta.cratesBroken);
  if (delta.jellyCleared) store.progressMission('clear-jelly', delta.jellyCleared);
  if (delta.ingredientsDropped) store.progressMission('drop-cores', delta.ingredientsDropped);
  // "Reach an N-chain" is a high-water mark, not a running total.
  if (delta.bestCascade) {
    const mission = store.missions.find((m) => m.id === 'cascade');
    if (mission && !mission.claimed && delta.bestCascade > mission.progress) {
      store.progressMission('cascade', delta.bestCascade - mission.progress);
    }
  }
}

export const maxContinues = CONTINUE.maxRewardedContinuesPerAttempt;
