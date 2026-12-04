import AsyncStorage from '@react-native-async-storage/async-storage';

/** Chaves versionadas: mudar o formato dos dados = nova versão da chave. */
export const STORAGE_KEYS = {
  users: '@doemais/users/v1',
  session: '@doemais/session/v1',
  lastUser: '@doemais/last-user/v1',
  inventory: '@doemais/inventory/v1',
} as const;

export async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    console.warn(`[storage] falha ao ler ${key}`, err);
    return null;
  }
}

export async function writeJSON<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage] falha ao gravar ${key}`, err);
  }
}

export async function removeKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch (err) {
    console.warn(`[storage] falha ao remover ${key}`, err);
  }
}
