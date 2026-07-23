/**
 * The atmospheric backdrop behind every screen.
 *
 * A flat two-stop gradient reads as "developer default"; depth is what makes a
 * screen feel authored. This layers:
 *   1. the world's own multi-stop gradient (the base mood),
 *   2. a large soft accent glow near the top (a light source),
 *   3. a field of out-of-focus bokeh discs (depth / bokeh),
 *   4. a scatter of faint sparkles (life).
 *
 * All the sprites are tinted white PNGs (`assets/sprites/`), coloured per-scene
 * via expo-image's `tintColor`. Placement is deterministic from a seed so a
 * given world always looks the same and no layout thrashes between renders.
 * The drift is one slow, cheap Reanimated loop shared by the whole bokeh field.
 */
import { useEffect, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { createRng } from '../utils/rng';

const GLOW = require('../../assets/sprites/glow-soft.png');
const BOKEH = require('../../assets/sprites/bokeh.png');
const SPARK = require('../../assets/sprites/spark.png');

interface SceneBackgroundProps {
  gradient: readonly [string, string, string];
  accent: string;
  /** stable seed so a world's starfield never reshuffles */
  seed: number;
  /** dial the whole effect down on busy screens (e.g. the board) */
  intensity?: number;
}

interface Disc {
  x: number;
  y: number;
  size: number;
  opacity: number;
  white: boolean;
}

interface Star {
  x: number;
  y: number;
  size: number;
  opacity: number;
}

export function SceneBackground({ gradient, accent, seed, intensity = 1 }: SceneBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const drift = useSharedValue(0);

  const { discs, stars } = useMemo(() => {
    const rng = createRng(seed * 2654435761 + 7);
    const discList: Disc[] = [];
    const count = Math.round(8 * intensity);
    for (let i = 0; i < count; i += 1) {
      discList.push({
        x: rng.next() * width,
        y: rng.next() * height,
        size: 70 + rng.next() * 190,
        opacity: (0.05 + rng.next() * 0.14) * intensity,
        white: rng.next() < 0.4,
      });
    }
    const starList: Star[] = [];
    const starCount = Math.round(22 * intensity);
    for (let i = 0; i < starCount; i += 1) {
      starList.push({
        x: rng.next() * width,
        y: rng.next() * height,
        size: 6 + rng.next() * 12,
        opacity: (0.1 + rng.next() * 0.35) * intensity,
      });
    }
    return { discs: discList, stars: starList };
  }, [width, height, seed, intensity]);

  // One slow shared loop: the bokeh field breathes upward and resets.
  useEffect(() => {
    drift.value = withRepeat(withTiming(1, { duration: 18000, easing: Easing.linear }), -1, false);
  }, [drift]);
  const driftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -drift.value * 40 }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={gradient}
        start={{ x: 0.25, y: 0 }}
        end={{ x: 0.75, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Top light source. */}
      <Image
        source={GLOW}
        tintColor={accent}
        contentFit="fill"
        style={{
          position: 'absolute',
          top: -height * 0.35,
          left: width * 0.5 - height * 0.55,
          width: height * 1.1,
          height: height * 0.9,
          opacity: 0.22 * intensity,
        }}
      />

      {/* Depth field. */}
      <Animated.View style={[StyleSheet.absoluteFill, driftStyle]}>
        {discs.map((d, i) => (
          <Image
            key={`b${i}`}
            source={BOKEH}
            tintColor={d.white ? '#ffffff' : accent}
            contentFit="fill"
            style={{
              position: 'absolute',
              left: d.x - d.size / 2,
              top: d.y - d.size / 2,
              width: d.size,
              height: d.size,
              opacity: d.opacity,
            }}
          />
        ))}
        {stars.map((s, i) => (
          <Image
            key={`s${i}`}
            source={SPARK}
            tintColor="#ffffff"
            contentFit="fill"
            style={{
              position: 'absolute',
              left: s.x - s.size / 2,
              top: s.y - s.size / 2,
              width: s.size,
              height: s.size,
              opacity: s.opacity,
            }}
          />
        ))}
      </Animated.View>

      {/* Vignette: darken the edges so content pops. */}
      <LinearGradient
        colors={['transparent', 'transparent', 'rgba(0,0,0,0.35)']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </View>
  );
}
