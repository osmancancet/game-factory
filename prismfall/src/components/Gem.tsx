/**
 * A single gem, drawn as a faceted SVG jewel — with NO gradient or clip-path
 * references at all.
 *
 * That constraint is load-bearing: Expo Go ships its own precompiled
 * react-native-svg native module, and when the JS side is newer the `url(#id)`
 * brush/clip references silently fail — gradients fill BLACK and clips are
 * ignored. On the board that painted a dark ellipse over every tile. So every
 * effect here is pure geometry with flat, semi-transparent fills:
 *
 *   - volume comes from per-facet tones (faces angled to the top-left light are
 *     bright, faces angled away are dark),
 *   - the crown highlight is an inset copy of the silhouette scaled toward the
 *     light focus — geometrically inside the shape, no clipping needed,
 *   - grounding comes from a second inset copy scaled toward the lower-right,
 *     filled with translucent black.
 *
 * Geometry is pure and memoised; only the six colour sets differ.
 */
import { memo, useMemo } from 'react';
import Svg, { Ellipse, Path } from 'react-native-svg';

import { GEM_COLORS, type GemColor, type GemShape } from '../constants/theme';

interface Pt {
  x: number;
  y: number;
}

/** Vertices of a regular polygon / star, centred at (50,50), first point up. */
function polygonPoints(n: number, radius: number, rotation = -90): Pt[] {
  const step = 360 / n;
  return Array.from({ length: n }, (_, i) => {
    const a = ((rotation + i * step) * Math.PI) / 180;
    return { x: 50 + radius * Math.cos(a), y: 50 + radius * Math.sin(a) };
  });
}

function starPoints(spikes: number, outer: number, inner: number): Pt[] {
  const step = 180 / spikes;
  return Array.from({ length: spikes * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((-90 + i * step) * Math.PI) / 180;
    return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
  });
}

function shapePoints(shape: GemShape): Pt[] {
  switch (shape) {
    case 'diamond':
      return polygonPoints(4, 46);
    case 'triangle':
      return [
        { x: 50, y: 9 },
        { x: 89, y: 83 },
        { x: 11, y: 83 },
      ];
    case 'square':
      return polygonPoints(4, 52, -45); // axis-aligned square
    case 'star':
      return starPoints(5, 47, 20);
    case 'hexagon':
      return polygonPoints(6, 46);
    case 'circle':
    default:
      return [];
  }
}

/**
 * The silhouette scaled toward a focus point. For our convex/star-shaped
 * outlines with an interior focus this always lands inside the original —
 * which is what lets the highlight skip clipping altogether.
 */
const insetToward = (points: Pt[], focus: Pt, k: number): Pt[] =>
  points.map((p) => ({ x: focus.x + (p.x - focus.x) * k, y: focus.y + (p.y - focus.y) * k }));

/* --------------------------------------------------------------- colour mix */

const hexToRgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return `#${toHex(ar + (br - ar) * t)}${toHex(ag + (bg - ag) * t)}${toHex(ab + (bb - ab) * t)}`;
}

interface Facet {
  d: string;
  tone: string;
}

/** Triangular facets from the centre to each edge, toned by facing direction. */
function facetsFor(points: Pt[], gem: GemColor): Facet[] {
  const cx = 50;
  const cy = 50;
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    const mx = (p.x + q.x) / 2;
    const my = (p.y + q.y) / 2;
    // Direction from centre to the facet's outer edge; light comes from top-left.
    const dx = mx - cx;
    const dy = my - cy;
    const len = Math.hypot(dx, dy) || 1;
    // dot with light dir (-0.55,-0.83): +1 = fully lit, -1 = fully shaded.
    const lit = (dx / len) * -0.55 + (dy / len) * -0.83;
    const t = 1 - (lit + 1) / 2; // 0 = lightest, 1 = darkest
    return {
      d: `M${cx},${cy} L${p.x.toFixed(2)},${p.y.toFixed(2)} L${q.x.toFixed(2)},${q.y.toFixed(2)} Z`,
      tone: mix(gem.facetLight, gem.facetDark, t),
    };
  });
}

const outline = (points: Pt[]): string =>
  `M${points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' L')} Z`;

