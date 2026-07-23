/** Small shared primitives. Nothing here knows about gameplay. */
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { COLORS, RADIUS, SHADOW, SPACING } from '../constants/theme';
import { tapLight } from '../utils/haptics';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'ghost' | 'gold' | 'danger' | 'success';

interface ButtonProps {
  label?: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
  compact?: boolean;
}

const VARIANT: Record<Variant, { grad: [string, string]; fg: string; border: string }> = {
  primary: { grad: ['#2a2648', '#1c1934'], fg: COLORS.text, border: COLORS.borderBright },
  ghost: { grad: ['transparent', 'transparent'], fg: COLORS.textDim, border: COLORS.border },
  gold: { grad: ['#ffd766', '#f2a91e'], fg: '#2a1c00', border: '#ffe9a6' },
  danger: { grad: ['#ff6b7e', '#e23a52'], fg: '#2a0008', border: '#ffb3bd' },
  success: { grad: ['#3af0be', '#16b892'], fg: '#00251c', border: '#a6ffe6' },
};

export function Button({ label, onPress, variant = 'primary', disabled, style, icon, compact }: ButtonProps) {
  const skin = VARIANT[variant];
  const solid = variant !== 'ghost';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        tapLight();
        onPress();
      }}
      style={({ pressed }) => [
        solid && SHADOW.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <LinearGradient
        colors={skin.grad}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[
          styles.button,
          compact && styles.buttonCompact,
          { borderColor: skin.border },
          variant === 'ghost' && styles.ghost,
        ]}
      >
        {/* Glossy top highlight on solid buttons. */}
        {solid && <View style={styles.buttonSheen} pointerEvents="none" />}
        {icon ? <Icon name={icon} size={compact ? 17 : 19} color={skin.fg} /> : null}
        {label ? <Text style={[styles.buttonLabel, { color: skin.fg }]}>{label}</Text> : null}
      </LinearGradient>
    </Pressable>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.panel, SHADOW.card, style]}>
      <View style={styles.panelSheen} pointerEvents="none" />
      {children}
    </View>
  );
}

export function Pill({ icon, value, tint }: { icon: IconName; value: string | number; tint?: string }) {
  return (
    <View style={styles.pill}>
      <Icon name={icon} size={15} color={tint ?? COLORS.textDim} />
      <Text style={[styles.pillValue, tint ? { color: tint } : null]}>{value}</Text>
    </View>
  );
}

export function StarRow({ stars, size = 16 }: { stars: number; size?: number }) {
  return (
    <View style={styles.starRow}>
      {[1, 2, 3].map((n) => (
        <Icon
          key={n}
          name={n <= stars ? 'star' : 'star-outline'}
          size={size}
          color={n <= stars ? COLORS.star : 'rgba(255,255,255,0.22)'}
        />
      ))}
    </View>
  );
}

export function ProgressBar({ value, max, tint }: { value: number; max: number; tint: string }) {
  const pct = max <= 0 ? 0 : Math.min(1, value / max);
  return (
    <View style={styles.barTrack}>
      <View style={[styles.barFill, { width: `${pct * 100}%`, backgroundColor: tint }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.md + 2,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  buttonCompact: { paddingVertical: 9, paddingHorizontal: SPACING.md },
  ghost: { backgroundColor: COLORS.surfaceGlass },
  buttonSheen: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: '48%',
    borderTopLeftRadius: RADIUS.pill,
    borderTopRightRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.4 },
  buttonLabel: { fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },

  panel: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderBright,
    padding: SPACING.lg,
    overflow: 'hidden',
  },
  panelSheen: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.hudSurface,
    borderRadius: RADIUS.pill,
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillValue: { color: COLORS.text, fontWeight: '800', fontSize: 14 },

  starRow: { flexDirection: 'row', gap: 2 },

  barTrack: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: RADIUS.pill },
});
