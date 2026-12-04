import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import { Organization, SignUpResult, UserProfile } from '../types/auth';
import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '../services/storage';
import { Backend, BackendMode, getBackend, SignUpInput } from '../services/backend';

interface AuthContextData {
  /** true depois de restaurar a sessão salva (se houver). */
  ready: boolean;
  mode: BackendMode;
  currentUser: UserProfile | null;
  /**
   * Sessão lembrada aguardando desbloqueio biométrico.
   * Quando true, mostre a tela de desbloqueio em vez do app.
   */
  locked: boolean;
  organizations: Organization[];
  supportsPasswordReset: boolean;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<UserProfile>;
  signUp: (input: SignUpInput, rememberMe: boolean) => Promise<SignUpResult>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordReset: (email: string, code: string, newPassword: string) => Promise<UserProfile>;
  /** Pede a biometria do aparelho. Retorna true se desbloqueou. */
  unlock: () => Promise<boolean>;
  logout: () => Promise<void>;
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
  const [organizations, setOrganizations] = useState<Organization[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [restored, remember, bio] = await Promise.all([
        auth.restoreSession().catch(() => null),
        readJSON<boolean>(STORAGE_KEYS.remember),
        biometricsReady(),
      ]);

      let user = restored;
      if (user && remember !== true) {
        // Sessão de quem não pediu para ser lembrado: encerra ao reabrir o app.
        await auth.signOut().catch(() => undefined);
        user = null;
      }

      if (cancelled) return;
      setCurrentUser(user);
      setLocked(Boolean(user && bio));
      setReady(true);

      auth
        .listOrganizations()
        .then((orgs) => !cancelled && setOrganizations(orgs))
        .catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [auth]);

  const persistRemember = useCallback(async (rememberMe: boolean) => {
    if (rememberMe) await writeJSON(STORAGE_KEYS.remember, true);
    else await removeKey(STORAGE_KEYS.remember);
  }, []);

  const signIn = useCallback(
    async (email: string, password: string, rememberMe: boolean) => {
      const user = await auth.signIn(email, password);
      await persistRemember(rememberMe);
      setLocked(false);
      setCurrentUser(user);
      return user;
    },
    [auth, persistRemember]
  );

  const signUp = useCallback(
    async (input: SignUpInput, rememberMe: boolean) => {
      const result = await auth.signUp(input);
      if (result.user) {
        await persistRemember(rememberMe);
        setLocked(false);
        setCurrentUser(result.user);
      }
      return result;
    },
    [auth, persistRemember]
  );

  const confirmPasswordReset = useCallback(
    async (email: string, code: string, newPassword: string) => {
      const user = await auth.confirmPasswordReset(email, code, newPassword);
      await persistRemember(true);
      setLocked(false);
      setCurrentUser(user);
      return user;
    },
    [auth, persistRemember]
  );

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
    setCurrentUser(null);
    setLocked(false);
    await Promise.all([auth.signOut().catch(() => undefined), removeKey(STORAGE_KEYS.remember)]);
  }, [auth]);

  const value = useMemo<AuthContextData>(
    () => ({
      ready,
      mode: backend.mode,
      currentUser,
      locked,
      organizations,
      supportsPasswordReset: auth.supportsPasswordReset,
      signIn,
      signUp,
      requestPasswordReset: auth.requestPasswordReset,
      confirmPasswordReset,
      unlock,
      logout,
    }),
    [ready, backend.mode, currentUser, locked, organizations, auth, signIn, signUp,
      confirmPasswordReset, unlock, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextData {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>.');
  return ctx;
}
