/**
 * Backend local (offline): tudo fica no aparelho via AsyncStorage.
 * Usado quando o Supabase não está configurado — ideal para demonstração e testes.
 */
import { Organization, UserProfile } from '../../types/auth';
import { DonationItem } from '../../types/inventory';
import {
  authenticateUser,
  DEFAULT_ONG_NAME,
  isEmailRegistered,
  registerUser,
  validateRegisterForm,
} from '../../domain/auth';
import {
  cleanOrganizationForm,
  generateInviteCode,
  normalizeCnpj,
  normalizeInviteCode,
  validateOrganizationForm,
} from '../../domain/organization';
import { applyEntry, applyExit, applyUndo } from '../../domain/inventory';
import { addDaysISO } from '../../domain/date';
import { createId } from '../../domain/ids';
import { inventoryKey, readJSON, removeKey, STORAGE_KEYS, writeJSON } from '../storage';
import { AuthBackend, Backend, InventoryBackend, InventorySnapshot } from './types';

/** Máximo de movimentações guardadas no histórico local. */
const MAX_MOVEMENTS = 500;

/** ONG de demonstração (CNPJ de exemplo, válido só no formato). */
export const LOCAL_ORG: Organization = {
  id: 'ong-1',
  name: DEFAULT_ONG_NAME,
  legalName: 'Associação Esperança Viva de Assistência Social',
  cnpj: '11222333000181',
  phone: '4733330000',
  email: 'contato@esperancaviva.org',
  cep: '88301000',
  city: 'Itajaí',
  state: 'SC',
  address: 'Rua Uruguai, 458 — Centro',
  inviteCode: 'ESPV26',
  verified: true,
};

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
      image: 'demo:arroz',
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
      image: 'demo:leite',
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
      image: 'demo:sabonete',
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
      image: 'demo:cobertor',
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
      image: 'demo:socorros',
    },
  ];
}

// ---------------------------------------------------------------------------
// ONGs
// ---------------------------------------------------------------------------

async function loadOrganizations(): Promise<Organization[]> {
  const stored = await readJSON<Organization[]>(STORAGE_KEYS.organizations);
  if (stored && stored.length > 0) return stored;
  const seeded = [LOCAL_ORG];
  await writeJSON(STORAGE_KEYS.organizations, seeded);
  return seeded;
}

async function saveOrganizations(orgs: Organization[]): Promise<void> {
  await writeJSON(STORAGE_KEYS.organizations, orgs);
}

function uniqueInviteCode(orgs: Organization[]): string {
  let code = generateInviteCode();
  while (orgs.some((o) => o.inviteCode === code)) code = generateInviteCode();
  return code;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export function createLocalAuth(): AuthBackend {
  const startSession = async (user: UserProfile) => {
    await writeJSON(STORAGE_KEYS.session, user);
    return { user, needsEmailConfirmation: false };
  };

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

    async signUp({ name, email, password, inviteCode }) {
      const code = normalizeInviteCode(inviteCode);
      const org = (await loadOrganizations()).find((o) => o.inviteCode === code);
      if (!org) throw new Error('Código de convite não encontrado. Confira com a coordenação da ONG.');
      const user = await registerUser(name, email, password, { ongId: org.id, ongName: org.name });
      return startSession(user);
    },

    async signUpOrganization({ organization, responsible }) {
      const validation = validateOrganizationForm(organization);
      if (!validation.isValid) {
        throw new Error(Object.values(validation.errors)[0] ?? 'Dados da ONG inválidos.');
      }
      const account = validateRegisterForm(responsible.name, responsible.email, responsible.password);
      if (!account.isValid) {
        const { errors } = account;
        throw new Error(errors.name || errors.email || errors.password);
      }

      const orgs = await loadOrganizations();
      const data = cleanOrganizationForm(organization);
      if (orgs.some((o) => o.cnpj === data.cnpj)) {
        throw new Error('Já existe uma ONG cadastrada com este CNPJ.');
      }
      // Checa o e-mail antes de gravar a ONG, para não deixar ONG sem responsável.
      if (await isEmailRegistered(responsible.email)) {
        throw new Error('Este e-mail já está cadastrado no sistema.');
      }

      const org: Organization = {
        ...data,
        id: createId('ong'),
        inviteCode: uniqueInviteCode(orgs),
        verified: false,
      };
      await saveOrganizations([...orgs, org]);
      const user = await registerUser(responsible.name, responsible.email, responsible.password, {
        ongId: org.id,
        ongName: org.name,
        role: 'COORDINATOR',
      });
      return startSession(user);
    },

    async signOut() {
      await removeKey(STORAGE_KEYS.session);
    },

    async findOrganizationByInvite(code) {
      const org = (await loadOrganizations()).find(
        (o) => o.inviteCode === normalizeInviteCode(code)
      );
      return org ? { id: org.id, name: org.name, city: org.city, state: org.state } : null;
    },

    async isCnpjAvailable(cnpj) {
      const clean = normalizeCnpj(cnpj);
      return !(await loadOrganizations()).some((o) => o.cnpj === clean);
    },

    async getOrganization(user) {
      const org = (await loadOrganizations()).find((o) => o.id === user.ongId);
      return org ?? { id: user.ongId, name: user.ongName };
    },

    async regenerateInviteCode(user) {
      if (user.role === 'VOLUNTEER') throw new Error('Só a coordenação pode gerar um novo código.');
      const orgs = await loadOrganizations();
      const code = uniqueInviteCode(orgs);
      await saveOrganizations(orgs.map((o) => (o.id === user.ongId ? { ...o, inviteCode: code } : o)));
      return code;
    },

    async requestPasswordReset() {
      throw new Error(
        'Recuperação de senha indisponível no modo offline. Peça ajuda ao coordenador da unidade.'
      );
    },

    async confirmPasswordReset() {
      throw new Error('Recuperação de senha indisponível no modo offline.');
    },

    async resendConfirmation() {
      // Sem servidor não há confirmação de e-mail.
    },

    onSessionEnded() {
      return () => {}; // a sessão local só termina pelo próprio usuário
    },
  };
}

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------

