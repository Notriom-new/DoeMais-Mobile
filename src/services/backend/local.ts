/**
 * Backend local (offline): tudo fica no aparelho via AsyncStorage.
 * Usado quando o Supabase não está configurado — ideal para demonstração e testes.
 */
import { UserProfile } from '../../types/auth';
import { DonationItem } from '../../types/inventory';
import {
  authenticateUser,
  DEFAULT_ONG_NAME,
  registerUser,
} from '../../domain/auth';
import { applyEntry, applyExit, applyUndo } from '../../domain/inventory';
import { addDaysISO } from '../../domain/date';
import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '../storage';
import { AuthBackend, Backend, InventoryBackend, InventorySnapshot } from './types';

/** Máximo de movimentações guardadas no histórico local. */
const MAX_MOVEMENTS = 500;

export const LOCAL_ORG = { id: 'ong-1', name: DEFAULT_ONG_NAME };

const actorOf = (user: UserProfile) => ({ id: user.id, name: user.name });

/** Estoque de demonstração para o primeiro uso, com validades relativas a hoje. */
export function buildDemoItems(today: Date = new Date()): DonationItem[] {
  const created = today.toISOString();
  const base = { createdAt: created, updatedAt: created };
  return [
    {
      ...base,
      id: 'item-1',
      name: 'Arroz Branco Tipo 1 (5kg)',
      category: 'Alimentos',
      quantity: 145,
      unit: 'Unidades',
      expirationDate: addDaysISO(today, 60),
      location: 'Prateleira A2',
      source: 'Campanha UNIVALI Solidária',
    },
    {
      ...base,
      id: 'item-2',
      name: 'Leite Integral UHT (1L)',
      category: 'Alimentos',
      quantity: 8,
      unit: 'Fardos',
      expirationDate: addDaysISO(today, 4),
      location: 'Setor B1',
      source: 'Empresa Parceira Supermercados',
    },
    {
      ...base,
      id: 'item-3',
      name: 'Sabonete Antibacteriano',
      category: 'Higiene',
      quantity: 50,
      unit: 'Unidades',
      isNonPerishable: true,
      location: 'Setor C - Higiene',
      source: 'Pessoa Física',
    },
    {
      ...base,
      id: 'item-4',
      name: 'Cobertor Térmico Casal',
      category: 'Vestuário',
      quantity: 20,
      unit: 'Unidades',
      isNonPerishable: true,
      location: 'Prateleira D1',
      source: 'Campanha do Agasalho Itajaí',
    },
    {
      ...base,
      id: 'item-5',
      name: 'Kit Primeiros Socorros',
      category: 'Medicamentos',
      quantity: 14,
      unit: 'Unidades',
      expirationDate: addDaysISO(today, 120),
      location: 'Farmácia Social',
      source: 'Defesa Civil SC',
    },
  ];
}

export function createLocalAuth(): AuthBackend {
  return {
    mode: 'local',
    supportsPasswordReset: false,

    async restoreSession() {
      return readJSON<UserProfile>(STORAGE_KEYS.session);
    },

    async signIn(email, password) {
      const user = await authenticateUser(email, password);
      await writeJSON(STORAGE_KEYS.session, user);
      return user;
    },

    async signUp({ name, email, password }) {
      const user = await registerUser(name, email, password, LOCAL_ORG.name);
      await writeJSON(STORAGE_KEYS.session, user);
      return { user, needsEmailConfirmation: false };
    },

    async signOut() {
      await removeKey(STORAGE_KEYS.session);
    },

    async listOrganizations() {
      return [LOCAL_ORG];
    },

    async requestPasswordReset() {
      throw new Error(
        'Recuperação de senha indisponível no modo offline. Peça ajuda ao coordenador da unidade.'
      );
    },

    async confirmPasswordReset() {
      throw new Error('Recuperação de senha indisponível no modo offline.');
    },
  };
}

export function createLocalInventory(): InventoryBackend {
  let snapshot: InventorySnapshot | null = null;

  const save = async (next: InventorySnapshot) => {
    snapshot = { items: next.items, movements: next.movements.slice(0, MAX_MOVEMENTS) };
    await writeJSON(STORAGE_KEYS.inventory, snapshot);
  };

  const current = async (): Promise<InventorySnapshot> => {
    if (snapshot) return snapshot;
    const saved = await readJSON<InventorySnapshot>(STORAGE_KEYS.inventory);
    snapshot = saved ?? { items: buildDemoItems(), movements: [] };
    if (!saved) await writeJSON(STORAGE_KEYS.inventory, snapshot);
    return snapshot;
  };

  return {
    mode: 'local',

    async load() {
      snapshot = null; // relê do disco
      return current();
    },

    async registerEntry(user, data) {
      const state = await current();
      const result = applyEntry(state.items, data, actorOf(user));
      await save({ items: result.items, movements: [result.movement, ...state.movements] });
      return { item: result.item, movement: result.movement };
    },

    async registerExit(user, data) {
      const state = await current();
      const result = applyExit(state.items, data, actorOf(user));
      await save({ items: result.items, movements: [result.movement, ...state.movements] });
      return { item: result.item, movement: result.movement };
    },

    async undo(user, movementId) {
      const state = await current();
      const { items, movements, ...result } = applyUndo(
        state.items,
        state.movements,
        movementId,
        actorOf(user)
      );
      await save({ items, movements });
      return result;
    },

    subscribe() {
      return () => {}; // um único aparelho: nada a sincronizar
    },
  };
}

export function createLocalBackend(): Backend {
  return { mode: 'local', auth: createLocalAuth(), inventory: createLocalInventory() };
}
