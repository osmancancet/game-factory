/** In-level boosters. The rewarded "free booster" ad grants one of these at random. */
import type { IconName } from '../components/Icon';
import { T } from './strings';

export type BoosterId = 'hammer' | 'shuffle' | 'rocket';

export interface Booster {
  id: BoosterId;
  name: string;
  description: string;
  icon: IconName;
  /** coin price in the shop */
  cost: number;
  /** true when the player must then tap a target tile */
  needsTarget: boolean;
}

export const BOOSTERS: readonly Booster[] = [
  {
    id: 'hammer',
    name: T.boosterHammer,
    description: T.boosterHammerDesc,
    icon: 'hammer',
    cost: 150,
    needsTarget: true,
  },
  {
    id: 'shuffle',
    name: T.boosterShuffle,
    description: T.boosterShuffleDesc,
    icon: 'shuffle',
    cost: 120,
    needsTarget: false,
  },
  {
    id: 'rocket',
    name: T.boosterRocket,
    description: T.boosterRocketDesc,
    icon: 'rocket',
    cost: 220,
    needsTarget: true,
  },
];

export const BOOSTER_IDS: readonly BoosterId[] = BOOSTERS.map((b) => b.id);

export const getBooster = (id: BoosterId): Booster =>
  BOOSTERS.find((b) => b.id === id) ?? BOOSTERS[0];