/** Estoque de demonstração salvo antes das ilustrações existirem: completa as imagens. */
function withDemoImages(ongId: string, saved: InventorySnapshot | null): InventorySnapshot | null {
  if (!saved || ongId !== LOCAL_ORG.id) return saved;
  const demoImages = new Map(buildDemoItems().map((it) => [it.id, it.image]));
  return {
    ...saved,
    items: saved.items.map((it) =>
      it.image || !demoImages.has(it.id) ? it : { ...it, image: demoImages.get(it.id) }
    ),
  };
}

export function createLocalInventory(): InventoryBackend {
  /** Cópia em memória do estoque de cada ONG já aberta. */
  const snapshots = new Map<string, InventorySnapshot>();

  const save = async (ongId: string, next: InventorySnapshot) => {
    const trimmed = { items: next.items, movements: next.movements.slice(0, MAX_MOVEMENTS) };
    snapshots.set(ongId, trimmed);
    await writeJSON(inventoryKey(ongId), trimmed);
  };

  const current = async (ongId: string): Promise<InventorySnapshot> => {
    const cached = snapshots.get(ongId);
    if (cached) return cached;
    const saved = withDemoImages(ongId, await readJSON<InventorySnapshot>(inventoryKey(ongId)));
    // Só a ONG de demonstração começa com estoque de exemplo; ONGs novas começam vazias.
    const snapshot = saved ?? {
      items: ongId === LOCAL_ORG.id ? buildDemoItems() : [],
      movements: [],
    };
    snapshots.set(ongId, snapshot);
    if (!saved) await writeJSON(inventoryKey(ongId), snapshot);
    return snapshot;
  };

  return {
    mode: 'local',

    async load(user) {
      snapshots.delete(user.ongId); // relê do disco
      return current(user.ongId);
    },

    async registerEntry(user, data) {
      const state = await current(user.ongId);
      const result = applyEntry(state.items, data, actorOf(user));
      await save(user.ongId, {
        items: result.items,
        movements: [result.movement, ...state.movements],
      });
      return { item: result.item, movement: result.movement };
    },

    async registerExit(user, data) {
      const state = await current(user.ongId);
      const result = applyExit(state.items, data, actorOf(user));
      await save(user.ongId, {
        items: result.items,
        movements: [result.movement, ...state.movements],
      });
      return { item: result.item, movement: result.movement };
    },

    async undo(user, movementId) {
      const state = await current(user.ongId);
      const { items, movements, ...result } = applyUndo(
        state.items,
        state.movements,
        movementId,
        actorOf(user)
      );
      await save(user.ongId, { items, movements });
      return result;
    },

    async setItemImage(user, itemId, image) {
      const state = await current(user.ongId);
      const item = state.items.find((it) => it.id === itemId);
      if (!item) throw new Error('Item não encontrado no estoque.');
      const updated: DonationItem = {
        ...item,
        image: image ?? undefined,
        updatedAt: new Date().toISOString(),
      };
      await save(user.ongId, {
        items: state.items.map((it) => (it.id === itemId ? updated : it)),
        movements: state.movements,
      });
      return updated;
    },

    subscribe() {
      return () => {}; // um único aparelho: nada a sincronizar
    },
  };
}

export function createLocalBackend(): Backend {
  return { mode: 'local', auth: createLocalAuth(), inventory: createLocalInventory() };
}
