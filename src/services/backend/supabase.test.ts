import { SupabaseClient } from '@supabase/supabase-js';
import {
  createSupabaseAuth,
  createSupabaseInventory,
  ItemRow,
  itemFromRow,
  MovementRow,
  movementFromRow,
  toFriendlyError,
} from './supabase';

jest.mock('react-native-url-polyfill/auto', () => ({}));

const itemRow: ItemRow = {
  id: 'i1',
  name: 'Arroz',
  category: 'Alimentos',
  quantity: 10,
  unit: 'Unidades',
  expiration_date: null,
  is_non_perishable: true,
  location: 'Prateleira A',
  source: null,
  notes: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const movementRow: MovementRow = {
  id: 'm1',
  item_id: 'i1',
  item_name: 'Arroz',
  type: 'EXIT',
  quantity: 2,
  unit: 'Unidades',
  reason: 'direta',
  beneficiary: 'Família Lima',
  volunteer_id: 'u1',
  volunteer_name: 'Ana',
  created_item: false,
  reverts_movement_id: null,
  reverted_at: null,
  created_at: '2026-12-01T10:05:00Z',
};

const profileRow = {
  id: 'u1',
  name: 'Ana',
  email: 'ana@ong.org',
  role: 'VOLUNTEER',
  org_id: 'org1',
  organizations: { name: 'ONG Esperança Viva' },
};

/** Cliente falso: só o que o app usa, com respostas configuráveis. */
function fakeClient(overrides: Record<string, unknown> = {}) {
  const query = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: profileRow, error: null }),
  };
  const client = {
    from: jest.fn(() => query),
    rpc: jest.fn(),
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      signInWithPassword: jest
        .fn()
        .mockResolvedValue({ data: { user: { id: 'u1' }, session: {} }, error: null }),
      signUp: jest.fn(),
      signOut: jest.fn(),
      resetPasswordForEmail: jest.fn().mockResolvedValue({ data: {}, error: null }),
      verifyOtp: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }),
      updateUser: jest.fn().mockResolvedValue({ data: {}, error: null }),
    },
    ...overrides,
  };
  return { client: client as unknown as SupabaseClient, raw: client, query };
}

describe('Supabase — mapeamento de linhas', () => {
  it('converte item, trocando null por undefined', () => {
    expect(itemFromRow(itemRow)).toEqual({
      id: 'i1',
      name: 'Arroz',
      category: 'Alimentos',
      quantity: 10,
      unit: 'Unidades',
      expirationDate: undefined,
      isNonPerishable: true,
      location: 'Prateleira A',
      source: undefined,
      notes: undefined,
      createdAt: itemRow.created_at,
      updatedAt: itemRow.updated_at,
    });
  });

  it('converte movimentação com autor e dados de estorno', () => {
    const m = movementFromRow({ ...movementRow, reverted_at: '2026-12-01T10:06:00Z' });
    expect(m).toEqual(
      expect.objectContaining({
        itemId: 'i1',
        volunteer: 'Ana',
        volunteerId: 'u1',
        revertedAt: '2026-12-01T10:06:00Z',
        timestamp: movementRow.created_at,
      })
    );
    expect(movementFromRow({ ...movementRow, item_id: null }).itemId).toBe('');
  });
});

describe('toFriendlyError', () => {
  it.each([
    ['Invalid login credentials', 'Credenciais inválidas. Verifique seu e-mail e senha.'],
    ['Email not confirmed', /Confirme seu e-mail/],
    ['User already registered', 'Este e-mail já está cadastrado no sistema.'],
    ['TypeError: Network request failed', /Sem conexão/],
    ['Token has expired or is invalid', 'Código inválido ou expirado.'],
  ])('traduz "%s"', (raw, expected) => {
    expect(toFriendlyError({ message: raw }).message).toMatch(expected);
  });

  it('repassa mensagens do banco (ex.: regras das funções) sem alterar', () => {
    expect(toFriendlyError({ message: 'Saldo insuficiente.' }).message).toBe('Saldo insuficiente.');
  });
});

