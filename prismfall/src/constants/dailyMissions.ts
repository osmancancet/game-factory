/** Rotating daily missions. The day's set is chosen deterministically from the day key. */
import type { IconName } from '../components/Icon';
import { createRng } from '../utils/rng';

export type MissionId =
  | 'clear-levels'
  | 'clear-tiles'
  | 'make-specials'
  | 'cascade'
  | 'break-crates'
  | 'clear-jelly'
  | 'drop-cores';

export interface MissionDef {
  id: MissionId;
  label: (target: number) => string;
  icon: IconName;
  targets: readonly number[];
  reward: number;
}

export const MISSION_DEFS: readonly MissionDef[] = [
  {
    id: 'clear-levels',
    label: (n) => `${n} bölüm geç`,
    icon: 'flag',
    targets: [1, 2, 3],
    reward: 120,
  },
  {
    id: 'clear-tiles',
    label: (n) => `${n} taş kır`,
    icon: 'gem',
    targets: [150, 250, 400],
    reward: 100,
  },
  {
    id: 'make-specials',
    label: (n) => `${n} özel taş yarat`,
    icon: 'sparkle',
    targets: [3, 5, 8],
    reward: 130,
  },
  {
    id: 'cascade',
    label: (n) => `${n} kademelik zincir yap`,
    icon: 'chain',
    targets: [3, 4, 5],
    reward: 150,
  },
  {
    id: 'break-crates',
    label: (n) => `${n} sandık kır`,
    icon: 'crate',
    targets: [10, 18, 25],
    reward: 110,
  },
  {
    id: 'clear-jelly',
    label: (n) => `${n} jöle temizle`,
    icon: 'jelly',
    targets: [15, 25, 40],
    reward: 110,
  },
  {
    id: 'drop-cores',
    label: (n) => `${n} prizma çekirdeği indir`,
    icon: 'core',
    targets: [4, 7, 12],
    reward: 140,
  },
];

export interface DailyMission {
  id: MissionId;
  target: number;
  reward: number;
  progress: number;
  claimed: boolean;
}

/** Hashes a `YYYY-MM-DD` key into a stable seed so everyone gets the same set that day. */
function seedFromDayKey(dayKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dayKey.length; i += 1) {
    h ^= dayKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rollDailyMissions(dayKey: string, count: number): DailyMission[] {
  const rng = createRng(seedFromDayKey(dayKey));
  const pool = [...MISSION_DEFS];
  const picked: DailyMission[] = [];

  for (let i = 0; i < count && pool.length > 0; i += 1) {
    const at = rng.int(pool.length);
    const def = pool[at];
    pool.splice(at, 1);
    const target = def.targets[rng.int(def.targets.length)];
    picked.push({ id: def.id, target, reward: def.reward, progress: 0, claimed: false });
  }
  return picked;
}

export const missionDef = (id: MissionId): MissionDef =>
  MISSION_DEFS.find((m) => m.id === id) ?? MISSION_DEFS[0];
