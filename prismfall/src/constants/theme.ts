/** Colours, type scale and spacing. No gameplay numbers here — those live in config.ts. */

/**
 * The gem shapes. Each colour is also a distinct silhouette, so the board reads
 * for colour-blind players and simply looks richer than six recoloured squares.
 * `Gem.tsx` draws these as gradient-filled SVG.
 */
export type GemShape = 'diamond' | 'circle' | 'triangle' | 'square' | 'star' | 'hexagon';

export interface GemColor {
  /** mid tone, the gem's "true" colour */
  base: string;
  /** top highlight, where the light hits */
  light: string;
  /** bottom/edge shadow */
  dark: string;
  /** the specular glint colour */
  glow: string;
  /** the brightest facet tone (a lit cut face) */
  facetLight: string;
  /** the darkest facet tone (a shaded cut face) */
  facetDark: string;
  /** thin bright edge that catches the light */
  rim: string;
  shape: GemShape;
}

/** The six gems, indexed exactly as `Cell.color`. */
export const GEM_COLORS: readonly GemColor[] = [
  { base: '#ff3b5c', light: '#ffb3c2', dark: '#8f0a25', glow: '#ffe0e6', facetLight: '#ff7d94', facetDark: '#c31338', rim: '#ffd0da', shape: 'diamond' }, // 0 ruby
  { base: '#ffb020', light: '#ffe6a0', dark: '#9a5f00', glow: '#fff4d0', facetLight: '#ffd066', facetDark: '#cc7f00', rim: '#ffeec2', shape: 'circle' }, // 1 amber
  { base: '#20d9a8', light: '#96ffe2', dark: '#067a5c', facetLight: '#5cf0c8', facetDark: '#0fa27c', glow: '#d6fff4', rim: '#c2fff0', shape: 'triangle' }, // 2 jade
  { base: '#39a6ff', light: '#a8dcff', dark: '#0c5399', facetLight: '#6ec2ff', facetDark: '#1a78d6', glow: '#dcefff', rim: '#cfe9ff', shape: 'square' }, // 3 azure
  { base: '#a878ff', light: '#dcc4ff', dark: '#552cb8', facetLight: '#c09cff', facetDark: '#7a4ad6', glow: '#efe4ff', rim: '#e6d8ff', shape: 'star' }, // 4 amethyst
  { base: '#dfe4ff', light: '#ffffff', dark: '#8890c0', facetLight: '#f2f4ff', facetDark: '#aab0e0', glow: '#ffffff', rim: '#ffffff', shape: 'hexagon' }, // 5 quartz
];

export const COLORS = {
  bg: '#080711',
  bgElevated: '#0f0d1c',
  surface: '#17152a',
  surfaceAlt: '#211d3a',
  surfaceGlass: 'rgba(255,255,255,0.04)',
  border: '#2c2850',
  borderBright: '#403a72',
  text: '#f4f2ff',
  textDim: '#9a95c0',
  textFaint: '#6a6690',
  gold: '#ffc93c',
  goldDark: '#c98a00',
  heart: '#ff4d6d',
  heartDark: '#3a1420',
  star: '#ffd166',
  success: '#25e0b0',
  danger: '#ff5c72',
  rainbow: '#ffffff',
  overlay: 'rgba(5,4,12,0.9)',
  /** the one translucent black used by every floating HUD surface (pills, badges, bars) */
  hudSurface: 'rgba(0,0,0,0.4)',
} as const;

export const SPACING = { xs: 4, sm: 8, md: 14, lg: 22, xl: 34 } as const;

export const RADIUS = { sm: 10, md: 16, lg: 24, xl: 30, pill: 999 } as const;

export const TYPE = {
  display: { fontSize: 42, fontWeight: '900', letterSpacing: 0.5 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: 0.2 },
  heading: { fontSize: 19, fontWeight: '800' },
  body: { fontSize: 15, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '700' },
  tiny: { fontSize: 11, fontWeight: '700' },
} as const;

/** Reusable elevation. iOS reads shadow*, Android reads elevation. */
export const SHADOW = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  button: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  glow: (color: string) => ({
    shadowColor: color,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 12,
    elevation: 10,
  }),
} as const;
