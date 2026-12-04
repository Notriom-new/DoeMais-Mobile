import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';

export type SnackbarVariant = 'success' | 'error' | 'info';

export interface SnackbarProps {
  visible: boolean;
  message: string;
  variant?: SnackbarVariant;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  /** Distância da borda inferior (para ficar acima da barra de abas). */
  bottomOffset?: number;
}

const ICONS: Record<SnackbarVariant, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  success: 'check-circle',
  error: 'alert-circle',
  info: 'information',
};

const ICON_COLORS: Record<SnackbarVariant, string> = {
  success: colors.primaryFixedDim,
  error: '#fca5a5',
  info: '#93c5fd',
};

export const Snackbar: React.FC<SnackbarProps> = ({
  visible,
  message,
  variant = 'info',
  actionLabel,
  onAction,
  onDismiss,
  bottomOffset = 80,
}) => {
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(progress, {
      toValue: visible ? 1 : 0,
      useNativeDriver: true,
      friction: 9,
      tension: 80,
    }).start();
  }, [visible, progress]);

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      style={[
        styles.wrapper,
        { bottom: bottomOffset },
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
          ],
        },
      ]}
    >
      <View
        style={styles.snackbar}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        testID="snackbar"
      >
        <MaterialCommunityIcons name={ICONS[variant]} size={20} color={ICON_COLORS[variant]} />
        <Text style={styles.message} numberOfLines={3}>
          {message}
        </Text>
        {actionLabel && onAction ? (
          <TouchableOpacity
            onPress={onAction}
            style={styles.action}
            testID="snackbar-action"
            accessibilityRole="button"
          >
            <Text style={styles.actionText}>{actionLabel}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={onDismiss}
            style={styles.action}
            accessibilityLabel="Fechar aviso"
            hitSlop={8}
          >
            <MaterialCommunityIcons name="close" size={18} color={colors.outline} />
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 100,
    elevation: 10,
  },
  snackbar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.onSurface,
    borderRadius: borderRadius.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 52,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
  },
  message: {
    flex: 1,
    color: '#ffffff',
    fontSize: 14,
    marginHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  action: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: colors.primaryFixedDim,
    fontWeight: '700',
    fontSize: 14,
    letterSpacing: 0.3,
  },
});