describe('Supabase — autenticação', () => {
  it('entra normalizando o e-mail e carrega o perfil com a ONG', async () => {
    const { client, raw } = fakeClient();
    const user = await createSupabaseAuth(client).signIn('  Ana@ONG.org ', 'segredo1');

    expect(raw.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'ana@ong.org',
      password: 'segredo1',
    });
    expect(user).toEqual({
      id: 'u1',
      name: 'Ana',
      email: 'ana@ong.org',
      role: 'VOLUNTEER',
      ongId: 'org1',
      ongName: 'ONG Esperança Viva',
    });
  });

  it('valida o formulário antes de chamar o servidor', async () => {
    const { client, raw } = fakeClient();
    await expect(createSupabaseAuth(client).signIn('', 'x')).rejects.toThrow('E-mail é obrigatório.');
    expect(raw.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('traduz o erro de credenciais do servidor', async () => {
    const { client, raw } = fakeClient();
    raw.auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });
    await expect(createSupabaseAuth(client).signIn('ana@ong.org', 'errada')).rejects.toThrow(
      'Credenciais inválidas'
    );
  });

  it('cadastro com confirmação de e-mail ativa não abre sessão', async () => {
    const { client, raw } = fakeClient();
    raw.auth.signUp.mockResolvedValue({ data: { user: { id: 'u2' }, session: null }, error: null });

    const result = await createSupabaseAuth(client).signUp({
      name: ' Maria ',
      email: 'maria@ong.org',
      password: 'segredo1',
      orgId: 'org1',
    });

    expect(result).toEqual({ user: null, needsEmailConfirmation: true });
    expect(raw.auth.signUp).toHaveBeenCalledWith({
      email: 'maria@ong.org',
      password: 'segredo1',
      options: { data: { name: 'Maria', org_id: 'org1' } },
    });
  });

  it('redefine a senha com o código recebido por e-mail', async () => {
    const { client, raw } = fakeClient();
    await createSupabaseAuth(client).confirmPasswordReset('ana@ong.org', ' 123456 ', 'novaSenha1');

    expect(raw.auth.verifyOtp).toHaveBeenCalledWith({
      email: 'ana@ong.org',
      token: '123456',
      type: 'recovery',
    });
    expect(raw.auth.updateUser).toHaveBeenCalledWith({ password: 'novaSenha1' });
  });
});

describe('Supabase — estoque via funções do banco', () => {
  const user = {
    id: 'u1',
    name: 'Ana',
    email: 'ana@ong.org',
    role: 'VOLUNTEER' as const,
    ongId: 'org1',
    ongName: 'ONG',
  };

  it('registra saída chamando register_exit', async () => {
    const { client, raw } = fakeClient();
    raw.rpc.mockResolvedValue({
      data: { item: { ...itemRow, quantity: 8 }, movement: movementRow },
      error: null,
    });

    const result = await createSupabaseInventory(client).registerExit(user, {
      itemId: 'i1',
      quantity: 2,
      reason: 'direta',
      beneficiary: 'Família Lima',
    });

    expect(raw.rpc).toHaveBeenCalledWith('register_exit', {
      p_item_id: 'i1',
      p_quantity: 2,
      p_reason: 'direta',
      p_beneficiary: 'Família Lima',
    });
    expect(result.item.quantity).toBe(8);
    expect(result.movement.id).toBe('m1');
  });

  it('não envia validade para itens não perecíveis', async () => {
    const { client, raw } = fakeClient();
    raw.rpc.mockResolvedValue({ data: { item: itemRow, movement: movementRow }, error: null });

    await createSupabaseInventory(client).registerEntry(user, {
      name: 'Arroz',
      category: 'Alimentos',
      quantity: 3,
      unit: 'Unidades',
      expirationDate: '2027-01-01',
      isNonPerishable: true,
    });

    expect(raw.rpc).toHaveBeenCalledWith(
      'register_entry',
      expect.objectContaining({ p_expiration_date: null, p_is_non_perishable: true })
    );
  });

  it('desfaz chamando undo_movement e repassa a remoção do item', async () => {
    const { client, raw } = fakeClient();
    raw.rpc.mockResolvedValue({
      data: { item: null, item_id: 'i1', item_deleted: true, movement: movementRow },
      error: null,
    });

    const result = await createSupabaseInventory(client).undo(user, 'm0');

    expect(raw.rpc).toHaveBeenCalledWith('undo_movement', { p_movement_id: 'm0' });
    expect(result).toEqual(expect.objectContaining({ item: null, itemId: 'i1', itemDeleted: true }));
  });

  it('propaga as regras do banco como erro legível', async () => {
    const { client, raw } = fakeClient();
    raw.rpc.mockResolvedValue({ data: null, error: { message: 'Saldo insuficiente.' } });

    await expect(
      createSupabaseInventory(client).registerExit(user, { itemId: 'i1', quantity: 99, reason: 'descarte' })
    ).rejects.toThrow('Saldo insuficiente.');
  });
});
