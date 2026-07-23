/**
 * One icon vocabulary for the whole game.
 *
 * Every glyph the UI shows goes through a semantic name here, mapped to a single
 * icon family (MaterialCommunityIcons — the broadest, most consistent set that
 * ships inside Expo Go, so it renders with no font-loading step). Emoji were
 * quick but they render differently on every OS and read as amateur; a vector
 * set is sharp at any size and tintable to the theme.
 */
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { COLORS } from '../constants/theme';

export type IconName =
  | 'coin'
  | 'star'
  | 'star-outline'
  | 'heart'
  | 'heart-outline'
  | 'shop'
  | 'trophy'
  | 'sound-on'
  | 'sound-off'
  | 'settings'
  | 'streak'
  | 'gift'
  | 'timer'
  | 'play-ad'
  | 'close'
  | 'back'
  | 'retry'
  | 'check'
  | 'lock'
  | 'crown'
  | 'gem'
  | 'chain'
  | 'flag'
  | 'sparkle'
  // gameplay
  | 'crate'
  | 'obsidian'
  | 'jelly'
  | 'core'
  | 'boss'
  | 'hammer'
  | 'shuffle'
  | 'rocket'
  // special tiles
  | 'rocket-h'
  | 'rocket-v'
  | 'bomb'
  | 'rainbow'
  | 'snowflake'
  // worlds
  | 'world-crystal'
  | 'world-flame'
  | 'world-coral'
  | 'world-storm'
  | 'world-ash'
  | 'world-shadow'
  | 'world-void'
  | 'world-heart';

type MCIName = keyof typeof MaterialCommunityIcons.glyphMap;

const MAP: Record<IconName, MCIName> = {
  coin: 'circle-multiple',
  star: 'star',
  'star-outline': 'star-outline',
  heart: 'heart',
  'heart-outline': 'heart-outline',
  shop: 'storefront',
  trophy: 'trophy',
  'sound-on': 'volume-high',
  'sound-off': 'volume-off',
  settings: 'cog',
  streak: 'fire',
  gift: 'gift',
  timer: 'timer-sand',
  'play-ad': 'play-circle',
  close: 'close',
  back: 'chevron-left',
  retry: 'refresh',
  check: 'check-bold',
  lock: 'lock',
  crown: 'crown',
  gem: 'diamond',
  chain: 'link-variant',
  flag: 'flag-checkered',
  sparkle: 'star-four-points',

  crate: 'cube',
  obsidian: 'rhombus',
  jelly: 'grid',
  core: 'diamond-stone',
  boss: 'eye',
  hammer: 'hammer',
  shuffle: 'shuffle-variant',
  rocket: 'rocket-launch',
  'rocket-h': 'arrow-left-right-bold',
  'rocket-v': 'arrow-up-down-bold',
  bomb: 'bomb',
  rainbow: 'star-four-points',
  snowflake: 'snowflake',

  'world-crystal': 'snowflake',
  'world-flame': 'fire',
  'world-coral': 'waves',
  'world-storm': 'lightning-bolt',
  'world-ash': 'cactus',
  'world-shadow': 'spider-web',
  'world-void': 'eye-circle',
  'world-heart': 'diamond-stone',
};

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

export function Icon({ name, size = 20, color = COLORS.text }: IconProps) {
  return <MaterialCommunityIcons name={MAP[name]} size={size} color={color} />;
}
