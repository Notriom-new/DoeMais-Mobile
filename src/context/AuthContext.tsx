import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Organization, OrganizationPreview, SignUpResult, UserProfile } from '../types/auth';
import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '../services/storage';
import {
  Backend,
  BackendMode,
  getBackend,
  OrganizationSignUpInput,
  SignUpInput,
  DeleteAccountResult,
} from '../services/backend';

/** Depois deste tempo em segundo plano, o app pede a biometria de novo. */
export const RELOCK_AFTER_MS = 5 * 60 * 1000;

interface AuthContextData {
  /** true depois de restaurar a sessão salva (se houver). */
  ready: boolean;
  mode: BackendMode;
  currentUser: UserProfile | null;
  /** Sessão aguardando desbloqueio biométrico: mostre a tela de desbloqueio. */
  locked: boolean;
  /** O aparelho tem biometria cadastrada. */
  biometricAvailable: boolean;
  /** O usuário ativou o desbloqueio por biometria. */
  biometricEnabled: boolean;
  /** Logo após o login: perguntar se quer ativar a biometria. */
  shouldOfferBiometric: boolean;
  setBiometricEnabled: (enabled: boolean) => Promise<void>;
  /** Aviso para a tela de login (ex.: sessão expirada). */
  notice: string | null;
  supportsPasswordReset: boolean;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<UserProfile>;
  signUp: (input: SignUpInput, rememberMe: boolean) => Promise<SignUpResult>;
  signUpOrganization: (input: OrganizationSignUpInput, rememberMe: boolean) => Promise<SignUpResult>;
  findOrganizationByInvite: (code: string) => Promise<OrganizationPreview | null>;
  isCnpjAvailable: (cnpj: string) => Promise<boolean>;
  getOrganization: () => Promise<Organization>;
  regenerateInviteCode: () => Promise<string>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (email: string, code: string, newPassword: string) => Promise<UserProfile>;
  resendConfirmation: (email: string) => Promise<void>;
  /** Pede a biometria do aparelho. Retorna true se desbloqueou. */
  unlock: () => Promise<boolean>;
  logout: () => Promise<void>;
  /** Exclui a conta (pede a senha). Depois disso a pessoa volta para o login. */
  deleteAccount: (password: string) => Promise<DeleteAccountResult>;
}

const AuthContext = createContext<AuthContextData | null>(null);

