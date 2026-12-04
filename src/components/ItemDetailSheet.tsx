import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';
import { DonationItem, StockMovement } from '../types/inventory';
import { getItemStatus, checkExpirationAlert } from '../domain/inventory';
import { formatDateBR, formatDateTimeBR } from '../domain/date';
import { Badge } from './Badge';
import { Button } from './Button';
import { hasOwnPhoto, ItemImage } from './ItemImage';
import { STATUS_BADGES } from './statusBadges';
import { PhotoSource } from '../services/photo';

export interface ItemDetailSheetProps {
  item: DonationItem | null;
  movements: StockMovement[];
  onClose: () => void;
  onExit: (item: DonationItem) => void;
  onEntry: (item: DonationItem) => void;
  /** Tira/escolhe uma foto (ou remove, com null). Ausente = sem edição de foto. */
  onChangePhoto?: (item: DonationItem, source: PhotoSource | null) => Promise<void>;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const Detail: React.FC<{ icon: IconName; label: string; value: string }> = ({ icon, label, value }) => (
  <View style={styles.detailRow}>
    <MaterialCommunityIcons name={icon} size={18} color={colors.onSurfaceVariant} />
    <Text style={styles.detailLabel}>{label}</Text>
    <Text style={styles.detailValue} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

/** Ficha do item: foto, dados, últimas movimentações e atalhos de entrada/saída. */
export const ItemDetailSheet: React.FC<ItemDetailSheetProps> = ({
  item,
  movements,
  onClose,
  onExit,
  onEntry,
  onChangePhoto,
}) => {
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMenu, setPhotoMenu] = useState(false);

  if (!item) return null;

  const badge = STATUS_BADGES[getItemStatus(item)];
  const expiry = item.isNonPerishable
    ? 'Não perecível'
    : item.expirationDate
      ? (() => {
          const { daysRemaining } = checkExpirationAlert(item.expirationDate);
          const when =
            daysRemaining === null
              ? ''
              : daysRemaining < 0
                ? ` (venceu há ${-daysRemaining} dia${daysRemaining === -1 ? '' : 's'})`
                : daysRemaining === 0
                  ? ' (vence hoje)'
                  : ` (em ${daysRemaining} dia${daysRemaining === 1 ? '' : 's'})`;
          return `${formatDateBR(item.expirationDate)}${when}`;
        })()
      : 'Não informada';
  const history = movements.filter((m) => m.itemId === item.id).slice(0, 5);

  const changePhoto = async (source: PhotoSource | null) => {
    if (!onChangePhoto) return;
    setPhotoMenu(false);
    setPhotoBusy(true);
    try {
      await onChangePhoto(item, source);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fechar detalhes" />
      <View style={styles.sheet} testID="item-detail" accessibilityViewIsModal>
        <View style={styles.handle} />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.headerRow}>
            <View>
              <ItemImage item={item} size={96} radius={20} testID="item-detail-image" />
              {photoBusy && (
                <View style={styles.photoBusy}>
                  <ActivityIndicator color={colors.onPrimary} />
                </View>
              )}
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>{item.name}</Text>
              <Text style={styles.subtitle}>{item.category}</Text>
              <View style={styles.badgeRow}>
                <Badge label={badge.label} variant={badge.variant} />
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Fechar"
              testID="item-detail-close"
            >
              <MaterialCommunityIcons name="close" size={22} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          {onChangePhoto && (
            <View style={styles.photoRow}>
              {photoMenu ? (
                <>
                  <TouchableOpacity style={styles.photoBtn} onPress={() => changePhoto('camera')} testID="photo-camera">
                    <MaterialCommunityIcons name="camera-outline" size={18} color={colors.primary} />
                    <Text style={styles.photoBtnText}>Câmera</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.photoBtn} onPress={() => changePhoto('library')} testID="photo-library">
                    <MaterialCommunityIcons name="image-outline" size={18} color={colors.primary} />
                    <Text style={styles.photoBtnText}>Galeria</Text>
                  </TouchableOpacity>
                  {hasOwnPhoto(item) && (
                    <TouchableOpacity style={styles.photoBtn} onPress={() => changePhoto(null)} testID="photo-remove">
                      <MaterialCommunityIcons name="image-remove" size={18} color={colors.error} />
                      <Text style={[styles.photoBtnText, styles.danger]}>Remover</Text>
                    </TouchableOpacity>
                  )}
                </>
              ) : (
                <TouchableOpacity
                  style={styles.photoBtn}
                  onPress={() => setPhotoMenu(true)}
                  disabled={photoBusy}
                  testID="photo-change"
                >
                  <MaterialCommunityIcons name="camera-plus-outline" size={18} color={colors.primary} />
                  <Text style={styles.photoBtnText}>
                    {hasOwnPhoto(item) ? 'Trocar foto' : 'Adicionar foto do item'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={styles.stockBox}>
            <Text style={styles.stockLabel}>Estoque disponível</Text>
            <Text style={styles.stockValue}>
              {item.quantity} <Text style={styles.stockUnit}>{item.unit}</Text>
            </Text>
          </View>

          <View style={styles.details}>
            <Detail icon="calendar-clock" label="Validade" value={expiry} />
            <Detail icon="warehouse" label="Local" value={item.location || 'Depósito Geral'} />
            <Detail icon="hand-heart-outline" label="Origem" value={item.source || 'Não informada'} />
            <Detail icon="update" label="Atualizado" value={formatDateTimeBR(item.updatedAt)} />
          </View>

          <View style={styles.actions}>
            <Button
              title="Registrar saída"
              onPress={() => onExit(item)}
              disabled={item.quantity <= 0}
              testID="item-detail-exit"
              icon={<MaterialCommunityIcons name="minus-circle-outline" size={20} color={item.quantity > 0 ? colors.onPrimary : colors.outline} />}
              iconPosition="left"
              style={styles.actionBtn}
            />
            <Button
              title="Nova entrada"
              variant="outline"
              onPress={() => onEntry(item)}
              testID="item-detail-entry"
              icon={<MaterialCommunityIcons name="plus-circle-outline" size={20} color={colors.onSurface} />}
              iconPosition="left"
              style={styles.actionBtn}
            />
          </View>

          <Text style={styles.sectionTitle}>Últimas movimentações</Text>
          {history.length === 0 ? (
            <Text style={styles.empty}>Nenhuma movimentação recente deste item.</Text>
          ) : (
            history.map((m) => (
              <View key={m.id} style={styles.movRow}>
                <MaterialCommunityIcons
                  name={m.reason === 'estorno' ? 'undo-variant' : m.type === 'ENTRY' ? 'arrow-down-bold' : 'arrow-up-bold'}
                  size={16}
                  color={m.type === 'ENTRY' ? colors.statusNormalText : colors.tertiary}
                />
                <Text style={[styles.movText, m.revertedAt ? styles.strike : null]} numberOfLines={1}>
                  {m.type === 'ENTRY' ? '+' : '−'}
                  {m.quantity} · {m.beneficiary || (m.reason === 'estorno' ? 'Estorno' : m.type === 'ENTRY' ? 'Entrada' : 'Saída')}
                </Text>
                <Text style={styles.movDate}>{formatDateTimeBR(m.timestamp)}</Text>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '88%',
    backgroundColor: colors.surfaceContainerLowest,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surfaceContainerHigh,
    marginBottom: spacing.xs,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  photoBusy: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  subtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    marginTop: spacing.sm,
  },
  closeBtn: {
    width: 44,
    height: 44,
    marginTop: -8,
    marginRight: -8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  photoBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  danger: {
    color: colors.error,
  },
  stockBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  stockLabel: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  stockValue: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.onSurface,
  },
  stockUnit: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.onSurfaceVariant,
  },
  details: {
    marginTop: spacing.sm,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.surfaceContainerHigh,
  },
  detailLabel: {
    width: 80,
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  detailValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  actionBtn: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  empty: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  movRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  movText: {
    flex: 1,
    fontSize: 13,
    color: colors.onSurface,
  },
  strike: {
    textDecorationLine: 'line-through',
    color: colors.outline,
  },
  movDate: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
});
