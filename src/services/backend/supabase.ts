/**
 * Backend Supabase: contas e estoque compartilhados entre os aparelhos da mesma ONG.
 * As regras de saldo rodam no banco (funções register_entry / register_exit / undo_movement,
 * em supabase/migrations), de forma atômica.
 */
import 'react-native-url-polyfill/auto';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { UserProfile } from '../../types/auth';
import {
  DonationCategory,
  DonationItem,
  DonationUnit,
  MovementType,
  StockMovement,
} from '../../types/inventory';
import {
  MIN_REGISTER_PASSWORD_LENGTH,
  validateLoginForm,
  validateRegisterForm,
} from '../../domain/auth';
import { AuthBackend, Backend, InventoryBackend } from './types';

// ---------------------------------------------------------------------------
// Mapeamento linhas do banco (snake_case) -> modelos do app (camelCase)
// ---------------------------------------------------------------------------

export interface ItemRow {
  id: string;
  name: string;
  category: DonationCategory;
  quantity: number;
  unit: DonationUnit;
  expiration_date: string | null;
  is_non_perishable: boolean;
  location: string | null;
  source: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface MovementRow {
  id: string;
  item_id: string | null;
  item_name: string;
  type: MovementType;
  quantity: number;
  unit: DonationUnit | null;
  reason: StockMovement['reason'] | null;
  beneficiary: string | null;
  volunteer_id: string | null;
  volunteer_name: string | null;
  created_item: boolean;
  reverts_movement_id: string | null;
  reverted_at: string | null;
  created_at: string;
}

const opt = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);

export function itemFromRow(r: ItemRow): DonationItem {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    quantity: r.quantity,
    unit: r.unit,
    expirationDate: opt(r.expiration_date),
    isNonPerishable: r.is_non_perishable,
    location: opt(r.location),
    source: opt(r.source),
    notes: opt(r.notes),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function movementFromRow(r: MovementRow): StockMovement {
  return {
    id: r.id,
    itemId: r.item_id ?? '',
    itemName: r.item_name,
    type: r.type,
    quantity: r.quantity,
    unit: opt(r.unit),
    reason: opt(r.reason),
    beneficiary: opt(r.beneficiary),
    volunteer: opt(r.volunteer_name),
    volunteerId: opt(r.volunteer_id),
    createdItem: r.created_item,
    revertsMovementId: opt(r.reverts_movement_id),
    revertedAt: opt(r.reverted_at),
    timestamp: r.created_at,
  };
}

// ---------------------------------------------------------------------------
// Erros amigáveis
// ---------------------------------------------------------------------------

const ERROR_TRANSLATIONS: [RegExp, string][] = [
  [/network request failed|failed to fetch|fetch failed|networkerror/i,
    'Sem conexão com o servidor. Verifique a internet e tente de novo.'],
  [/invalid login credentials/i, 'Credenciais inválidas. Verifique seu e-mail e senha.'],
  [/email not confirmed/i,
    'Confirme seu e-mail antes de entrar (verifique sua caixa de entrada e o spam).'],
  [/user already registered|already been registered/i, 'Este e-mail já está cadastrado no sistema.'],
  [/password should be at least/i,
    `A senha deve ter pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.`],
  [/for security purposes|rate limit|too many requests/i,
    'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.'],
  [/token has expired or is invalid|otp.*(expired|invalid)/i, 'Código inválido ou expirado.'],
  [/jwt expired|refresh token/i, 'Sua sessão expirou. Entre novamente.'],
];

export function toFriendlyError(err: unknown): Error {
  const message =
    (err as { message?: string })?.message ?? (typeof err === 'string' ? err : 'Erro inesperado.');
  for (const [pattern, friendly] of ERROR_TRANSLATIONS) {
    if (pattern.test(message)) return new Error(friendly);
  }
  return new Error(message);
}

function unwrap<R extends { data: unknown; error: unknown }>(result: R): R['data'] {
  if (result.error) throw toFriendlyError(result.error);
  return result.data;
}

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function readSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return url && anonKey ? { url, anonKey } : null;
}

export function createSupabaseClient(config: SupabaseConfig): SupabaseClient {
  const client = createClient(config.url, config.anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

  // Recomendação do Supabase para React Native: só renovar o token com o app em primeiro plano.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') client.auth.startAutoRefresh();
    else client.auth.stopAutoRefresh();
  });

  return client;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  role: UserProfile['role'];
  org_id: string;
  organizations: { name: string } | null;
}

async function fetchProfile(client: SupabaseClient, userId: string): Promise<UserProfile> {
  const row = unwrap(
    await client
      .from('profiles')
      .select('id, name, email, role, org_id, organizations(name)')
      .eq('id', userId)
      .single()
  ) as unknown as ProfileRow;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    ongId: row.org_id,
    ongName: row.organizations?.name ?? 'ONG',
  };
}

