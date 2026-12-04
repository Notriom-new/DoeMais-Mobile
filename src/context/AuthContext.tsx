import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import { UserProfile } from '../types/auth';
import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '../services/storage';

interface AuthContextData {
  /** true depois de restaurar a sessão salva (se houver). */
  ready: boolean;
  currentUser: UserProfile | null;
  /** Último usuário que pediu "lembrar nesta unidade"; habilita o login por biometria. */
  rememberedUser: UserProfile | null;
  biometricsAvailable: boolean;
  signIn: (user: UserProfile, rememberMe: boolean) => Promise<void>;
  signInWithBiometrics: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextData | null>(null);

async function checkBiometrics(): Promise<boolean> {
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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [rememberedUser, setRememberedUser] = useState<UserProfile | null>(null);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [session, lastUser, bio] = await Promise.all([
        readJSON<UserProfile>(STORAGE_KEYS.session),
        readJSON<UserProfile>(STORAGE_KEYS.lastUser),
        checkBiometrics(),
      ]);
      if (cancelled) return;
      setCurrentUser(session);
      setRememberedUser(lastUser);
      setBiometricsAvailable(bio);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (user: UserProfile, rememberMe: boolean) => {
    setCurrentUser(user);
    if (rememberMe) {
      setRememberedUser(user);
      await Promise.all([
        writeJSON(STORAGE_KEYS.session, user),
        writeJSON(STORAGE_KEYS.lastUser, user),
      ]);
    } else {
      setRememberedUser(null);
      await Promise.all([removeKey(STORAGE_KEYS.session), removeKey(STORAGE_KEYS.lastUser)]);
    }
  }, []);

  const signInWithBiometrics = useCallback(async () => {
    if (!rememberedUser || !biometricsAvailable) return false;
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: `Entrar como ${rememberedUser.name}`,
      cancelLabel: 'Cancelar',
      disableDeviceFallback: false,
    });
    if (!result.success) return false;
    setCurrentUser(rememberedUser);
    await writeJSON(STORAGE_KEYS.session, rememberedUser);
    return true;
  }, [rememberedUser, biometricsAvailable]);

  const logout = useCallback(async () => {
    // Mantém o "último usuário" para permitir reentrada por biometria.
    setCurrentUser(null);
    await removeKey(STORAGE_KEYS.session);
  }, []);

  const value = useMemo(
    () => ({
      ready,
      currentUser,
      rememberedUser,
      biometricsAvailable,
      signIn,
      signInWithBiometrics,
      logout,
    }),
    [ready, currentUser, rememberedUser, biometricsAvailable, signIn, signInWithBiometrics, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextData {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>.');
  return ctx;
}