/** Where the light strikes the crown, and where the shadow pools. */
const LIGHT_FOCUS: Pt = { x: 44, y: 37 };
const SHADE_FOCUS: Pt = { x: 56, y: 66 };

/* -------------------------------------------------------------------- view */

interface GemProps {
  color: number;
  size: number;
}

function GemView({ color, size }: GemProps) {
  const gem = GEM_COLORS[color];
  const { facets, path, crown, crownHot, ground } = useMemo(() => {
    const pts = shapePoints(gem.shape);
    return {
      facets: facetsFor(pts, gem),
      path: outline(pts),
      crown: pts.length ? outline(insetToward(pts, LIGHT_FOCUS, 0.62)) : '',
      crownHot: pts.length ? outline(insetToward(pts, LIGHT_FOCUS, 0.34)) : '',
      ground: pts.length ? outline(insetToward(pts, SHADE_FOCUS, 0.55)) : '',
    };
  }, [gem]);

  const round = gem.shape === 'circle';

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {round ? (
        <>
          {/* Cabochon: base disc, pooled shadow, broad highlight, hot core. */}
          <Ellipse cx={50} cy={50} rx={45} ry={45} fill={gem.dark} />
          <Ellipse cx={50} cy={50} rx={42.5} ry={42.5} fill={gem.base} stroke={gem.rim} strokeWidth={1.5} />
          <Ellipse cx={56} cy={60} rx={30} ry={26} fill="#000000" opacity={0.16} />
          <Ellipse cx={41} cy={36} rx={22} ry={17} fill={gem.light} opacity={0.55} />
          <Ellipse cx={38} cy={32} rx={12} ry={8.5} fill={gem.glow} opacity={0.8} />
        </>
      ) : (
        <>
          {/* Cut faces. */}
          {facets.map((f, i) => (
            <Path key={i} d={f.d} fill={f.tone} stroke={gem.dark} strokeWidth={0.6} strokeLinejoin="round" />
          ))}
          {/* Pooled shadow toward the lower right grounds the stone. */}
          <Path d={ground} fill="#000000" opacity={0.14} />
          {/* Crown light: two inset silhouettes toward the light focus. */}
          <Path d={crown} fill={gem.light} opacity={0.28} />
          <Path d={crownHot} fill={gem.glow} opacity={0.4} />
          {/* Bright rim that catches the light. */}
          <Path d={path} fill="none" stroke={gem.rim} strokeWidth={1.6} strokeLinejoin="round" />
        </>
      )}

      {/* Tiny hot glint — inside every silhouette at this position and size. */}
      <Ellipse cx={41} cy={33} rx={5} ry={3.4} fill="#ffffff" opacity={0.9} />
    </Svg>
  );
}

export const Gem = memo(GemView);

/* ------------------------------------------------------------ rainbow gem */

const PRISM = ['#ff3b5c', '#ffb020', '#20d9a8', '#39a6ff', '#a878ff', '#ff5fa8'];

/** The colourless wildcard: a prism disc of coloured slices around a white core. */
function RainbowGemView({ size }: { size: number }) {
  const slices = useMemo(() => {
    const pts = polygonPoints(PRISM.length, 46);
    return pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length];
      return {
        d: `M50,50 L${p.x.toFixed(2)},${p.y.toFixed(2)} L${q.x.toFixed(2)},${q.y.toFixed(2)} Z`,
        color: PRISM[i],
      };
    });
  }, []);

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {slices.map((s, i) => (
        <Path key={i} d={s.d} fill={s.color} stroke="#ffffff" strokeWidth={0.8} strokeLinejoin="round" />
      ))}
      {/* Stacked translucent discs stand in for a radial core — no gradients. */}
      <Ellipse cx={50} cy={50} rx={30} ry={30} fill="#ffffff" opacity={0.35} />
      <Ellipse cx={50} cy={50} rx={22} ry={22} fill="#ffffff" opacity={0.55} />
      <Ellipse cx={50} cy={50} rx={13} ry={13} fill="#ffffff" opacity={0.9} />
      <Ellipse cx={40} cy={32} rx={16} ry={10} fill="#ffffff" opacity={0.6} />
    </Svg>
  );
}

export const RainbowGem = memo(RainbowGemView);
