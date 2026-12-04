import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { borderRadius, spacing } from '../theme/spacing';
import { Input } from '../components/Input';
import { Button } from '../components/Button';
import {
  isNumericCnpj,
  isValidCnpj,
  maskCep,
  maskCnpj,
  maskPhoneBR,
  OrganizationForm,
  OrganizationFormErrors,
  validateOrganizationForm,
} from '../domain/organization';
import { MIN_REGISTER_PASSWORD_LENGTH, validateRegisterForm } from '../domain/auth';
import { CnpjLookup } from '../services/cnpjLookup';
import { OrganizationSignUpInput } from '../services/backend/types';

export interface OrganizationSignUpFormProps {
  /** Cria a ONG e a conta de coordenação. Rejeita com Error amigável. */
  onSubmit: (input: OrganizationSignUpInput) => Promise<void>;
  /** false se o CNPJ já tem cadastro. */
  onCheckCnpj: (cnpj: string) => Promise<boolean>;
  /** Consulta pública para preencher os dados (opcional). */
  onLookupCnpj?: CnpjLookup;
}

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];
const icon = (name: IconName) => (
  <MaterialCommunityIcons name={name} size={20} color={colors.onSurfaceVariant} />
);

const EMPTY_ORG: OrganizationForm = {
  cnpj: '',
  name: '',
  legalName: '',
  phone: '',
  email: '',
  cep: '',
  city: '',
  state: '',
  address: '',
};

const CNPJ_TAKEN = 'Já existe uma ONG cadastrada com este CNPJ. Peça o código de convite à coordenação dela.';