async function biometricsReady(): Promise<boolean> {
  try {
    const [hasHardware, isEnrolled] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]);
    return Boolean(hasHardware && isEnrolled);
  } catch {
    return false;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode; backend?: Backend }> = ({
  children,
  backend: injected,
}) => {
  const backend = injected ?? getBackend();
  const { auth } = backend;

  const [ready, setReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [locked, setLocked] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  /** null = ainda não perguntamos. */
  const [biometricPref, setBiometricPref] = useState<boolean | null>(null);
  const [shouldOfferBiometric, setShouldOfferBiometric] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const userRef = useRef(currentUser);
  userRef.current = currentUser;
  const signingOut = useRef(false);

  // Restaura a sessão salva ao abrir o app.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [restored, remember, bio, pref] = await Promise.all([
        auth.restoreSession().catch(() => null),
        readJSON<boolean>(STORAGE_KEYS.remember),
        biometricsReady(),
        readJSON<boolean>(STORAGE_KEYS.biometric),
      ]);

      let user = restored;
      if (user && remember !== true) {
        // Sessão de quem não pediu para ser lembrado: encerra ao reabrir o app.
        signingOut.current = true;
        await auth.signOut().catch(() => undefined);
        signingOut.current = false;
        user = null;
      }

      if (cancelled) return;
      setBiometricAvailable(bio);
      setBiometricPref(pref);
      setCurrentUser(user);
      setLocked(Boolean(user && bio && pref === true));
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [auth]);

  // Sessão encerrada pelo servidor (token expirado, senha trocada em outro aparelho).
  useEffect(
    () =>
      auth.onSessionEnded(() => {
        if (signingOut.current || !userRef.current) return;
        setCurrentUser(null);
        setLocked(false);
        setNotice('Sua sessão expirou. Entre novamente.');
        removeKey(STORAGE_KEYS.remember);
      }),
    [auth]
  );

  // Rebloqueia quando o app volta depois de um tempo em segundo plano.
  const backgroundSince = useRef<number | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        backgroundSince.current = Date.now();
      } else if (state === 'active') {
        const since = backgroundSince.current;
        backgroundSince.current = null;
        if (
          since !== null &&
          Date.now() - since >= RELOCK_AFTER_MS &&
          userRef.current &&
          biometricAvailable &&
          biometricPref === true
        ) {
          setLocked(true);
        }
      }
    });
    return () => sub.remove();
  }, [biometricAvailable, biometricPref]);

  const startSession = useCallback(
    async (user: UserProfile, rememberMe: boolean) => {
      if (rememberMe) await writeJSON(STORAGE_KEYS.remember, true);
      else await removeKey(STORAGE_KEYS.remember);
      setNotice(null);
      setLocked(false);
      // Só faz sentido oferecer biometria se a sessão vai ser lembrada.
      setShouldOfferBiometric(rememberMe && biometricAvailable && biometricPref === null);
      setCurrentUser(user);
    },
    [biometricAvailable, biometricPref]
  );

  const signIn = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      const user = await auth.signIn(email, password);
      await startSession(user, rememberMe);
      return user;
    },
    [auth, startSession]
  );

  const signUp = useCallback(
    async (input: SignUpInput, rememberMe: boolean) => {
      const result = await auth.signUp(input);
      if (result.user) await startSession(result.user, rememberMe);
      return result;
    },
    [auth, startSession]
  );

  const signUpOrganization = useCallback(
    async (input: OrganizationSignUpInput, rememberMe: boolean) => {
      const result = await auth.signUpOrganization(input);
      if (result.user) await startSession(result.user, rememberMe);
      return result;
    },
    [auth, startSession]
  );

  const confirmPasswordReset = useCallback(
    async (email: string, code: string, newPassword: string) => {
      const user = await auth.confirmPasswordReset(email, code, newPassword);
      await startSession(user, true);
      return user;
    },
    [auth, startSession]
  );

  const setBiometricEnabled = useCallback(async (enabled: boolean) => {
    setBiometricPref(enabled);
    setShouldOfferBiometric(false);
    await writeJSON(STORAGE_KEYS.biometric, enabled);
  }, []);

  const unlock = useCallback(async () => {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Desbloquear o DoeMais',
      cancelLabel: 'Cancelar',
      disableDeviceFallback: false,
    });
    if (result.success) setLocked(false);
    return result.success;
  }, []);

  const logout = useCallback(async () => {
    signingOut.current = true;
    setCurrentUser(null);
    setLocked(false);
    setShouldOfferBiometric(false);
    try {
      // A cópia offline do estoque tem nomes de beneficiários: não deve ficar no aparelho.
      await Promise.all([
        auth.signOut().catch(() => undefined),
        removeKey(STORAGE_KEYS.remember),
        removeKey(STORAGE_KEYS.inventoryCache),
      ]);
    } finally {
      signingOut.current = false;
    }
  }, [auth]);

  const requireUser = () => {
    if (!userRef.current) throw new Error('Sessão encerrada. Entre novamente.');
    return userRef.current;
  };

  const deleteAccount = useCallback(
    async (password: string) => {
      const user = requireUser();
      signingOut.current = true;
      try {
        const result = await auth.deleteAccount(user, password);
        // Nada da conta fica no aparelho: sessão, preferências e cópia offline.
        await Promise.all([
          removeKey(STORAGE_KEYS.remember),
          removeKey(STORAGE_KEYS.inventoryCache),
          removeKey(STORAGE_KEYS.biometric),
        ]);
        setBiometricPref(null);
        setShouldOfferBiometric(false);
        setLocked(false);
        setNotice(
          result.orgDeleted
            ? 'Sua conta e os dados da ONG foram excluídos.'
            : 'Sua conta foi excluída.'
        );
        setCurrentUser(null);
        return result;
      } finally {
        signingOut.current = false;
      }
    },
    [auth]
  );

  const getOrganization = useCallback(() => auth.getOrganization(requireUser()), [auth]);
  const regenerateInviteCode = useCallback(
    () => auth.regenerateInviteCode(requireUser()),
    [auth]
  );

  const value = useMemo<AuthContextData>(
    () => ({
      ready,
      mode: backend.mode,
      currentUser,
      locked,
      biometricAvailable,
      biometricEnabled: biometricPref === true,
      shouldOfferBiometric,
      setBiometricEnabled,
      notice,
      supportsPasswordReset: auth.supportsPasswordReset,
      signIn,
      signUp,
      signUpOrganization,
      findOrganizationByInvite: auth.findOrganizationByInvite,
      isCnpjAvailable: auth.isCnpjAvailable,
      getOrganization,
      regenerateInviteCode,
      requestPasswordReset: auth.requestPasswordReset,
      confirmPasswordReset,
      resendConfirmation: auth.resendConfirmation,
      unlock,
      logout,
      deleteAccount,
    }),
    [ready, backend.mode, currentUser, locked, biometricAvailable, biometricPref,
      shouldOfferBiometric, setBiometricEnabled, notice, auth, signIn, signUp,
      signUpOrganization, getOrganization, regenerateInviteCode, confirmPasswordReset, unlock,
      logout, deleteAccount]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextData {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>.');
  return ctx;
}
