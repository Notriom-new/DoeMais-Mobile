import AsyncStorage from '@react-native-async-storage/async-storage';

/** Chaves versionadas: mudar o formato dos dados = nova versão da chave. */
export const STORAGE_KEYS = {
  users: '@doemais/users/v1',
  session: '@doemais/session/v1',
  /** "Lembrar nesta unidade": manter a sessão ao reabrir o app. */
  remember: '@doemais/remember/v1',
  /** ONGs cadastradas no modo local. */
  organizations: '@doemais/organizations/v1',
  /** Estoque do modo local (fonte da verdade no aparelho) — por ONG, veja inventoryKey(). */
  inventory: '@doemais/inventory/v1',
  /** Cópia do último estoque baixado do servidor, para consulta sem internet. */
  inventoryCache: '@doemais/inventory-cache/v1',
  /** Perfil do último login no servidor, para abrir o app sem internet. */
  profileCache: '@doemais/profile-cache/v1',
  /** Preferência de desbloqueio por biometria: true, false ou ausente (ainda não perguntado). */
  biometric: '@doemais/biometric/v1',
} as const;

/**
 * Estoque local de uma ONG. A ONG de demonstração ('ong-1') usa a chave original,
 * preservando os dados de quem já usava o app antes do cadastro de várias ONGs.
 */
export function inventoryKey(ongId: string): string {
  return ongId === 'ong-1' ? STORAGE_KEYS.inventory : `${STORAGE_KEYS.inventory}:${ongId}`;
}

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
