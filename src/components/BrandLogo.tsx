import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';

export interface BrandLogoProps {
  /** Lado do símbolo em pixels. */
  size?: number;
  /** Exibe o nome "DoeMais" ao lado/abaixo do símbolo. */
  showName?: boolean;
  direction?: 'row' | 'column';
}

const logoSource = require('../../assets/logo-mark.png');

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 40,
  showName = true,
  direction = 'row',
}) => {
  const fontSize = direction === 'column' ? Math.round(size * 0.32) : Math.round(size * 0.5);
  return (
    <View
      style={[styles.container, { flexDirection: direction }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="DoeMais"
    >
      <Image
        source={logoSource}
        style={{ width: size, height: size, borderRadius: size * 0.22 }}
        resizeMode="contain"
      />
      {showName && (
        <View
          style={[
            styles.nameRow,
            direction === 'row' ? { marginLeft: size * 0.25 } : { marginTop: size * 0.14 },
          ]}
        >
          <Text style={[styles.doe, { fontSize }]}>Doe</Text>
          <Text style={[styles.mais, { fontSize }]}>Mais</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  doe: {
    fontWeight: '800',
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  mais: {
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: -0.3,
  },
});
