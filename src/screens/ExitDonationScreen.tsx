import React, { useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput } from 'react-native';
import { ItemImage } from '../components/ItemImage';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Card } from '../components/Card';
import { DonationItem, ExitReason, NewExitInput } from '../types/inventory';
import { calculateBalance, needsExitConfirmation, sortItems } from '../domain/inventory';
import { haptics } from '../services/haptics';
import { useFeedback } from '../context/FeedbackContext';
import { formatDateBR } from '../domain/date';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface ExitDonationScreenProps {
  items: DonationItem[];
  /** Pode ser assíncrono: o botão mostra carregamento até concluir. */
  onConfirmExit: (movement: NewExitInput) => Promise<void> | void;
  onCancel?: () => void;
  /** Item já selecionado ao abrir (ex.: vindo da ficha do item). */
  initialItemId?: string;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const REASONS: { id: ExitReason; title: string; desc: string; icon: IconName }[] = [
  {
    id: 'direta',
    title: 'Distribuição Direta para Família',
    desc: 'Entrega pontual por demanda social',
    icon: 'account-group',
  },
  {
    id: 'cesta',
    title: 'Cesta Básica Emergencial',
    desc: 'Composição de kit humanitário',
    icon: 'shopping',
  },
  {
    id: 'repasse',
    title: 'Repasse para Outra Instituição',
    desc: 'Parcerias e abrigos conveniados',
    icon: 'domain',
  },
  {
    id: 'descarte',
    title: 'Descarte / Item Danificado',
    desc: 'Avaria ou perda no armazenamento',
    icon: 'delete-sweep',
  },
];

export const ExitDonationScreen: React.FC<ExitDonationScreenProps> = ({
  items,
  onConfirmExit,
  onCancel,
  initialItemId,
}) => {
  // Apenas itens com saldo, em ordem FIFO (vence primeiro, sai primeiro).
  const availableItems = useMemo(
    () => sortItems(items.filter((i) => i.quantity > 0), 'expiration'),
    [items]
  );

  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(
    initialItemId ?? availableItems[0]?.id
  );
  const chipsRef = useRef<ScrollView>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [reason, setReason] = useState<ExitReason>('direta');
  const [beneficiary, setBeneficiary] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [beneficiaryError, setBeneficiaryError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  /** Texto sendo digitado no campo de quantidade (null = mostrar o valor atual). */
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);
  const { confirm } = useFeedback();

  // Se o item selecionado deixou de existir/zerou, cai para o primeiro disponível.
  const selectedItem =
    availableItems.find((i) => i.id === selectedItemId) ?? availableItems[0];
  const maxStock = selectedItem ? selectedItem.quantity : 0;
  const unitLabel = selectedItem?.unit ?? 'un';
  const beneficiaryRequired = reason !== 'descarte';

  const changeQuantity = (value: number) => {
    setQuantity(Math.max(1, Math.min(value, Math.max(maxStock, 1))));
    setQtyDraft(null);
    setErrorMsg(null);
  };

  /** Quantidade digitada: limitada ao saldo; vazio fica em rascunho até digitar de novo. */
  const typeQuantity = (text: string) => {
    const digits = text.replace(/\D/g, '');
    setErrorMsg(null);
    if (!digits) {
      setQtyDraft('');
      return;
    }
    const value = Math.max(1, Math.min(Number(digits), Math.max(maxStock, 1)));
    setQuantity(value);
    setQtyDraft(String(value));
  };

  const handleSubmit = async () => {
    // Trava síncrona (o estado `submitting` só muda no próximo render): evita registrar
    // a saída duas vezes ou abrir duas confirmações com toques rápidos.
    if (submittingRef.current) return;
    if (qtyDraft === '') {
      setErrorMsg('Informe a quantidade para baixa.');
      haptics.warning();
      return;
    }
    if (!selectedItem) {
      setErrorMsg('Nenhum item com saldo disponível para saída.');
      return;
    }

    if (beneficiaryRequired && !beneficiary.trim()) {
      setBeneficiaryError('Informe quem recebeu a doação (nome, família ou instituição).');
      haptics.warning();
      return;
    }

    try {
      // Regra de ouro do TDD: calculateBalance valida e impede saldo negativo
      calculateBalance(selectedItem.quantity, quantity, 'EXIT');
    } catch (err) {
      setErrorMsg((err as Error).message || 'Erro ao processar a saída.');
      return;
    }

    submittingRef.current = true;
    try {
      // Confirmação para ações difíceis de reverter fisicamente.
      const qtyLabel = `${quantity} ${selectedItem.unit.toLowerCase()}`;
      const confirmation = needsExitConfirmation(reason, quantity, selectedItem.quantity);
      if (confirmation === 'discard') {
        const ok = await confirm({
          title: 'Confirmar descarte?',
          message: `${qtyLabel} de "${selectedItem.name}" serão baixados como perda/avaria.`,
          confirmLabel: 'Descartar',
          destructive: true,
        });
        if (!ok) return;
      } else if (confirmation === 'large') {
        const zeroes = quantity === selectedItem.quantity;
        const ok = await confirm({
          title: zeroes ? 'Zerar o estoque deste item?' : 'Confirmar saída grande?',
          message: zeroes
            ? `Todo o saldo de "${selectedItem.name}" (${qtyLabel}) será distribuído.`
            : `Você está dando baixa em ${qtyLabel} de "${selectedItem.name}" ` +
              `(${Math.round((quantity / selectedItem.quantity) * 100)}% do estoque).`,
          confirmLabel: 'Confirmar saída',
        });
        if (!ok) return;
      }

      setSubmitting(true);
      await onConfirmExit({
        itemId: selectedItem.id,
        quantity,
        reason,
        beneficiary: beneficiary.trim() || undefined,
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const percentage = maxStock > 0 ? Math.round((quantity / maxStock) * 100) : 0;

  return (
    <View style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {/* Contextual Header */}
        <View style={styles.headerTitleBox}>
          <View style={styles.headerTagRow}>
            <MaterialCommunityIcons name="truck-delivery" size={18} color={colors.tertiary} />
            <Text style={styles.headerTagText}>LOGÍSTICA DE DISTRIBUIÇÃO</Text>
          </View>
          <Text style={styles.headerTitle}>Registrar Saída / Distribuição</Text>
          <Text style={styles.headerSubtitle}>
            Dê baixa nos itens destinados às famílias e instituições atendidas.
          </Text>
        </View>

        {/* Social Impact Banner */}
        <View style={styles.impactCard}>
          <View style={styles.impactIconBox}>
            <MaterialCommunityIcons name="shield-check" size={22} color={colors.primary} />
          </View>
          <View style={styles.impactTextBox}>
            <Text style={styles.impactTitle}>Impacto & Transparência</Text>
            <Text style={styles.impactDesc}>
              Cada baixa fica registrada no histórico com responsável, motivo e destinatário.
            </Text>
          </View>
        </View>

        {/* 1. Item Selector Card */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardLabel}>Selecionar Item do Estoque</Text>
            <Text style={styles.maxNotice}>Ordem: vence primeiro</Text>
          </View>

          {selectedItem ? (
            <View style={styles.itemPreviewBox}>
              <ItemImage item={selectedItem} size={48} style={styles.itemPreviewImage} />
              <View style={styles.itemPreviewTextCol}>
                <Text style={styles.itemPreviewTitle} numberOfLines={1}>
                  {selectedItem.name}
                </Text>
                <Text style={styles.itemPreviewSubtitle}>
                  {selectedItem.category} • {selectedItem.location || 'Galpão Principal'}
                  {selectedItem.expirationDate && !selectedItem.isNonPerishable
                    ? ` • Val. ${formatDateBR(selectedItem.expirationDate)}`
                    : ''}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={styles.emptyItemsText}>Nenhum item com saldo disponível no estoque.</Text>
          )}

          {availableItems.length > 1 && (
            <ScrollView
              ref={chipsRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.itemListScroll}
              contentContainerStyle={styles.itemListContent}
              keyboardShouldPersistTaps="handled"
            >
              {availableItems.map((it) => {
                const isSelected = it.id === selectedItem?.id;
                return (
                  <TouchableOpacity
                    key={it.id}
                    testID={`exit-item-${it.id}`}
                    onPress={() => {
                      setSelectedItemId(it.id);
                      setQuantity(1);
                      setQtyDraft(null);
                      setErrorMsg(null);
                    }}
                    onLayout={
                      isSelected && initialItemId === it.id
                        ? (e) => chipsRef.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 16), animated: false })
                        : undefined
                    }
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`${it.name}, ${it.quantity} ${it.unit}`}
                    style={[styles.itemChip, isSelected && styles.itemChipSelected]}
                  >
                    <ItemImage item={it} size={28} radius={8} />
                    <View style={styles.itemChipTextCol}>
                      <Text
                        style={[styles.itemChipText, isSelected && styles.itemChipTextSelected]}
                        numberOfLines={1}
                      >
                        {it.name}
                      </Text>
                      <Text style={styles.itemChipSub} numberOfLines={1}>
                        {it.quantity} {it.unit.toLowerCase()}
                        {it.expirationDate && !it.isNonPerishable
                          ? ` · val. ${formatDateBR(it.expirationDate).slice(0, 5)}`
                          : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.balanceBadgeRow}>
            <View style={styles.balanceDotRow}>
              <View style={styles.balanceDot} />
              <Text style={styles.balanceLabel}>Saldo disponível em depósito</Text>
            </View>
            <Text style={styles.balanceValue}>
              {maxStock} {selectedItem?.unit || 'Unidades'}
            </Text>
          </View>
        </Card>

        {/* 2. Quantity Touch Stepper Card */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardLabel}>Quantidade para Baixa</Text>
            <Text style={styles.maxNotice}>
              Máximo: {maxStock} {unitLabel}
            </Text>
          </View>

          <View style={styles.stepperContainer}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => changeQuantity(quantity - 1)}
              style={styles.stepperActionBtn}
              testID="exit-minus-btn"
              accessibilityLabel="Diminuir quantidade"
            >
              <MaterialCommunityIcons name="minus" size={24} color={colors.onSurface} />
            </TouchableOpacity>

            <View style={styles.stepperValueCol}>
              <View style={styles.stepperValueRow}>
                <TextInput
                  value={qtyDraft ?? String(quantity)}
                  onChangeText={typeQuantity}
                  onBlur={() => setQtyDraft(null)}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  maxLength={6}
                  style={styles.stepperNumber}
                  testID="exit-qty-value"
                  accessibilityLabel="Quantidade para baixa"
                />
                <Text style={styles.stepperUnit}>{unitLabel}</Text>
              </View>
              <Text style={styles.percentageText}>{percentage}% do estoque atual</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => changeQuantity(quantity + 1)}
              style={styles.stepperActionBtn}
              testID="exit-plus-btn"
              accessibilityLabel="Aumentar quantidade"
            >
              <MaterialCommunityIcons name="plus" size={24} color={colors.onSurface} />
            </TouchableOpacity>
          </View>

          <View style={styles.presetsRow}>
            {[1, 5, 10].map((preset) => {
              const active = quantity === preset && preset !== maxStock;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.presetBtn,
                    active && styles.presetBtnActive,
                    preset > maxStock && styles.presetBtnDisabled,
                  ]}
                  disabled={preset > maxStock}
                  onPress={() => changeQuantity(preset)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: preset > maxStock }}
                >
                  <Text style={[styles.presetBtnText, active && styles.presetBtnActiveText]}>{preset}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[
                styles.presetBtn,
                styles.presetBtnHighlight,
                quantity === maxStock && maxStock > 0 && styles.presetBtnActive,
              ]}
              onPress={() => changeQuantity(maxStock)}
              accessibilityRole="button"
              accessibilityState={{ selected: quantity === maxStock }}
            >
              <Text
                style={[
                  styles.presetBtnText,
                  styles.presetBtnHighlightText,
                  quantity === maxStock && maxStock > 0 && styles.presetBtnActiveText,
                ]}
              >
                Tudo
              </Text>
            </TouchableOpacity>
          </View>

          {errorMsg && (
            <View style={styles.errorAlert}>
              <MaterialCommunityIcons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorAlertText}>{errorMsg}</Text>
            </View>
          )}
        </Card>

        {/* 3. Reason of Dispatch */}
        <Card style={styles.sectionCard}>
          <Text style={styles.cardLabel}>Motivo da Saída</Text>
          <View style={styles.reasonList}>
            {REASONS.map((r) => {
              const isSelected = reason === r.id;
              return (
                <TouchableOpacity
                  key={r.id}
                  activeOpacity={0.7}
                  onPress={() => {
                    setReason(r.id);
                    setBeneficiaryError(undefined);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  style={[styles.reasonItem, isSelected && styles.reasonItemSelected]}
                >
                  <MaterialCommunityIcons
                    name={r.icon}
                    size={22}
                    color={isSelected ? colors.primary : colors.onSurfaceVariant}
                    style={styles.reasonIcon}
                  />
                  <View style={styles.reasonTextCol}>
                    <Text style={[styles.reasonTitle, isSelected && styles.reasonTitleSelected]}>
                      {r.title}
                    </Text>
                    <Text style={styles.reasonDesc}>{r.desc}</Text>
                  </View>
                  <MaterialCommunityIcons
                    name={isSelected ? 'radiobox-marked' : 'radiobox-blank'}
                    size={20}
                    color={isSelected ? colors.primaryContainer : colors.outline}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>

        {/* 4. Beneficiary */}
        <Card style={styles.sectionCard}>
          <Input
            label="Destinatário / Beneficiário"
            required={beneficiaryRequired}
            placeholder="Nome, família ou instituição..."
            value={beneficiary}
            onChangeText={(text) => {
              setBeneficiary(text);
              if (beneficiaryError) setBeneficiaryError(undefined);
            }}
            error={beneficiaryError}
            leftIcon={
              <MaterialCommunityIcons
                name="account-search"
                size={20}
                color={colors.onSurfaceVariant}
              />
            }
          />
        </Card>

        <Button
          title="Confirmar Distribuição"
          onPress={handleSubmit}
          disabled={maxStock <= 0}
          loading={submitting}
          testID="exit-submit"
          icon={<MaterialCommunityIcons name="check-circle" size={20} color={colors.onPrimary} />}
          style={styles.submitBtn}
        />
        {onCancel && (
          <Button title="Cancelar" variant="ghost" onPress={onCancel} style={styles.cancelBtn} />
        )}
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
  headerTitleBox: {
    marginBottom: spacing.md,
  },
  headerTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  headerTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.tertiary,
    marginLeft: 4,
    letterSpacing: 0.5,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.onSurface,
  },
  headerSubtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  impactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.secondaryContainer,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  impactIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  impactTextBox: {
    flex: 1,
  },
  impactTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSecondaryFixed,
  },
  impactDesc: {
    fontSize: 11,
    color: colors.onSecondaryContainer,
    marginTop: 2,
  },
  sectionCard: {
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  cardLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  scanChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.default,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  scanChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 4,
  },
  itemPreviewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
  itemPreviewImage: {
    marginRight: 10,
  },
  itemListContent: {
    gap: 8,
  },
  itemChipTextCol: {
    maxWidth: 150,
  },
  itemChipSub: {
    fontSize: 10,
    color: colors.onSurfaceVariant,
  },
  itemPreviewTextCol: {
    flex: 1,
  },
  itemPreviewTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  itemPreviewSubtitle: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  emptyItemsText: {
    fontSize: 13,
    color: colors.outline,
    paddingVertical: 8,
  },
  itemListScroll: {
    marginTop: spacing.sm,
  },
  itemChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    backgroundColor: colors.surfaceContainerLow,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  itemChipSelected: {
    borderColor: colors.primaryContainer,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  itemChipText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  itemChipTextSelected: {
    color: colors.primary,
    fontWeight: '600',
  },
  balanceBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderRadius: borderRadius.default,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: spacing.sm,
  },
  balanceDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  balanceDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primaryContainer,
    marginRight: 6,
  },
  balanceLabel: {
    fontSize: 11,
    color: colors.onPrimaryFixedVariant,
  },
  balanceValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimaryFixedVariant,
  },
  maxNotice: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: 6,
    marginVertical: spacing.xs,
  },
  stepperActionBtn: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.default,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.onSurface,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  stepperValueCol: {
    alignItems: 'center',
  },
  stepperValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stepperNumber: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.onSurface,
    minWidth: 56,
    minHeight: 44,
    paddingVertical: 0,
    textAlign: 'center',
    borderBottomWidth: 2,
    borderBottomColor: colors.outlineVariant,
  },
  stepperUnit: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginLeft: 4,
  },
  percentageText: {
    fontSize: 11,
    color: colors.primary,
    fontWeight: '600',
    marginTop: 2,
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
  presetBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.default,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  presetBtnActive: {
    borderColor: colors.primaryContainer,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  presetBtnActiveText: {
    color: colors.primary,
    fontWeight: '700',
  },
  presetBtnHighlight: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  presetBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurface,
  },
  presetBtnHighlightText: {
    color: colors.primary,
  },
  errorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.errorContainer,
    padding: spacing.sm,
    borderRadius: borderRadius.default,
    marginTop: spacing.sm,
  },
  errorAlertText: {
    fontSize: 12,
    color: colors.error,
    marginLeft: 6,
  },
  reasonList: {
    marginTop: spacing.xs,
  },
  reasonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.xs,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  reasonItemSelected: {
    borderColor: colors.primaryContainer,
    backgroundColor: 'rgba(16, 185, 129, 0.06)',
  },
  reasonIcon: {
    marginRight: 10,
  },
  reasonTextCol: {
    flex: 1,
  },
  reasonTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  reasonTitleSelected: {
    color: colors.primary,
  },
  reasonDesc: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
  submitBtn: {
    marginTop: spacing.sm,
  },
  cancelBtn: {
    marginTop: spacing.xs,
  },
  presetBtnDisabled: {
    opacity: 0.4,
  },
});
