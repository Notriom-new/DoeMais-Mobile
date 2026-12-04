import * as Haptics from 'expo-haptics';

/** Vibração tátil. Falhas (web, aparelho sem motor) são ignoradas. */
const safe = (fn: () => Promise<void>) => {
  fn().catch(() => undefined);
};

export const haptics = {
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  tap: () => safe(() => Haptics.selectionAsync()),
};