export const OrganizationSignUpForm: React.FC<OrganizationSignUpFormProps> = ({
  onSubmit,
  onCheckCnpj,
  onLookupCnpj,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [org, setOrg] = useState<OrganizationForm>(EMPTY_ORG);
  const [orgErrors, setOrgErrors] = useState<OrganizationFormErrors>({});
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupInfo, setLookupInfo] = useState<{ text: string; warn?: boolean } | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [declared, setDeclared] = useState(false);
  const [accountErrors, setAccountErrors] = useState<{
    name?: string;
    email?: string;
    password?: string;
    declared?: string;
  }>({});

  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);

  const update = (field: keyof OrganizationForm, value: string) => {
    setOrg((prev) => ({ ...prev, [field]: value }));
    if (orgErrors[field]) setOrgErrors((prev) => ({ ...prev, [field]: undefined }));
    setGeneralError(null);
  };

  const canLookup = Boolean(onLookupCnpj) && isNumericCnpj(org.cnpj) && isValidCnpj(org.cnpj);

  const lookup = async () => {
    if (!onLookupCnpj || lookingUp) return;
    if (!isValidCnpj(org.cnpj)) {
      setOrgErrors((prev) => ({ ...prev, cnpj: 'CNPJ inválido. Confira os dígitos.' }));
      return;
    }
    setLookingUp(true);
    setLookupInfo(null);
    try {
      const found = await onLookupCnpj(org.cnpj);
      if (!found) {
        setLookupInfo({ text: 'CNPJ não encontrado na base pública. Preencha os dados.', warn: true });
        return;
      }
      setOrg((prev) => ({
        ...prev,
        name: found.name || prev.name,
        legalName: found.legalName || prev.legalName,
        phone: found.phone ? maskPhoneBR(found.phone) : prev.phone,
        email: found.email ?? prev.email,
        cep: found.cep ? maskCep(found.cep) : prev.cep,
        city: found.city ?? prev.city,
        state: found.state ?? prev.state,
        address: found.address ?? prev.address,
      }));
      setOrgErrors({});
      setLookupInfo(
        found.active
          ? { text: 'Dados preenchidos com o cadastro da Receita. Confira antes de continuar.' }
          : {
              text: `Atenção: situação na Receita "${found.situation}". Confira se o CNPJ está correto.`,
              warn: true,
            }
      );
    } catch (err) {
      setLookupInfo({ text: (err as Error).message, warn: true });
    } finally {
      setLookingUp(false);
    }
  };

  const goToStep2 = async () => {
    const validation = validateOrganizationForm(org);
    setOrgErrors(validation.errors);
    if (!validation.isValid) return;
    setBusy(true);
    try {
      if (!(await onCheckCnpj(org.cnpj))) {
        setOrgErrors({ cnpj: CNPJ_TAKEN });
        return;
      }
      setStep(2);
    } catch (err) {
      setGeneralError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    const validation = validateRegisterForm(name, email, password);
    const errors: typeof accountErrors = { ...validation.errors };
    if (!declared) errors.declared = 'Confirme que você representa a ONG.';
    setAccountErrors(errors);
    if (!validation.isValid || !declared) return;

    setBusy(true);
    setGeneralError(null);
    try {
      await onSubmit({ organization: org, responsible: { name, email, password } });
    } catch (err) {
      setGeneralError((err as Error).message || 'Erro ao cadastrar a ONG.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View testID="org-signup-form">
      <View style={styles.stepRow}>
        {(['Dados da ONG', 'Responsável'] as const).map((label, i) => {
          const active = step === i + 1;
          const done = step > i + 1;
          return (
            <View key={label} style={styles.step}>
              <View style={[styles.stepDot, (active || done) && styles.stepDotActive]}>
                {done ? (
                  <MaterialCommunityIcons name="check" size={14} color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.stepNum, active && styles.stepNumActive]}>{i + 1}</Text>
                )}
              </View>
              <Text style={[styles.stepLabel, active && styles.stepLabelActive]}>{label}</Text>
            </View>
          );
        })}
      </View>

      {generalError && (
        <View style={styles.errorBox} accessibilityLiveRegion="polite">
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
          <Text style={styles.errorText}>{generalError}</Text>
        </View>
      )}

      {step === 1 ? (
        <>
          <Input
            label="CNPJ"
            required
            placeholder="00.000.000/0000-00"
            value={org.cnpj}
            onChangeText={(t) => {
              update('cnpj', maskCnpj(t));
              setLookupInfo(null);
            }}
            error={orgErrors.cnpj}
            helperText="Aceita também o CNPJ alfanumérico (com letras)."
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={18}
            testID="org-cnpj"
            leftIcon={icon('card-account-details-outline')}
            rightIcon={
              onLookupCnpj ? (
                lookingUp ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <MaterialCommunityIcons
                    name="database-search-outline"
                    size={22}
                    color={canLookup ? colors.primary : colors.outline}
                  />
                )
              ) : undefined
            }
            onRightIconPress={onLookupCnpj ? lookup : undefined}
          />
          {onLookupCnpj && canLookup && !lookupInfo && !lookingUp && (
            <TouchableOpacity onPress={lookup} style={styles.lookupLink} testID="org-lookup">
              <MaterialCommunityIcons name="auto-fix" size={16} color={colors.primary} />
              <Text style={styles.link}>Preencher com os dados da Receita</Text>
            </TouchableOpacity>
          )}
          {lookupInfo && (
            <View style={[styles.infoBox, lookupInfo.warn && styles.warnBox]} testID="org-lookup-info">
              <MaterialCommunityIcons
                name={lookupInfo.warn ? 'alert-outline' : 'check-circle-outline'}
                size={18}
                color={lookupInfo.warn ? colors.tertiary : colors.primary}
              />
              <Text style={styles.infoText}>{lookupInfo.text}</Text>
            </View>
          )}

          <Input
            label="Nome da ONG (nome fantasia)"
            required
            placeholder="Ex.: Abrigo Bom Samaritano"
            value={org.name}
            onChangeText={(t) => update('name', t)}
            error={orgErrors.name}
            testID="org-name"
            leftIcon={icon('domain')}
          />
          <Input
            label="Razão social"
            required
            placeholder="Como consta no cartão CNPJ"
            value={org.legalName}
            onChangeText={(t) => update('legalName', t)}
            error={orgErrors.legalName}
            testID="org-legal-name"
            leftIcon={icon('file-document-outline')}
          />
          <Input
            label="Telefone"
            required
            placeholder="(47) 99999-0000"
            value={org.phone}
            onChangeText={(t) => update('phone', maskPhoneBR(t))}
            error={orgErrors.phone}
            keyboardType="phone-pad"
            testID="org-phone"
            leftIcon={icon('phone-outline')}
          />
          <Input
            label="E-mail da ONG"
            placeholder="contato@suaong.org (opcional)"
            value={org.email}
            onChangeText={(t) => update('email', t)}
            error={orgErrors.email}
            autoCapitalize="none"
            keyboardType="email-address"
            testID="org-email"
            leftIcon={icon('email-outline')}
          />
          <View style={styles.row}>
            <View style={styles.cepCol}>
              <Input
                label="CEP"
                placeholder="00000-000"
                value={org.cep}
                onChangeText={(t) => update('cep', maskCep(t))}
                error={orgErrors.cep}
                keyboardType="number-pad"
                testID="org-cep"
              />
            </View>
            <View style={styles.ufCol}>
              <Input
                label="UF"
                required
                placeholder="SC"
                value={org.state}
                onChangeText={(t) => update('state', t.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2))}
                error={orgErrors.state}
                autoCapitalize="characters"
                maxLength={2}
                testID="org-state"
              />
            </View>
          </View>
          <Input
            label="Cidade"
            required
            placeholder="Ex.: Itajaí"
            value={org.city}
            onChangeText={(t) => update('city', t)}
            error={orgErrors.city}
            testID="org-city"
            leftIcon={icon('map-marker-outline')}
          />
          <Input
            label="Endereço"
            placeholder="Rua, número — bairro (opcional)"
            value={org.address}
            onChangeText={(t) => update('address', t)}
            testID="org-address"
            leftIcon={icon('home-city-outline')}
          />

          <Button
            title="Continuar"
            onPress={goToStep2}
            loading={busy}
            testID="org-next"
            icon={<MaterialCommunityIcons name="arrow-right" size={20} color={colors.onPrimary} />}
            style={styles.submit}
          />
        </>
      ) : (
        <>
          <TouchableOpacity
            style={styles.summary}
            onPress={() => setStep(1)}
            accessibilityRole="button"
            accessibilityLabel="Alterar dados da ONG"
          >
            <MaterialCommunityIcons name="domain" size={22} color={colors.primary} />
            <View style={styles.summaryText}>
              <Text style={styles.summaryTitle} numberOfLines={1}>
                {org.name.trim()}
              </Text>
              <Text style={styles.summarySub}>
                CNPJ {maskCnpj(org.cnpj)} · {org.city.trim()}/{org.state}
              </Text>
            </View>
            <Text style={styles.link}>Alterar</Text>
          </TouchableOpacity>

          <Text style={styles.sectionHint}>
            Quem cadastra a ONG fica como coordenador(a): gerencia o estoque e convida voluntários.
          </Text>

          <Input
            label="Seu nome completo"
            required
            placeholder="Ex.: Maria Oliveira"
            value={name}
            onChangeText={(t) => {
              setName(t);
              setAccountErrors((p) => ({ ...p, name: undefined }));
            }}
            error={accountErrors.name}
            autoComplete="name"
            testID="org-resp-name"
            leftIcon={icon('account-outline')}
          />
          <Input
            label="Seu e-mail (login)"
            required
            placeholder="voce@suaong.org"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              setAccountErrors((p) => ({ ...p, email: undefined }));
            }}
            error={accountErrors.email}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            testID="org-resp-email"
            leftIcon={icon('email-outline')}
          />
          <Input
            label="Senha"
            required
            placeholder="••••••••••••"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              setAccountErrors((p) => ({ ...p, password: undefined }));
            }}
            error={accountErrors.password}
            helperText={`Mínimo de ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.`}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoComplete="new-password"
            testID="org-resp-password"
            leftIcon={icon('lock-outline')}
            rightIcon={icon(showPassword ? 'eye-outline' : 'eye-off-outline')}
            onRightIconPress={() => setShowPassword(!showPassword)}
          />

          <TouchableOpacity
            style={styles.declareRow}
            onPress={() => {
              setDeclared(!declared);
              setAccountErrors((p) => ({ ...p, declared: undefined }));
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: declared }}
            testID="org-declare"
          >
            <MaterialCommunityIcons
              name={declared ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={22}
              color={declared ? colors.primaryContainer : accountErrors.declared ? colors.error : colors.outline}
            />
            <Text style={styles.declareText}>
              Declaro que represento esta ONG e que os dados informados são verdadeiros.
            </Text>
          </TouchableOpacity>
          {accountErrors.declared && <Text style={styles.fieldError}>{accountErrors.declared}</Text>}

          <Button
            title="Cadastrar ONG"
            onPress={submit}
            loading={busy}
            testID="org-submit"
            icon={<MaterialCommunityIcons name="check-circle-outline" size={20} color={colors.onPrimary} />}
            style={styles.submit}
          />
          <Button
            title="Voltar"
            variant="ghost"
            onPress={() => setStep(1)}
            style={styles.back}
          />
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  stepRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  step: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: {
    backgroundColor: colors.primaryContainer,
  },
  stepNum: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  stepNumActive: {
    color: colors.onPrimary,
  },
  stepLabel: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  stepLabelActive: {
    color: colors.onSurface,
    fontWeight: '700',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.errorContainer,
    borderRadius: borderRadius.default,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: 6,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: colors.error,
  },
  lookupLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    marginTop: -spacing.xs,
    marginBottom: spacing.xs,
  },
  link: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colors.statusNormalBg,
    borderRadius: borderRadius.default,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  warnBox: {
    backgroundColor: colors.statusLowBg,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: colors.onSurface,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cepCol: {
    flex: 2,
  },
  ufCol: {
    flex: 1,
  },
  submit: {
    marginTop: spacing.sm,
  },
  back: {
    marginTop: spacing.xs,
  },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 56,
    marginBottom: spacing.sm,
  },
  summaryText: {
    flex: 1,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  summarySub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  sectionHint: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.sm,
  },
  declareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  declareText: {
    flex: 1,
    fontSize: 12,
    color: colors.onSurface,
  },
  fieldError: {
    fontSize: 12,
    color: colors.error,
    marginLeft: 30,
  },
});
