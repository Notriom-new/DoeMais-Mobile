import React from 'react';
import { Image, ImageSourcePropType, StyleProp, StyleSheet, ImageStyle } from 'react-native';
import { DonationCategory, DonationItem } from '../types/inventory';
import { colors } from '../theme/colors';

/** Ilustrações do estoque de demonstração (geradas por scripts/build-illustrations.js). */
const DEMO_IMAGES: Record<string, ImageSourcePropType> = {
  arroz: require('../../assets/items/arroz.png'),
  leite: require('../../assets/items/leite.png'),
  sabonete: require('../../assets/items/sabonete.png'),
  cobertor: require('../../assets/items/cobertor.png'),
  socorros: require('../../assets/items/socorros.png'),
};

/** Imagem padrão de cada categoria, para itens sem foto. */
const CATEGORY_IMAGES: Record<DonationCategory, ImageSourcePropType> = {
  Alimentos: require('../../assets/items/alimentos.png'),
  Higiene: require('../../assets/items/higiene.png'),
  Vestuário: require('../../assets/items/vestuario.png'),
  Medicamentos: require('../../assets/items/medicamentos.png'),
};

export function resolveItemImage(
  image: string | undefined,
  category: DonationCategory
): ImageSourcePropType {
  if (image?.startsWith('demo:')) {
    const demo = DEMO_IMAGES[image.slice(5)];
    if (demo) return demo;
  } else if (image && /^(data:image\/|https?:\/\/|file:)/.test(image)) {
    return { uri: image };
  }
  return CATEGORY_IMAGES[category] ?? CATEGORY_IMAGES.Alimentos;
}

/** true quando o item tem foto própria (não a imagem padrão da categoria). */
export const hasOwnPhoto = (item: Pick<DonationItem, 'image'>) =>
  Boolean(item.image && !item.image.startsWith('demo:'));

export interface ItemImageProps {
  item: Pick<DonationItem, 'image' | 'category' | 'name'>;
  size?: number;
  radius?: number;
  style?: StyleProp<ImageStyle>;
  testID?: string;
}

export const ItemImage: React.FC<ItemImageProps> = ({ item, size = 48, radius, style, testID }) => (
  <Image
    source={resolveItemImage(item.image, item.category)}
    style={[
      styles.image,
      { width: size, height: size, borderRadius: radius ?? Math.round(size * 0.22) },
      style,
    ]}
    resizeMode="cover"
    accessibilityLabel={`Imagem de ${item.name}`}
    testID={testID}
  />
);

const styles = StyleSheet.create({
  image: {
    backgroundColor: colors.surfaceContainerLow,
  },
});
