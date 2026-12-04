import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { spacing, borderRadius } from '../theme/spacing';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Card } from '../components/Card';
import { BrandLogo } from '../components/BrandLogo';
import {
  validateLoginForm,
  validateRegisterForm,
  MIN_REGISTER_PASSWORD_LENGTH,
} from '../domain/auth';
import { OrganizationPreview, SignUpResult } from '../types/auth';
import { OrganizationSignUpInput, SignUpInput } from '../services/backend/types';
import { normalizeInviteCode, isValidInviteCodeFormat, INVITE_CODE_LENGTH } from '../domain/organization';
import { CnpjLookup } from '../services/cnpjLookup';
import { OrganizationSignUpForm } from './OrganizationSignUpForm';

export interface LoginScreenProps {
  /** Autentica; rejeita com Error amigável em caso de falha. */
  onSignIn: (email: string, password: string, rememberMe: boolean) => Promise<unknown>;
  /** Cadastro de voluntário com código de convite da ONG. */
  onSignUp: (input: SignUpInput, rememberMe: boolean) => Promise<SignUpResult>;
  /** Mostra o nome da ONG enquanto o voluntário digita o convite. */
  onFindOrganization?: (code: string) => Promise<OrganizationPreview | null>;
  /** Cadastro de uma nova ONG (com CNPJ). Sem esta prop, só existe o cadastro de voluntário. */
  onSignUpOrganization?: (input: OrganizationSignUpInput, rememberMe: boolean) => Promise<SignUpResult>;
  onCheckCnpj?: (cnpj: string) => Promise<boolean>;
  onLookupCnpj?: CnpjLookup;
  /** Presentes apenas quando o servidor suporta recuperação de senha. */
  onRequestPasswordReset?: (email: string) => Promise<void>;
  onConfirmPasswordReset?: (email: string, code: string, newPassword: string) => Promise<unknown>;
  /** Reenvia o e-mail de confirmação de cadastro (com servidor). */
  onResendConfirmation?: (email: string) => Promise<void>;
  /** Aviso exibido ao abrir (ex.: sessão expirada). */
  notice?: string | null;
  /** Modo demonstração (sem servidor): exibe as credenciais de teste. */
  demoMode?: boolean;
}

type Mode = 'login' | 'register' | 'forgot' | 'reset';
type RegisterKind = 'volunteer' | 'organization';

const NEEDS_CONFIRMATION = /confirme seu e-mail/i;

/** Após este número de senhas erradas seguidas, o login fica bloqueado por alguns segundos. */
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_SECONDS = 30;

interface FormErrors {
  name?: string;
  email?: string;
  password?: string;
  code?: string;
  invite?: string;
  general?: string;
}