export function createSupabaseAuth(client: SupabaseClient): AuthBackend {
  return {
    mode: 'supabase',
    supportsPasswordReset: true,

    async restoreSession() {
      const { data } = await client.auth.getSession();
      if (!data.session) return null;
      try {
        return await fetchProfile(client, data.session.user.id);
      } catch {
        return null; // sem rede: volta para o login
      }
    },

    async signIn(email, password) {
      const validation = validateLoginForm(email, password);
      if (!validation.isValid) {
        throw new Error(validation.errors.email || validation.errors.password);
      }
      const data = unwrap(
        await client.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
      );
      return fetchProfile(client, data.user!.id);
    },

    async signUp({ name, email, password, orgId }) {
      const validation = validateRegisterForm(name, email, password);
      if (!validation.isValid) {
        const { errors } = validation;
        throw new Error(errors.name || errors.email || errors.password);
      }
      const data = unwrap(
        await client.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { name: name.trim(), org_id: orgId } },
        })
      );
      // Com confirmação de e-mail ligada no projeto, ainda não há sessão.
      if (!data.session || !data.user) {
        return { user: null, needsEmailConfirmation: true };
      }
      return { user: await fetchProfile(client, data.user.id), needsEmailConfirmation: false };
    },

    async signOut() {
      await client.auth.signOut();
    },

    async listOrganizations() {
      return unwrap(await client.from('organizations').select('id, name').order('name')) ?? [];
    },

    async requestPasswordReset(email) {
      const { email: emailError } = validateLoginForm(email, 'xxxx').errors;
      if (emailError) throw new Error(emailError);
      unwrap(await client.auth.resetPasswordForEmail(email.trim().toLowerCase()));
    },

    async confirmPasswordReset(email, code, newPassword) {
      if (newPassword.trim().length < MIN_REGISTER_PASSWORD_LENGTH) {
        throw new Error(`A senha deve ter pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.`);
      }
      const data = unwrap(
        await client.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: code.trim(),
          type: 'recovery',
        })
      );
      unwrap(await client.auth.updateUser({ password: newPassword }));
      return fetchProfile(client, data.user!.id);
    },
  };
}

// ---------------------------------------------------------------------------
// Estoque
// ---------------------------------------------------------------------------

/** Quantas movimentações recentes trazer do servidor. */
const MOVEMENTS_PAGE = 200;

interface RpcOperation {
  item: ItemRow;
  movement: MovementRow;
}

interface RpcUndo {
  item: ItemRow | null;
  item_id: string;
  item_deleted: boolean;
  movement: MovementRow;
}

export function createSupabaseInventory(client: SupabaseClient): InventoryBackend {
  return {
    mode: 'supabase',

    async load() {
      const [items, movements] = await Promise.all([
        client.from('items').select('*').order('created_at', { ascending: false }),
        client
          .from('movements')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(MOVEMENTS_PAGE),
      ]);
      return {
        items: (unwrap(items) as ItemRow[]).map(itemFromRow),
        movements: (unwrap(movements) as MovementRow[]).map(movementFromRow),
      };
    },

    async registerEntry(_user, data) {
      const result = unwrap(
        await client.rpc('register_entry', {
          p_name: data.name,
          p_category: data.category,
          p_quantity: data.quantity,
          p_unit: data.unit,
          p_expiration_date: data.isNonPerishable ? null : data.expirationDate ?? null,
          p_is_non_perishable: Boolean(data.isNonPerishable),
          p_location: data.location ?? null,
          p_source: data.source ?? null,
        })
      ) as RpcOperation;
      return { item: itemFromRow(result.item), movement: movementFromRow(result.movement) };
    },

    async registerExit(_user, data) {
      const result = unwrap(
        await client.rpc('register_exit', {
          p_item_id: data.itemId,
          p_quantity: data.quantity,
          p_reason: data.reason,
          p_beneficiary: data.beneficiary ?? null,
        })
      ) as RpcOperation;
      return { item: itemFromRow(result.item), movement: movementFromRow(result.movement) };
    },

    async undo(_user, movementId) {
      const result = unwrap(
        await client.rpc('undo_movement', { p_movement_id: movementId })
      ) as RpcUndo;
      return {
        item: result.item ? itemFromRow(result.item) : null,
        itemId: result.item_id,
        itemDeleted: result.item_deleted,
        movement: movementFromRow(result.movement),
      };
    },

    subscribe(user, onRemoteChange) {
      const filter = `org_id=eq.${user.ongId}`;
      const channel = client
        .channel(`estoque-${user.ongId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter }, onRemoteChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'movements', filter }, onRemoteChange)
        .subscribe();
      return () => {
        client.removeChannel(channel);
      };
    },
  };
}

export function createSupabaseBackend(config: SupabaseConfig): Backend {
  const client = createSupabaseClient(config);
  return {
    mode: 'supabase',
    auth: createSupabaseAuth(client),
    inventory: createSupabaseInventory(client),
  };
}
