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

export const STORAGE_READ_ERROR =
  'Não foi possível ler os dados salvos neste aparelho. Nada foi apagado: feche e abra o app de novo.';
export const STORAGE_WRITE_ERROR =
  'Não foi possível salvar no aparelho (o armazenamento pode estar cheio). A operação não foi registrada.';

/**
 * Falha ao ler/gravar o armazenamento do aparelho. Diferente de "não existe":
 * quem recebe este erro NÃO deve recriar os dados (isso apagaria o que já está salvo).
 */
export class StorageError extends Error {
  readonly reason?: unknown;
  constructor(message: string, reason?: unknown) {
    super(message);
    this.name = 'StorageError';
    this.reason = reason;
  }
}

/**
 * Lê um JSON salvo. Retorna null só quando a chave não existe; se a leitura ou o
 * JSON falharem, lança StorageError. Use para dados que não podem ser recriados.
 */
export async function readJSONStrict<T>(key: string): Promise<T | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(key);
  } catch (err) {
    console.warn(`[storage] falha ao ler ${key}`, err);
    throw new StorageError(STORAGE_READ_ERROR, err);
  }
  if (raw === null || raw === undefined) return null;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[storage] dados corrompidos em ${key}`, err);
    throw new StorageError(STORAGE_READ_ERROR, err);
  }
}

/** Grava um JSON e lança StorageError se não conseguir (ex.: armazenamento cheio). */
export async function writeJSONStrict<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[storage] falha ao gravar ${key}`, err);
    throw new StorageError(STORAGE_WRITE_ERROR, err);
  }
}

/** Leitura tolerante (preferências, caches): qualquer falha vira null. */
export async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (err) {
    console.warn(`[storage] falha ao ler ${key}`, err);
    return null;
  }
}

/** Gravação tolerante (preferências, caches): a falha só gera um aviso no console. */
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
