import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from 'react-native';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { ItemImage } from '../components/ItemImage';
import { STATUS_BADGES } from '../components/statusBadges';
import { Button } from '../components/Button';
import { DonationCategory, DonationItem } from '../types/inventory';
import {
  computeMetrics,
  getItemStatus,
  normalizeText,
  sortItems,
  SortMode,
  SORT_LABELS,
} from '../domain/inventory';
import { formatDateBR } from '../domain/date';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface InventoryScreenProps {
  items: DonationItem[];
  onNavigateEntry?: () => void;
  onNavigateExit?: () => void;
  onSelectItem?: (item: DonationItem) => void;
  /** Puxar para atualizar. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Falha ao ler o estoque salvo no aparelho: mostra o aviso no lugar da lista. */
  loadError?: string | null;
  /** Sem conexão: exibindo a última cópia salva. */
  offline?: boolean;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const CATEGORY_CHIPS: { key: string; value: DonationCategory | null; label: string; icon: IconName }[] = [
  { key: 'all', value: null, label: 'Todos', icon: 'view-grid-outline' },
  { key: 'alimentos', value: 'Alimentos', label: 'Alimentos', icon: 'food-apple-outline' },
  { key: 'higiene', value: 'Higiene', label: 'Higiene', icon: 'bottle-tonic-outline' },
  { key: 'vestuario', value: 'Vestuário', label: 'Vestuário', icon: 'tshirt-crew-outline' },
  { key: 'medicamentos', value: 'Medicamentos', label: 'Saúde', icon: 'medical-bag' },
];

/** Filtro por situação, ativado ao tocar nos quadros de métricas. */
type StatusFilter = 'low' | 'expiring' | null;

const STATUS_FILTER_LABELS: Record<Exclude<StatusFilter, null>, string> = {
  low: 'Estoque baixo',
  expiring: 'Vencendo ou vencidos',
};

const SORT_CYCLE: SortMode[] = ['expiration', 'name', 'quantity'];

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  items,
  onNavigateEntry,
  onNavigateExit,
  onSelectItem,
  onRefresh,
  refreshing = false,
  offline = false,
  loadError = null,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('expiration');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(null);

  const metrics = useMemo(() => computeMetrics(items), [items]);

  const filteredItems = useMemo(() => {
    const category = CATEGORY_CHIPS.find((c) => c.key === selectedCategory)?.value ?? null;
    const query = normalizeText(searchQuery);

    const filtered = items.filter((item) => {
      const matchesCategory = category === null || item.category === category;
      const matchesSearch =
        !query ||
        normalizeText(item.name).includes(query) ||
        normalizeText(item.location ?? '').includes(query) ||
        normalizeText(item.source ?? '').includes(query);
      const status = getItemStatus(item);
      const matchesStatus =
        statusFilter === null ||
        (statusFilter === 'low' && status === 'LOW') ||
        (statusFilter === 'expiring' && (status === 'EXPIRING' || status === 'EXPIRED'));
      return matchesCategory && matchesSearch && matchesStatus;
    });

    return sortItems(filtered, sortMode);
  }, [items, selectedCategory, searchQuery, sortMode, statusFilter]);

  const toggleStatus = (next: Exclude<StatusFilter, null>) =>
    setStatusFilter((current) => (current === next ? null : next));

  const cycleSort = () => {
    const next = SORT_CYCLE[(SORT_CYCLE.indexOf(sortMode) + 1) % SORT_CYCLE.length];
    setSortMode(next);
  };

  return (
    <View style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primaryContainer]}
              tintColor={colors.primaryContainer}
            />
          ) : undefined
        }
      >
        {loadError && (
          <View style={styles.offlineBanner} testID="load-error-banner" accessibilityRole="alert">
            <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.onTertiaryContainer} />
            <Text style={styles.offlineText}>{loadError} Puxe para tentar de novo.</Text>
          </View>
        )}

        {offline && (
          <View style={styles.offlineBanner} testID="offline-banner" accessibilityLiveRegion="polite">
            <MaterialCommunityIcons name="cloud-off-outline" size={18} color={colors.onTertiaryContainer} />
            <Text style={styles.offlineText}>
              Sem conexão. Exibindo os últimos dados salvos — puxe para atualizar.
            </Text>
          </View>
        )}

        {/* Bento Overview Metrics Banner */}
        <Card style={styles.metricsCard}>
          <View style={styles.metricsHeader}>
            <View style={styles.metricsTitleRow}>
              <MaterialCommunityIcons name="warehouse" size={20} color={colors.primary} />
              <Text style={styles.metricsTitle}>Inventário Central</Text>
            </View>
            <Badge label="Ao vivo" variant="live" />
          </View>

          <View style={styles.bentoGrid}>
            <View style={[styles.bentoBox, styles.bentoBoxNeutral]}>
              <View style={styles.bentoLabelRow}>
                <MaterialCommunityIcons name="package-variant" size={14} color={colors.secondary} />
                <Text style={styles.bentoLabelNeutral}>Total</Text>
              </View>
              <Text style={styles.bentoNumber} testID="metric-total">
                {metrics.itemsInStock}
              </Text>
              <Text style={styles.bentoSubtext}>itens com saldo</Text>
            </View>

            <TouchableOpacity
              style={[styles.bentoBox, styles.bentoBoxAmber, statusFilter === 'low' && styles.bentoActiveAmber]}
              onPress={() => toggleStatus('low')}
              activeOpacity={0.7}
              testID="metric-low-btn"
              accessibilityRole="button"
              accessibilityState={{ selected: statusFilter === 'low' }}
              accessibilityLabel={`${metrics.lowStockCount} itens com estoque baixo. Toque para filtrar.`}
            >
              <View style={styles.bentoLabelRow}>
                <MaterialCommunityIcons name="alert-outline" size={14} color={colors.tertiary} />
                <Text style={styles.bentoLabelAmber}>Baixo</Text>
              </View>
              <Text style={[styles.bentoNumber, styles.bentoNumberAmber]} testID="metric-low">
                {metrics.lowStockCount}
              </Text>
              <Text style={styles.bentoSubtextAmber}>itens críticos</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.bentoBox, styles.bentoBoxRed, statusFilter === 'expiring' && styles.bentoActiveRed]}
              onPress={() => toggleStatus('expiring')}
              activeOpacity={0.7}
              testID="metric-expiring-btn"
              accessibilityRole="button"
              accessibilityState={{ selected: statusFilter === 'expiring' }}
              accessibilityLabel={`${metrics.expiringCount} itens vencendo. Toque para filtrar.`}
            >
              <View style={styles.bentoLabelRow}>
                <MaterialCommunityIcons name="calendar-alert" size={14} color={colors.error} />
                <Text style={styles.bentoLabelRed}>Vencendo</Text>
              </View>
              <Text style={[styles.bentoNumber, styles.bentoNumberRed]} testID="metric-expiring">
                {metrics.expiringCount}
              </Text>
              <Text style={styles.bentoSubtextRed}>
                {metrics.expiredCount > 0
                  ? `+${metrics.expiredCount} vencido${metrics.expiredCount > 1 ? 's' : ''}`
                  : 'em 7 dias'}
              </Text>
            </TouchableOpacity>
          </View>

          {(onNavigateEntry || onNavigateExit) && (
            <View style={styles.quickActionsRow}>
              {onNavigateEntry && (
                <TouchableOpacity style={styles.quickAction} onPress={onNavigateEntry}>
                  <MaterialCommunityIcons name="plus-circle" size={18} color={colors.primary} />
                  <Text style={styles.quickActionText}>Nova entrada</Text>
                </TouchableOpacity>
              )}
              {onNavigateExit && (
                <TouchableOpacity style={styles.quickAction} onPress={onNavigateExit}>
                  <MaterialCommunityIcons name="minus-circle" size={18} color={colors.tertiary} />
                  <Text style={styles.quickActionText}>Registrar saída</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </Card>

        {/* Search Bar */}
        <View style={styles.searchBarRow}>
          <View style={styles.searchInputWrapper}>
            <MaterialCommunityIcons
              name="magnify"
              size={20}
              color={colors.outline}
              style={styles.searchIcon}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Buscar por nome, local ou origem..."
              placeholderTextColor={colors.outline}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              accessibilityLabel="Buscar itens"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => setSearchQuery('')}
                accessibilityLabel="Limpar busca"
              >
                <MaterialCommunityIcons name="close-circle" size={18} color={colors.outline} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Category Horizontal Filter Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chipsContent}
        >
          {CATEGORY_CHIPS.map((chip) => {
            const isSelected = selectedCategory === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                testID={`chip-${chip.key}`}
                activeOpacity={0.7}
                onPress={() => setSelectedCategory(chip.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={[styles.chipButton, isSelected && styles.chipButtonSelected]}
              >
                <MaterialCommunityIcons
                  name={chip.icon}
                  size={16}
                  color={isSelected ? colors.onPrimary : colors.onSurfaceVariant}
                />
                <Text style={[styles.chipLabel, isSelected && styles.chipLabelSelected]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {statusFilter && (
          <TouchableOpacity
            style={styles.activeFilter}
            onPress={() => setStatusFilter(null)}
            testID="status-filter-clear"
            accessibilityRole="button"
            accessibilityLabel={`Remover filtro ${STATUS_FILTER_LABELS[statusFilter]}`}
          >
            <MaterialCommunityIcons name="filter-variant" size={16} color={colors.primary} />
            <Text style={styles.activeFilterText}>Filtro: {STATUS_FILTER_LABELS[statusFilter]}</Text>
            <MaterialCommunityIcons name="close-circle" size={16} color={colors.primary} />
          </TouchableOpacity>
        )}

        {/* Inventory Items Header */}
        <View style={styles.listHeaderRow}>
          <View style={styles.listHeaderLeft}>
            <Text style={styles.listTitle}>Itens Cadastrados</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countText}>{filteredItems.length} exibidos</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.sortBtn}
            onPress={cycleSort}
            testID="sort-button"
            accessibilityLabel={`Ordenar por ${SORT_LABELS[sortMode]}. Toque para alterar.`}
          >
            <Text style={styles.sortBtnText}>{SORT_LABELS[sortMode]}</Text>
            <MaterialCommunityIcons name="swap-vertical" size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Inventory Cards List */}
        <View style={styles.cardsList}>
          {filteredItems.map((item) => {
            const badge = STATUS_BADGES[getItemStatus(item)];
            const CardWrapper = onSelectItem ? TouchableOpacity : View;

            return (
              <CardWrapper
                key={item.id}
                testID={`item-card-${item.id}`}
                {...(onSelectItem
                  ? {
                      onPress: () => onSelectItem(item),
                      activeOpacity: 0.8,
                      accessibilityRole: 'button' as const,
                      accessibilityHint: 'Abre os detalhes do item',
                    }
                  : {})}
              >
                <Card style={styles.itemCard}>
                  <View style={styles.itemCardTop}>
                    <ItemImage item={item} size={52} style={styles.itemCardImage} />

                    <View style={styles.itemCardInfo}>
                      <Text style={styles.itemCardTitle} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text style={styles.itemCardSubtitle}>
                        {item.category} • {item.location || 'Depósito Geral'}
                      </Text>
                    </View>

                    <Badge label={badge.label} variant={badge.variant} />
                  </View>

                  <View style={styles.itemCardBottom}>
                    <View>
                      <Text style={styles.stockLabel}>Estoque Disponível</Text>
                      <View style={styles.stockValueRow}>
                        <Text style={styles.stockNumber}>{item.quantity}</Text>
                        <Text style={styles.stockUnit}>{item.unit || 'un'}</Text>
                      </View>
                    </View>

                    <View style={styles.expiryInfoCol}>
                      <Text style={styles.expiryLabel}>Validade</Text>
                      <Text style={styles.expiryDateText}>
                        {item.isNonPerishable
                          ? 'Sem validade'
                          : item.expirationDate
                          ? formatDateBR(item.expirationDate)
                          : 'Não informada'}
                      </Text>
                    </View>
                  </View>
                </Card>
              </CardWrapper>
            );
          })}

          {filteredItems.length === 0 && (
            <View style={styles.emptyState}>
              <MaterialCommunityIcons name="package-variant" size={48} color={colors.outline} />
              <Text style={styles.emptyStateTitle}>Nenhum item encontrado</Text>
              <Text style={styles.emptyStateDesc}>
                Tente alterar os filtros ou cadastrar uma nova entrada de doação.
              </Text>
              {onNavigateEntry && (
                <Button
                  title="Registrar entrada"
                  variant="secondary"
                  onPress={onNavigateEntry}
                  style={styles.emptyStateBtn}
                />
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingVertical: spacing.md,
    paddingBottom: 40,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.statusLowBg,
    borderColor: colors.statusLowBorder,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  offlineText: {
    flex: 1,
    fontSize: 13,
    color: colors.onTertiaryContainer,
  },
  metricsCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  metricsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  metricsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onSurface,
    marginLeft: 6,
  },
  bentoGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  bentoBox: {
    flex: 1,
    borderRadius: borderRadius.default,
    padding: spacing.sm,
    // Borda transparente reservada: ao ativar o filtro o quadro não "pula".
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  bentoBoxNeutral: {
    backgroundColor: colors.surfaceContainerLow,
  },
  bentoBoxAmber: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  bentoBoxRed: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  bentoLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bentoLabelNeutral: {
    fontSize: 11,
    color: colors.secondary,
    marginLeft: 4,
  },
  bentoLabelAmber: {
    fontSize: 11,
    color: colors.tertiary,
    marginLeft: 4,
  },
  bentoLabelRed: {
    fontSize: 11,
    color: colors.error,
    marginLeft: 4,
  },
  bentoNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.onSurface,
    marginTop: 2,
  },
  bentoNumberAmber: {
    color: colors.tertiary,
  },
  bentoNumberRed: {
    color: colors.error,
  },
  bentoSubtext: {
    fontSize: 10,
    color: colors.onSurfaceVariant,
  },
  bentoSubtextAmber: {
    fontSize: 10,
    color: colors.tertiary,
  },
  bentoSubtextRed: {
    fontSize: 10,
    color: colors.error,
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
    gap: 8,
  },
  searchInputWrapper: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    height: 48,
    fontSize: 13,
    color: colors.onSurface,
  },
  clearBtn: {
    width: 44,
    height: 44,
    marginRight: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoActiveAmber: {
    borderWidth: 1.5,
    borderColor: colors.tertiary,
  },
  bentoActiveRed: {
    borderWidth: 1.5,
    borderColor: colors.error,
  },
  activeFilter: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    marginBottom: spacing.sm,
  },
  activeFilterText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  chipsScroll: {
    marginBottom: spacing.md,
  },
  chipsContent: {
    gap: 8,
  },
  chipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.surfaceContainerHigh,
  },
  chipButtonSelected: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  chipLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
    marginLeft: 6,
  },
  chipLabelSelected: {
    color: colors.onPrimary,
  },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  listHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  countBadge: {
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    marginLeft: 8,
  },
  countText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    fontWeight: '600',
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingLeft: 12,
  },
  sortBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    marginRight: 2,
  },
  cardsList: {
    gap: 12,
  },
  itemCard: {
    padding: spacing.md,
  },
  itemCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemCardImage: {
    marginRight: 12,
  },
  itemCardInfo: {
    flex: 1,
  },
  itemCardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  itemCardSubtitle: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  itemCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    marginHorizontal: -spacing.md,
    marginBottom: -spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomLeftRadius: borderRadius.lg,
    borderBottomRightRadius: borderRadius.lg,
  },
  stockLabel: {
    fontSize: 10,
    color: colors.onSurfaceVariant,
  },
  stockValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stockNumber: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  stockUnit: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginLeft: 4,
  },
  expiryInfoCol: {
    alignItems: 'flex-end',
    marginRight: 8,
  },
  expiryLabel: {
    fontSize: 10,
    color: colors.outline,
  },
  expiryDateText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurface,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  emptyStateTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onSurface,
    marginTop: 8,
  },
  emptyStateBtn: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
  quickAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: borderRadius.default,
    backgroundColor: colors.surfaceContainerLow,
  },
  quickActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
    marginLeft: 6,
  },
  emptyStateDesc: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 240,
  },
});