const TITLES: Record<Mode, { title: string; subtitle: string }> = {
  login: {
    title: 'Acesse sua conta',
    subtitle: 'Gerencie as doações da sua entidade de forma transparente e ágil.',
  },
  register: {
    title: 'Criar nova conta',
    subtitle: 'Entre na equipe de uma ONG com o código de convite, ou cadastre a sua ONG.',
  },
  forgot: {
    title: 'Recuperar senha',
    subtitle: 'Informe seu e-mail. Enviaremos um código para criar uma nova senha.',
  },
  reset: {
    title: 'Criar nova senha',
    subtitle: 'Digite o código recebido por e-mail e escolha a nova senha.',
  },
};

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onSignIn,
  onSignUp,
  onFindOrganization,
  onSignUpOrganization,
  onCheckCnpj,
  onLookupCnpj,
  onRequestPasswordReset,
  onConfirmPasswordReset,
  onResendConfirmation,
  notice = null,
  demoMode = false,
}) => {
  const [mode, setMode] = useState<Mode>('login');
  const [registerKind, setRegisterKind] = useState<RegisterKind>('volunteer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [inviteOrg, setInviteOrg] = useState<OrganizationPreview | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [info, setInfo] = useState<string | null>(notice);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  // Ao completar os 6 caracteres do convite, mostra de qual ONG ele é.
  useEffect(() => {
    setInviteOrg(null);
    if (!onFindOrganization || !isValidInviteCodeFormat(invite)) return;
    let cancelled = false;
    setCheckingInvite(true);
    onFindOrganization(invite)
      .then((org) => {
        if (cancelled) return;
        setInviteOrg(org);
        if (!org) setErrors((prev) => ({ ...prev, invite: 'Código não encontrado. Confira com a coordenação.' }));
      })
      .catch(() => undefined)
      .finally(() => !cancelled && setCheckingInvite(false));
    return () => {
      cancelled = true;
    };
  }, [invite, onFindOrganization]);

  const lockSecondsLeft = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0;
  const isLocked = lockSecondsLeft > 0;

  useEffect(() => {
    if (!lockedUntil) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= lockedUntil) {
        setLockedUntil(null);
        setFailedAttempts(0);
        setErrors({});
      }
    }, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setInfo(null);
    setNeedsConfirmation(false);
    setPassword('');
    setCode('');
  };

  const clearError = (field: keyof FormErrors) => {
    if (errors[field] || errors.general) {
      setErrors((prev) => ({ ...prev, [field]: undefined, general: undefined }));
    }
  };

  const run = async (action: () => Promise<void>) => {
    setLoading(true);
    try {
      await action();
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = () => {
    if (isLocked) return;
    setErrors({});
    setInfo(null);
    setNeedsConfirmation(false);
    const validation = validateLoginForm(email, password);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }
    return run(async () => {
      try {
        await onSignIn(email, password, rememberMe);
      } catch (err) {
        const message = (err as Error).message || '';
        if (NEEDS_CONFIRMATION.test(message)) {
          // Senha certa, e-mail ainda não confirmado: não conta como tentativa errada.
          setNeedsConfirmation(true);
          setErrors({ general: message });
          return;
        }
        const attempts = failedAttempts + 1;
        setFailedAttempts(attempts);
        if (attempts >= MAX_LOGIN_ATTEMPTS) {
          const until = Date.now() + LOGIN_LOCK_SECONDS * 1000;
          setNow(Date.now());
          setLockedUntil(until);
          setErrors({
            general: `Muitas tentativas sem sucesso. Aguarde ${LOGIN_LOCK_SECONDS} segundos.`,
          });
        } else {
          setErrors({ general: (err as Error).message || 'Erro ao realizar login.' });
        }
      }
    });
  };

  const handleRegister = () => {
    setErrors({});
    setInfo(null);
    const validation = validateRegisterForm(name, email, password);
    const nextErrors: FormErrors = { ...validation.errors };
    if (!isValidInviteCodeFormat(invite)) {
      nextErrors.invite = `Digite o código de ${INVITE_CODE_LENGTH} caracteres que a ONG enviou.`;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    return run(async () => {
      try {
        const result = await onSignUp(
          { name, email, password, inviteCode: normalizeInviteCode(invite) },
          rememberMe
        );
        if (result.needsEmailConfirmation) afterConfirmationNeeded(email);
      } catch (err) {
        setErrors({ general: (err as Error).message || 'Erro ao cadastrar conta.' });
      }
    });
  };

  const afterConfirmationNeeded = (address: string) => {
    switchMode('login');
    setEmail(address.trim());
    setInfo(
      `Conta criada! Enviamos um link de confirmação para ${address.trim()}. ` +
        'Confirme o e-mail e depois entre aqui.'
    );
  };

  const handleOrganizationSignUp = async (input: OrganizationSignUpInput) => {
    if (!onSignUpOrganization) return;
    const result = await onSignUpOrganization(input, rememberMe);
    if (result.needsEmailConfirmation) afterConfirmationNeeded(input.responsible.email);
  };

  const handleResend = () =>
    onResendConfirmation &&
    run(async () => {
      try {
        await onResendConfirmation(email);
        setNeedsConfirmation(false);
        setErrors({});
        setInfo(`Enviamos um novo link de confirmação para ${email.trim()}.`);
      } catch (err) {
        setErrors({ general: (err as Error).message });
      }
    });

  const handleForgot = () => {
    if (!onRequestPasswordReset) return;
    setErrors({});
    const emailError = validateLoginForm(email, 'xxxx').errors.email;
    if (emailError) {
      setErrors({ email: emailError });
      return;
    }
    return run(async () => {
      try {
        await onRequestPasswordReset(email);
        switchMode('reset');
        setInfo(`Se ${email.trim()} estiver cadastrado, você receberá um código em instantes.`);
      } catch (err) {
        setErrors({ general: (err as Error).message });
      }
    });
  };

  const handleReset = () => {
    if (!onConfirmPasswordReset) return;
    const nextErrors: FormErrors = {};
    if (!/^\d{6}$/.test(code.trim())) nextErrors.code = 'Digite o código de 6 dígitos.';
    if (password.trim().length < MIN_REGISTER_PASSWORD_LENGTH) {
      nextErrors.password = `A senha deve ter pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.`;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    return run(async () => {
      try {
        await onConfirmPasswordReset(email, code, password);
      } catch (err) {
        setErrors({ general: (err as Error).message });
      }
    });
  };

  const showOrgForm = mode === 'register' && registerKind === 'organization' && Boolean(onSignUpOrganization);

  const submit = { login: handleLogin, register: handleRegister, forgot: handleForgot, reset: handleReset }[mode];
  const submitTitle = {
    login: isLocked ? `Aguarde ${lockSecondsLeft}s` : 'Entrar no Sistema',
    register: 'Criar Minha Conta',
    forgot: 'Enviar código',
    reset: 'Salvar nova senha',
  }[mode];

  const passwordIcon = (
    <MaterialCommunityIcons
      name={showPassword ? 'eye-outline' : 'eye-off-outline'}
      size={20}
      color={colors.onSurfaceVariant}
    />
  );

  return (
    <View style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Marca */}
          <View style={styles.brandContainer}>
            <BrandLogo size={84} direction="column" />
            <View style={styles.tagPill}>
              <View style={styles.tagDot} />
              <Text style={styles.tagText}>Gestão de Estoque Social</Text>
            </View>
            <Text style={styles.welcomeTitle}>{TITLES[mode].title}</Text>
            <Text style={styles.welcomeSubtitle}>{TITLES[mode].subtitle}</Text>
          </View>

          {/* Abas Entrar / Cadastrar */}
          {(mode === 'login' || mode === 'register') && (
            <View style={styles.tabs} accessibilityRole="tablist">
              {(['login', 'register'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  activeOpacity={0.8}
                  onPress={() => switchMode(m)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === m }}
                  style={[styles.tab, mode === m && styles.tabActive]}
                >
                  <Text style={[styles.tabText, mode === m && styles.tabTextActive]}>
                    {m === 'login' ? 'Entrar' : 'Cadastrar'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Card style={styles.card}>
            {info && (
              <View style={styles.infoBox} testID="login-info">
                <MaterialCommunityIcons name="email-check-outline" size={18} color={colors.primary} />
                <Text style={styles.infoText}>{info}</Text>
              </View>
            )}

            {errors.general && (
              <View style={styles.errorBox} accessibilityLiveRegion="polite">
                <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.error} />
                <Text style={styles.errorText}>{errors.general}</Text>
              </View>
            )}

            {needsConfirmation && onResendConfirmation && (
              <TouchableOpacity
                onPress={handleResend}
                style={styles.resendLink}
                testID="resend-confirmation"
                accessibilityRole="button"
              >
                <MaterialCommunityIcons name="email-sync-outline" size={18} color={colors.primary} />
                <Text style={styles.link}>Reenviar e-mail de confirmação</Text>
              </TouchableOpacity>
            )}

            {/* Cadastro: voluntário (convite) ou ONG (CNPJ) */}
            {mode === 'register' && onSignUpOrganization && (
              <View style={styles.kindRow} accessibilityRole="radiogroup">
                {(
                  [
                    { key: 'volunteer', label: 'Sou voluntário(a)', icon: 'account-heart-outline' },
                    { key: 'organization', label: 'Sou uma ONG', icon: 'domain' },
                  ] as const
                ).map((k) => {
                  const selected = registerKind === k.key;
                  return (
                    <TouchableOpacity
                      key={k.key}
                      onPress={() => {
                        setRegisterKind(k.key);
                        setErrors({});
                      }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      testID={`register-kind-${k.key}`}
                      style={[styles.kindOption, selected && styles.kindOptionSelected]}
                    >
                      <MaterialCommunityIcons
                        name={k.icon}
                        size={22}
                        color={selected ? colors.primary : colors.onSurfaceVariant}
                      />
                      <Text style={[styles.kindText, selected && styles.kindTextSelected]}>
                        {k.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {showOrgForm && (
              <OrganizationSignUpForm
                onSubmit={handleOrganizationSignUp}
                onCheckCnpj={onCheckCnpj ?? (async () => true)}
                onLookupCnpj={onLookupCnpj}
              />
            )}

            {mode === 'register' && !showOrgForm && (
              <Input
                label="Código de convite da ONG"
                required
                placeholder="Ex.: ESPV26"
                value={invite}
                onChangeText={(t) => {
                  setInvite(normalizeInviteCode(t));
                  clearError('invite');
                }}
                error={errors.invite}
                helperText={
                  checkingInvite
                    ? 'Conferindo código...'
                    : inviteOrg
                      ? `✓ ${inviteOrg.name}${inviteOrg.city ? ` — ${inviteOrg.city}/${inviteOrg.state}` : ''}`
                      : 'Peça o código à coordenação da ONG (aparece no perfil dela no app).'
                }
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={INVITE_CODE_LENGTH}
                testID="invite-code"
                leftIcon={<MaterialCommunityIcons name="ticket-confirmation-outline" size={20} color={colors.onSurfaceVariant} />}
              />
            )}

            {mode === 'register' && !showOrgForm && (
              <Input
                label="Nome Completo"
                placeholder="Ex.: Maria Oliveira"
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  clearError('name');
                }}
                error={errors.name}
                autoComplete="name"
                textContentType="name"
                leftIcon={<MaterialCommunityIcons name="account-outline" size={20} color={colors.onSurfaceVariant} />}
              />
            )}

            {mode !== 'reset' && !showOrgForm && (
              <Input
                label="E-mail de Acesso"
                placeholder="coordenador@esperancaviva.org"
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  clearError('email');
                }}
                error={errors.email}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="username"
                leftIcon={<MaterialCommunityIcons name="email-outline" size={20} color={colors.onSurfaceVariant} />}
              />
            )}

            {mode === 'reset' && (
              <Input
                label="Código recebido por e-mail"
                placeholder="000000"
                value={code}
                onChangeText={(t) => {
                  setCode(t.replace(/\D/g, '').slice(0, 6));
                  clearError('code');
                }}
                error={errors.code}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                leftIcon={<MaterialCommunityIcons name="numeric" size={20} color={colors.onSurfaceVariant} />}
              />
            )}

            {mode !== 'forgot' && !showOrgForm && (
              <Input
                label={mode === 'reset' ? 'Nova senha' : 'Senha'}
                placeholder="••••••••••••"
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  clearError('password');
                }}
                secureTextEntry={!showPassword}
                error={errors.password}
                autoCapitalize="none"
                autoComplete={mode === 'login' ? 'password' : 'new-password'}
                textContentType={mode === 'login' ? 'password' : 'newPassword'}
                onSubmitEditing={() => submit()}
                returnKeyType="go"
                leftIcon={<MaterialCommunityIcons name="lock-outline" size={20} color={colors.onSurfaceVariant} />}
                rightIcon={passwordIcon}
                onRightIconPress={() => setShowPassword(!showPassword)}
                helperText={
                  mode !== 'login' ? `Mínimo de ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.` : undefined
                }
              />
            )}

            {mode === 'login' && (
              <View style={styles.rowBetween}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  style={styles.rememberRow}
                  onPress={() => setRememberMe(!rememberMe)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: rememberMe }}
                >
                  <MaterialCommunityIcons
                    name={rememberMe ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={20}
                    color={rememberMe ? colors.primaryContainer : colors.outline}
                  />
                  <Text style={styles.rememberText}>Lembrar nesta unidade</Text>
                </TouchableOpacity>
                {onRequestPasswordReset && (
                  <TouchableOpacity onPress={() => switchMode('forgot')} hitSlop={8}>
                    <Text style={styles.link}>Esqueceu a senha?</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {!showOrgForm && (
              <Button
                title={submitTitle}
                onPress={() => submit()}
                loading={loading}
                disabled={mode === 'login' && isLocked}
                testID="login-submit"
                icon={
                  <MaterialCommunityIcons
                    name={mode === 'login' ? 'arrow-right' : 'check-circle-outline'}
                    size={20}
                    color={colors.onPrimary}
                  />
                }
                style={styles.submitBtn}
              />
            )}

            {(mode === 'forgot' || mode === 'reset') && (
              <Button
                title="Voltar para o login"
                variant="ghost"
                onPress={() => switchMode('login')}
                style={styles.backBtn}
              />
            )}

            {(mode === 'login' || mode === 'register') && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => switchMode(mode === 'login' ? 'register' : 'login')}
                style={styles.toggleLink}
              >
                <Text style={styles.toggleText}>
                  {mode === 'login' ? 'Não possui cadastro? ' : 'Já possui conta? '}
                  <Text style={styles.link}>
                    {mode === 'login' ? 'Cadastre-se aqui' : 'Faça login aqui'}
                  </Text>
                </Text>
              </TouchableOpacity>
            )}
          </Card>

          {demoMode && mode === 'login' && (
            <View style={styles.demoCard}>
              <MaterialCommunityIcons name="flask-outline" size={20} color={colors.secondary} />
              <View style={styles.flex}>
                <Text style={styles.demoTitle}>Modo demonstração (offline)</Text>
                <Text style={styles.demoText}>
                  coordenador@esperancaviva.org · senha doemais2026
                </Text>
              </View>
            </View>
          )}

          <View style={styles.footer}>
            <MaterialCommunityIcons name="shield-check" size={16} color={colors.primaryContainer} />
            <Text style={styles.footerText}>Acesso restrito a voluntários autorizados.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: spacing.margin,
    paddingVertical: spacing.lg,
  },
  brandContainer: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    marginTop: spacing.sm,
  },
  tagDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primaryContainer,
    marginRight: 6,
  },
  tagText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  welcomeTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.onSurface,
    marginTop: spacing.md,
  },
  welcomeSubtitle: {
    fontSize: 14,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 300,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: 4,
    marginBottom: spacing.sm,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.default,
  },
  tabActive: {
    backgroundColor: colors.surfaceContainerLowest,
    shadowColor: colors.onSurface,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  tabTextActive: {
    color: colors.primary,
  },
  card: {
    padding: spacing.md,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.statusNormalBg,
    borderRadius: borderRadius.default,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: 6,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: colors.onPrimaryFixedVariant,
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
  resendLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    marginTop: -spacing.xs,
    marginBottom: spacing.xs,
  },
  kindRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  kindOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 64,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  kindOptionSelected: {
    borderColor: colors.primaryContainer,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  kindText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  kindTextSelected: {
    color: colors.primary,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.xs,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  rememberText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    marginLeft: 8,
  },
  link: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  submitBtn: {
    marginTop: spacing.sm,
  },
  backBtn: {
    marginTop: spacing.xs,
  },
  toggleLink: {
    alignItems: 'center',
    marginTop: spacing.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  toggleText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  demoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.secondaryContainer,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  demoTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSecondaryFixed,
  },
  demoText: {
    fontSize: 12,
    color: colors.onSecondaryContainer,
    marginTop: 2,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.lg,
  },
  footerText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
});
