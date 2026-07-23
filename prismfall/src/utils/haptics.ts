/**
 * Crash-proof haptics. `expo-haptics` throws on simulators, on devices with the
 * taptic engine disabled, and on web. Feedback is a nice-to-have, never a reason
 * for the game to die mid-cascade.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

const safely = (run: () => Promise<void>): void => {
  if (!supported) return;
  run().catch(() => {
    /* haptics are cosmetic — swallow */
  });
};

export const tapLight = (): void =>
  safely(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));

export const tapMedium = (): void =>
  safely(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));

export const tapHeavy = (): void =>
  safely(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));

export const notifySuccess = (): void =>
  safely(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

export const notifyWarning = (): void =>
  safely(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));

export const notifyError = (): void =>
  safely(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));

/** Cascades get louder as the chain grows. */
export const cascadeFeedback = (depth: number): void => {
  if (depth <= 1) tapLight();
  else if (depth <= 3) tapMedium();
  else tapHeavy();
};
