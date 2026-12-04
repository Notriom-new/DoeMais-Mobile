import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Card } from '../components/Card';
import {
  DonationCategory,
  DonationUnit,
  DONATION_UNITS,
  NewDonationInput,
} from '../types/inventory';
import { DonationFormErrors, validateDonationForm } from '../domain/inventory';
import { maskDateBR } from '../domain/date';
import { haptics } from '../services/haptics';
import { PhotoSource } from '../services/photo';
import { ItemImage } from '../components/ItemImage';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface AddDonationScreenProps {
  /** Pode ser assíncrono: o botão mostra carregamento até concluir. */
  onAddDonation: (item: NewDonationInput) => Promise<void> | void;
  onCancel?: () => void;
  /** Pré-preenche o formulário (ex.: "Nova entrada" a partir de um item existente). */
  initialValues?: Partial<NewDonationInput>;
  /** Tira/escolhe a foto do item. Sem esta prop, o formulário não oferece foto. */
  onPickPhoto?: (source: PhotoSource) => Promise<string | null>;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

const CATEGORIES: { label: DonationCategory; icon: IconName; desc: string }[] = [
  { label: 'Alimentos', icon: 'food-apple-outline', desc: 'Cestas e grãos' },
  { label: 'Higiene', icon: 'bottle-tonic-outline', desc: 'Limpeza pessoal' },
  { label: 'Vestuário', icon: 'tshirt-crew-outline', desc: 'Roupas / cobertores' },
  { label: 'Medicamentos', icon: 'medical-bag', desc: 'Primeiros socorros' },
];

export const AddDonationScreen: React.FC<AddDonationScreenProps> = ({
  onAddDonation,
  onCancel,
  initialValues,
  onPickPhoto,
}) => {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [category, setCategory] = useState<DonationCategory>(initialValues?.category ?? 'Alimentos');
  // Começa em 1: um valor alto por padrão era confirmado sem querer.
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState<DonationUnit>(initialValues?.unit ?? 'Unidades');
  // A validade não é copiada: doação nova costuma ser de outro lote (outra validade).
  const [expirationDate, setExpirationDate] = useState('');
  const [isNonPerishable, setIsNonPerishable] = useState(Boolean(initialValues?.isNonPerishable));
  const [source, setSource] = useState('');
  const [location, setLocation] = useState(initialValues?.location ?? '');
  const [image, setImage] = useState<string | undefined>(initialValues?.image);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [errors, setErrors] = useState<DonationFormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const pickPhoto = async (from: PhotoSource) => {
    if (!onPickPhoto || photoBusy) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      const picked = await onPickPhoto(from);
      if (picked) setImage(picked);
    } catch (err) {
      setPhotoError((err as Error).message || 'Não foi possível obter a foto.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const numericQty = parseInt(quantity, 10) || 0;

  const clearError = (field: keyof DonationFormErrors) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleMinusQty = () => {
    if (numericQty > 1) setQuantity(String(numericQty - 1));
    clearError('quantity');
  };

  const handlePlusQty = () => {
    setQuantity(String(numericQty + 1));
    clearError('quantity');
  };

  const handleSubmit = async () => {
    // Trava síncrona: o estado `submitting` só muda no próximo render, e dois toques
    // rápidos passariam juntos registrando a entrada duas vezes.
    if (submittingRef.current) return;
    const result = validateDonationForm({ name, quantity, expirationDate, isNonPerishable });
    if (!result.isValid) {
      setErrors(result.errors);
      haptics.warning();
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onAddDonation({
        name: name.trim(),
        category,
        quantity: result.quantity!,
        unit,
        expirationDate: isNonPerishable ? undefined : result.expirationDateISO,
        isNonPerishable,
        source: source.trim() || undefined,
        location: location.trim() || undefined,
        image,
      });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {/* Header Title Section */}
        <View style={styles.headerTitleBox}>
          <View style={styles.headerTagRow}>
            <MaterialCommunityIcons name="plus-circle" size={18} color={colors.primaryContainer} />
            <Text style={styles.headerTagText}>GESTÃO DE DOAÇÕES</Text>
          </View>
          <Text style={styles.headerTitle}>Nova Entrada de Doação</Text>
          <Text style={styles.headerSubtitle}>
            Cadastre novos itens recebidos no estoque da ONG com facilidade e rapidez.
          </Text>
        </View>

        {/* Main Form Fields */}
        <Card style={styles.formCard}>
          {/* Item Name */}
          <Input
            label="Nome do Item"
            required
            placeholder="Ex.: Arroz Agulhinha 5kg, Fralda G..."
            value={name}
            onChangeText={(text) => {
              setName(text);
              clearError('name');
            }}
            error={errors.name}
            leftIcon={
              <MaterialCommunityIcons
                name="package-variant-closed"
                size={20}
                color={colors.onSurfaceVariant}
              />
            }
          />

          {/* Foto (opcional) */}
          {onPickPhoto && (
            <View style={styles.photoRow}>
              <View>
                <ItemImage item={{ name: name || 'item', category, image }} size={64} testID="entry-photo-preview" />
                {photoBusy && (
                  <View style={styles.photoBusy}>
                    <ActivityIndicator color={colors.onPrimary} />
                  </View>
                )}
              </View>
              <View style={styles.photoActions}>
                <Text style={styles.sectionLabel}>Foto do item</Text>
                <Text style={styles.photoHint}>
                  {image ? 'Foto adicionada.' : 'Opcional — ajuda a achar o item no galpão.'}
                </Text>
                <View style={styles.photoBtnRow}>
                  <TouchableOpacity style={styles.photoBtn} onPress={() => pickPhoto('camera')} testID="entry-photo-camera">
                    <MaterialCommunityIcons name="camera-outline" size={18} color={colors.primary} />
                    <Text style={styles.photoBtnText}>Câmera</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.photoBtn} onPress={() => pickPhoto('library')} testID="entry-photo-library">
                    <MaterialCommunityIcons name="image-outline" size={18} color={colors.primary} />
                    <Text style={styles.photoBtnText}>Galeria</Text>
                  </TouchableOpacity>
                  {image && (
                    <TouchableOpacity
                      style={styles.photoBtn}
                      onPress={() => setImage(undefined)}
                      accessibilityLabel="Remover foto"
                      testID="entry-photo-remove"
                    >
                      <MaterialCommunityIcons name="close" size={18} color={colors.error} />
                    </TouchableOpacity>
                  )}
                </View>
                {photoError && <Text style={styles.fieldError}>{photoError}</Text>}
              </View>
            </View>
          )}

          {/* Categories Grid */}
          <View style={styles.sectionContainer}>
            <View style={styles.sectionLabelRow}>
              <Text style={styles.sectionLabel}>Categoria do Item</Text>
              <Text style={styles.requiredStar}> *</Text>
            </View>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat.label;
                return (
                  <TouchableOpacity
                    key={cat.label}
                    activeOpacity={0.7}
                    onPress={() => setCategory(cat.label)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    style={[styles.categoryCard, isSelected && styles.categoryCardSelected]}
                  >
                    <View style={[styles.catIconCircle, isSelected && styles.catIconCircleSelected]}>
                      <MaterialCommunityIcons
                        name={cat.icon}
                        size={20}
                        color={isSelected ? colors.onPrimary : colors.onSurfaceVariant}
                      />
                    </View>
                    <View style={styles.catTextCol}>
                      <Text style={[styles.catTitle, isSelected && styles.catTitleSelected]}>
                        {cat.label}
                      </Text>
                      <Text style={styles.catDesc}>{cat.desc}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Quantity Stepper */}
          <View style={styles.sectionContainer}>
            <View style={styles.sectionLabelRow}>
              <Text style={styles.sectionLabel}>Quantidade Recebida</Text>
              <Text style={styles.requiredStar}> *</Text>
            </View>
            <View style={styles.stepperContainer}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleMinusQty}
                style={styles.stepperBtn}
                testID="qty-minus-btn"
                accessibilityLabel="Diminuir quantidade"
              >
                <MaterialCommunityIcons name="minus" size={20} color={colors.onSurface} />
              </TouchableOpacity>

              <TextInput
                value={quantity}
                onChangeText={(val) => {
                  setQuantity(val.replace(/\D/g, '').slice(0, 6));
                  clearError('quantity');
                }}
                keyboardType="number-pad"
                style={styles.quantityInput}
                testID="qty-input"
                accessibilityLabel="Quantidade recebida"
              />

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handlePlusQty}
                style={styles.stepperBtn}
                testID="qty-plus-btn"
                accessibilityLabel="Aumentar quantidade"
              >
                <MaterialCommunityIcons name="plus" size={20} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
            {errors.quantity && <Text style={styles.fieldError}>{errors.quantity}</Text>}

            {/* Unit selector */}
            <View style={styles.unitRow}>
              {DONATION_UNITS.map((u) => {
                const isSelected = unit === u;
                return (
                  <TouchableOpacity
                    key={u}
                    onPress={() => setUnit(u)}
                    testID={`unit-${u}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    style={[styles.unitChip, isSelected && styles.unitChipSelected]}
                  >
                    <Text style={[styles.unitChipText, isSelected && styles.unitChipTextSelected]}>
                      {u}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Expiration Date Section */}
          <View style={styles.expirationCard}>
            <View style={styles.expHeaderRow}>
              <View style={styles.expTitleRow}>
                <MaterialCommunityIcons name="calendar-clock" size={18} color={colors.tertiary} />
                <Text style={styles.expLabel}>Data de Validade</Text>
              </View>
              <View style={styles.fifoBadge}>
                <Text style={styles.fifoText}>Controle FIFO</Text>
              </View>
            </View>

            {!isNonPerishable && (
              <TextInput
                value={expirationDate}
                onChangeText={(text) => {
                  setExpirationDate(maskDateBR(text));
                  clearError('expirationDate');
                }}
                placeholder="DD/MM/AAAA"
                placeholderTextColor={colors.outline}
                keyboardType="number-pad"
                maxLength={10}
                style={[styles.dateInput, errors.expirationDate ? styles.dateInputError : null]}
                testID="expiration-input"
                accessibilityLabel="Data de validade"
              />
            )}
            {errors.expirationDate && !isNonPerishable && (
              <Text style={styles.fieldError}>{errors.expirationDate}</Text>
            )}

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                setIsNonPerishable(!isNonPerishable);
                clearError('expirationDate');
              }}
              style={styles.checkboxRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isNonPerishable }}
              testID="non-perishable-toggle"
            >
              <MaterialCommunityIcons
                name={isNonPerishable ? 'checkbox-marked' : 'checkbox-blank-outline'}
                size={20}
                color={isNonPerishable ? colors.primaryContainer : colors.outline}
              />
              <Text style={styles.checkboxText}>Item não perecível (sem validade crítica)</Text>
            </TouchableOpacity>
          </View>

          {/* Origin & Location */}
          <Input
            label="Origem da Doação"
            placeholder="Ex.: Campanha do Agasalho, Pessoa Física..."
            value={source}
            onChangeText={setSource}
            leftIcon={<MaterialCommunityIcons name="hand-heart" size={18} color={colors.primary} />}
          />
          <Input
            label="Local no Galpão"
            placeholder="Ex.: Prateleira A2"
            value={location}
            onChangeText={setLocation}
            leftIcon={<MaterialCommunityIcons name="warehouse" size={18} color={colors.secondary} />}
          />

          {/* Action Buttons */}
          <Button
            title="Confirmar Entrada"
            onPress={handleSubmit}
            loading={submitting}
            testID="entry-submit"
            icon={
              <MaterialCommunityIcons name="check-circle-outline" size={20} color={colors.onPrimary} />
            }
            style={styles.submitBtn}
          />
          {onCancel && (
            <Button title="Cancelar" variant="ghost" onPress={onCancel} style={styles.cancelBtn} />
          )}
        </Card>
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
    color: colors.primary,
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
  formCard: {
    padding: spacing.md,
  },
  sectionContainer: {
    marginVertical: spacing.sm,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  requiredStar: {
    color: colors.error,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  categoryCard: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  categoryCardSelected: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: colors.primaryContainer,
  },
  catIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  catIconCircleSelected: {
    backgroundColor: colors.primaryContainer,
  },
  catTextCol: {
    flex: 1,
  },
  catTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  catTitleSelected: {
    color: colors.primary,
  },
  catDesc: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  stepperContainer: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    paddingHorizontal: 4,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.default,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quantityInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  unitRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: spacing.sm,
  },
  unitChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.default,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  unitChipSelected: {
    borderColor: colors.primaryContainer,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  unitChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  unitChipTextSelected: {
    color: colors.primary,
  },
  expirationCard: {
    backgroundColor: colors.surfaceContainerLow,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginVertical: spacing.sm,
  },
  expHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  expTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
    marginLeft: 6,
  },
  fifoBadge: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  fifoText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSecondaryContainer,
  },
  dateInput: {
    height: 44,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.default,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    color: colors.onSurface,
    marginVertical: spacing.xs,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dateInputError: {
    borderColor: colors.error,
  },
  fieldError: {
    fontSize: 12,
    color: colors.error,
    marginTop: 4,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    minHeight: 44,
  },
  checkboxText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginLeft: 6,
  },
  submitBtn: {
    marginTop: spacing.md,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.sm,
  },
  photoBusy: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoActions: {
    flex: 1,
  },
  photoHint: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: -4,
  },
  photoBtnRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    minWidth: 40,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
  },
  photoBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  cancelBtn: {
    marginTop: spacing.xs,
  },
});
