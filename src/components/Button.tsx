import React, { useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  Text,
  StyleSheet,
  ActivityIndicator,
  StyleProp,
  ViewStyle,
  TextStyle,
  View,
} from 'react-native';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';

export interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  testID?: string;
  accessibilityHint?: string;
}

/** Propriedades de posicionamento: ficam no contêiner externo (área de toque). */
const OUTER_KEYS = /^(margin|alignSelf|flex|position|top|left|right|bottom|zIndex|width|minWidth|maxWidth)/;

function splitStyle(style: StyleProp<ViewStyle>): [ViewStyle, ViewStyle] {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    (OUTER_KEYS.test(key) ? outer : inner)[key] = value;
  }
  return [outer as ViewStyle, inner as ViewStyle];
}

/**
 * Botão padrão. A animação de "afundar" fica num Animated.View interno:
 * Animated + Pressable com estilo em função não aplica o estilo (o botão
 * ficava sem fundo, invisível — texto branco sobre branco).
 */
export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  textStyle,
  icon,
  iconPosition = 'right',
  testID,
  accessibilityHint,
}) => {
  const isPrimary = variant === 'primary';
  const isSecondary = variant === 'secondary';
  const isOutline = variant === 'outline';
  const isGhost = variant === 'ghost';
  const inactive = disabled || loading;
  const [outerStyle, innerStyle] = splitStyle(style);

  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const animateTo = (toValue: number) =>
    Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 6 }).start();

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        setPressed(true);
        animateTo(0.97);
      }}
      onPressOut={() => {
        setPressed(false);
        animateTo(1);
      }}
      disabled={inactive}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={outerStyle}
    >
      <Animated.View
        style={[
          styles.buttonBase,
          isPrimary && styles.primaryButton,
          isSecondary && styles.secondaryButton,
          isOutline && styles.outlineButton,
          disabled && styles.disabledButton,
          innerStyle,
          pressed && !inactive && styles.pressed,
          { transform: [{ scale }] },
        ]}
      >
        {loading ? (
          <ActivityIndicator
            color={isPrimary ? colors.onPrimary : colors.primary}
            testID={testID ? `${testID}-loading` : undefined}
          />
        ) : (
          <View style={styles.contentRow}>
            {icon && iconPosition === 'left' && <View style={styles.iconLeft}>{icon}</View>}
            <Text
              numberOfLines={1}
              style={[
                styles.textBase,
                isPrimary && styles.primaryText,
                isSecondary && styles.secondaryText,
                isOutline && styles.outlineText,
                isGhost && styles.ghostText,
                disabled && styles.disabledText,
                textStyle,
              ]}
            >
              {title}
            </Text>
            {icon && iconPosition === 'right' && <View style={styles.iconRight}>{icon}</View>}
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  buttonBase: {
    height: 52,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButton: {
    backgroundColor: colors.primaryContainer,
    shadowColor: colors.onSurface,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceContainerLow,
  },
  outlineButton: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: colors.surfaceContainerHigh,
  },
  disabledButton: {
    backgroundColor: colors.surfaceContainerHigh,
    shadowOpacity: 0,
    elevation: 0,
  },
  textBase: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  primaryText: {
    color: colors.onPrimary,
  },
  secondaryText: {
    color: colors.onSurface,
  },
  outlineText: {
    color: colors.onSurface,
  },
  pressed: {
    opacity: 0.85,
  },
  ghostText: {
    color: colors.onSurfaceVariant,
  },
  disabledText: {
    color: colors.outline,
  },
  iconLeft: {
    marginRight: spacing.sm,
  },
  iconRight: {
    marginLeft: spacing.sm,
  },
});
