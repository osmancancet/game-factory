/** Milestone catalogue. Progress is derived from persisted stats — nothing extra to track. */
import type { IconName } from '../components/Icon';
import { TOTAL_LEVELS, WORLD_COUNT } from './config';

export interface PlayerStats {
  levelsCleared: number;
  tilesCleared: number;
  bestCascade: number;
  bossesDefeated: number;
  totalStars: number;
  adsWatched: number;
  specialsCreated: number;
  ingredientsDropped: number;
}

export const EMPTY_STATS: PlayerStats = {
  levelsCleared: 0,
  tilesCleared: 0,
  bestCascade: 0,
  bossesDefeated: 0,
  totalStars: 0,
  adsWatched: 0,
  specialsCreated: 0,
  ingredientsDropped: 0,
};

export const MAX_STARS = TOTAL_LEVELS * 3;

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: IconName;
  target: number;
  reward: number;
  progress: (stats: PlayerStats) => number;
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-steps',
    name: 'İlk Kıvılcım',
    description: '5 bölüm geç',
    icon: 'sparkle',
    target: 5,
    reward: 100,
    progress: (s) => s.levelsCleared,
  },
  {
    id: 'valley-clear',
    name: 'Vadi Fatihi',
    description: '15 bölüm geç',
    icon: 'world-crystal',
    target: 15,
    reward: 250,
    progress: (s) => s.levelsCleared,
  },
  {
    id: 'halfway',
    name: 'Yarı Yol',
    description: `${TOTAL_LEVELS / 2} bölüm geç`,
    icon: 'flag',
    target: TOTAL_LEVELS / 2,
    reward: 750,
    progress: (s) => s.levelsCleared,
  },
  {
    id: 'prism-master',
    name: 'Prizma Ustası',
    description: `${TOTAL_LEVELS} bölümün hepsini geç`,
    icon: 'crown',
    target: TOTAL_LEVELS,
    reward: 3000,
    progress: (s) => s.levelsCleared,
  },
  {
    id: 'crusher',
    name: 'Taş Kırıcı',
    description: '10.000 taş kır',
    icon: 'gem',
    target: 10_000,
    reward: 400,
    progress: (s) => s.tilesCleared,
  },
  {
    id: 'chain-4',
    name: 'Zincirleme',
    description: '4 kademelik zincir yap',
    icon: 'chain',
    target: 4,
    reward: 200,
    progress: (s) => s.bestCascade,
  },
  {
    id: 'chain-6',
    name: 'Domino Efendisi',
    description: '6 kademelik zincir yap',
    icon: 'chain',
    target: 6,
    reward: 600,
    progress: (s) => s.bestCascade,
  },
  {
    id: 'boss-1',
    name: 'Muhafızı Devir',
    description: '1 boss yen',
    icon: 'boss',
    target: 1,
    reward: 200,
    progress: (s) => s.bossesDefeated,
  },
  {
    id: 'boss-all',
    name: 'Sekiz Krallık',
    description: `${WORLD_COUNT} bossun hepsini yen`,
    icon: 'trophy',
    target: WORLD_COUNT,
    reward: 2000,
    progress: (s) => s.bossesDefeated,
  },
  {
    id: 'stars-100',
    name: 'Yıldız Toplayıcı',
    description: '100 yıldız topla',
    icon: 'star',
    target: 100,
    reward: 400,
    progress: (s) => s.totalStars,
  },
  {
    id: 'stars-perfect',
    name: 'Kusursuz',
    description: `${MAX_STARS} yıldızın hepsini topla`,
    icon: 'star',
    target: MAX_STARS,
    reward: 5000,
    progress: (s) => s.totalStars,
  },
  {
    id: 'artificer',
    name: 'Simyacı',
    description: '400 özel taş yarat',
    icon: 'sparkle',
    target: 400,
    reward: 500,
    progress: (s) => s.specialsCreated,
  },
  {
    id: 'harvester',
    name: 'Çekirdek Avcısı',
    description: '50 prizma çekirdeği indir',
    icon: 'core',
    target: 50,
    reward: 600,
    progress: (s) => s.ingredientsDropped,
  },
];

export const achievementProgress = (
  achievement: Achievement,
  stats: PlayerStats,
): { current: number; done: boolean } => {
  const current = Math.min(achievement.progress(stats), achievement.target);
  return { current, done: current >= achievement.target };
};
