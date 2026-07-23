/** The eight realms. Purely cosmetic — difficulty comes from `config.ts`. */
import type { IconName } from '../components/Icon';

export interface World {
  id: number;
  name: string;
  tagline: string;
  /** background gradient, top -> bottom */
  gradient: [string, string, string];
  /** accent used for the world's map nodes and boss */
  accent: string;
  bossName: string;
  icon: IconName;
}

export const WORLDS: readonly World[] = [
  {
    id: 1,
    name: 'Kristal Vadi',
    tagline: 'Işığın ilk kırıldığı yer',
    gradient: ['#0b1a2e', '#12203a', '#0a1220'],
    accent: '#5fd3ff',
    bossName: 'Buz Muhafızı',
    icon: 'world-crystal',
  },
  {
    id: 2,
    name: 'Alev Ocağı',
    tagline: 'Prizmalar burada dövülür',
    gradient: ['#2a0f10', '#3d1512', '#160809'],
    accent: '#ff7a45',
    bossName: 'Köz Devi',
    icon: 'world-flame',
  },
  {
    id: 3,
    name: 'Derin Mercan',
    tagline: 'Basıncın altında parlayanlar',
    gradient: ['#04222b', '#083b47', '#02141a'],
    accent: '#3ff0c8',
    bossName: 'Girdap Efendisi',
    icon: 'world-coral',
  },
  {
    id: 4,
    name: 'Fırtına Zirvesi',
    tagline: 'Şimşeğin taşa dönüştüğü doruk',
    gradient: ['#1b1533', '#2c2352', '#100c22'],
    accent: '#b98cff',
    bossName: 'Gök Çekici',
    icon: 'world-storm',
  },
  {
    id: 5,
    name: 'Kül Çölü',
    tagline: 'Sönmüş yıldızların tozu',
    gradient: ['#2b1d0e', '#4a3418', '#170f06'],
    accent: '#e6a23c',
    bossName: 'Kum Yazıcısı',
    icon: 'world-ash',
    },
  {
    id: 6,
    name: 'Gölge Labirenti',
    tagline: 'Işığın kendini kaybettiği yol',
    gradient: ['#161428', '#241f45', '#0c0b18'],
    accent: '#9a8cff',
    bossName: 'Dokumacı',
    icon: 'world-shadow',
  },
  {
    id: 7,
    name: 'Boşluk Tapınağı',
    tagline: 'Renklerin bittiği son eşik',
    gradient: ['#14001f', '#25063a', '#080010'],
    accent: '#ff5fa8',
    bossName: 'Boşluğun Gözü',
    icon: 'world-void',
  },
  {
    id: 8,
    name: 'Prizmanın Kalbi',
    tagline: 'Her şeyin kırıldığı tek nokta',
    gradient: ['#001a1a', '#04333a', '#000d0f'],
    accent: '#7dfbe0',
    bossName: 'İlk Prizma',
    icon: 'world-heart',
  },
];

export const worldOf = (levelId: number, levelsPerWorld: number): number =>
  Math.floor((levelId - 1) / levelsPerWorld) + 1;

export const getWorld = (id: number): World => WORLDS[Math.min(Math.max(id, 1), WORLDS.length) - 1];
