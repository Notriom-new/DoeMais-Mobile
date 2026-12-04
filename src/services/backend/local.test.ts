import AsyncStorage from '@react-native-async-storage/async-storage';
import { __resetAuthCacheForTests } from '../../domain/auth';
import { createLocalAuth, createLocalInventory } from './local';
import { OrganizationSignUpInput } from './types';

const newOrg = (overrides: Partial<OrganizationSignUpInput['organization']> = {}): OrganizationSignUpInput => ({
  organization: {
    cnpj: '12.ABC.345/01DE-35',
    name: 'Abrigo Bom Samaritano',
    legalName: 'Associação Bom Samaritano',
    phone: '(47) 99999-8888',
    city: 'Itajaí',
    state: 'SC',
    ...overrides,
  },
  responsible: { name: 'Maria Oliveira', email: 'maria@abrigo.org', password: 'segredo123' },
});

describe('backend local: ONGs e convites', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    __resetAuthCacheForTests();
  });

  it('ONG demo responde ao convite ESPV26 e tem o CNPJ ocupado', async () => {
    const auth = createLocalAuth();
    expect(await auth.findOrganizationByInvite('espv-26')).toEqual(
      expect.objectContaining({ id: 'ong-1' })
    );
    expect(await auth.findOrganizationByInvite('ZZZZZZ')).toBeNull();
    expect(await auth.isCnpjAvailable('11.222.333/0001-81')).toBe(false);
    expect(await auth.isCnpjAvailable('12.ABC.345/01DE-35')).toBe(true);
  });

  it('cadastra ONG: responsável vira coordenação, ONG fica em verificação e com convite próprio', async () => {
    const auth = createLocalAuth();
    const { user } = await auth.signUpOrganization(newOrg());

    expect(user).toEqual(expect.objectContaining({ role: 'COORDINATOR', ongName: 'Abrigo Bom Samaritano' }));
    const org = await auth.getOrganization(user!);
    expect(org).toEqual(
      expect.objectContaining({ cnpj: '12ABC34501DE35', phone: '47999998888', verified: false })
    );
    expect(org.inviteCode).toMatch(/^[A-Z2-9]{6}$/);
    expect(org.inviteCode).not.toBe('ESPV26');

    // voluntário entra pelo convite da ONG nova
    const joined = await createLocalAuth().signUp({
      name: 'João',
      email: 'joao@gmail.com',
      password: 'segredo123',
      inviteCode: org.inviteCode!,
    });
    expect(joined.user).toEqual(expect.objectContaining({ ongId: org.id, role: 'VOLUNTEER' }));
  });

  it('recusa CNPJ repetido, CNPJ inválido e e-mail já usado sem criar a ONG', async () => {
    const auth = createLocalAuth();
    await expect(auth.signUpOrganization(newOrg({ cnpj: '11222333000181' }))).rejects.toThrow(
      'Já existe uma ONG cadastrada com este CNPJ.'
    );
    await expect(auth.signUpOrganization(newOrg({ cnpj: '11222333000182' }))).rejects.toThrow(
      'CNPJ inválido'
    );
    await expect(
      auth.signUpOrganization({
        ...newOrg(),
        responsible: { name: 'Helena', email: 'coordenador@esperancaviva.org', password: 'segredo123' },
      })
    ).rejects.toThrow('já está cadastrado');
    expect(await auth.isCnpjAvailable('12ABC34501DE35')).toBe(true);
  });

  it('só a coordenação gera um novo convite, e o antigo deixa de valer', async () => {
    const auth = createLocalAuth();
    const coordinator = await auth.signIn('coordenador@esperancaviva.org', 'doemais2026');
    const code = await auth.regenerateInviteCode(coordinator);

    expect(code).not.toBe('ESPV26');
    expect(await auth.findOrganizationByInvite('ESPV26')).toBeNull();
    expect(await auth.findOrganizationByInvite(code)).toEqual(expect.objectContaining({ id: 'ong-1' }));

    await expect(
      auth.regenerateInviteCode({ ...coordinator, role: 'VOLUNTEER' })
    ).rejects.toThrow('Só a coordenação');
  });

  it('cada ONG tem seu estoque: a nova começa vazia e a demo com exemplos ilustrados', async () => {
    const auth = createLocalAuth();
    const inventory = createLocalInventory();
    const { user } = await auth.signUpOrganization(newOrg());
    const demo = await auth.signIn('coordenador@esperancaviva.org', 'doemais2026');

    expect((await inventory.load(user!)).items).toEqual([]);
    const demoItems = (await inventory.load(demo)).items;
    expect(demoItems.length).toBeGreaterThan(0);
    expect(demoItems.every((it) => it.image?.startsWith('demo:'))).toBe(true);

    const photo = 'data:image/jpeg;base64,AAAA';
    const updated = await inventory.setItemImage(demo, demoItems[0].id, photo);
    // A foto vira arquivo; o estoque guarda só o caminho.
    expect(updated.image).toMatch(/^file:\/\/\/docs\/item-photos\/.+\.jpg$/);
    expect(files.get(updated.image!)).toBe('AAAA');
    expect((await inventory.load(demo)).items[0].image).toBe(updated.image);
    expect((await inventory.setItemImage(demo, demoItems[0].id, null)).image).toBeUndefined();
    expect(files.has(updated.image!)).toBe(false); // arquivo antigo apagado
  });
});

// Arquivos em memória criados pelo mock de expo-file-system (jest.setup.js).
const files: Map<string, string> = (global as any).__mockFiles;

const demoUser = {
  id: 'usr-1',
  name: 'Helena Santos',
  email: 'coordenador@esperancaviva.org',
  role: 'COORDINATOR' as const,
  ongId: 'ong-1',
  ongName: 'ONG Esperança Viva',
};

const entry = (overrides = {}) => ({
  name: 'Feijão Preto',
  category: 'Alimentos' as const,
  quantity: 5,
  unit: 'Unidades' as const,
  isNonPerishable: true,
  ...overrides,
});

describe('backend local: integridade dos dados', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    __resetAuthCacheForTests();
    files.clear();
  });

  it('falha ao ler o estoque não recria o exemplo por cima dos dados salvos', async () => {
    const inventory = createLocalInventory();
    await inventory.registerEntry(demoUser, entry());
    const before = await AsyncStorage.getItem('@doemais/inventory/v1');

    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('Row too big'));
    await expect(createLocalInventory().load(demoUser)).rejects.toThrow(
      'Não foi possível ler os dados salvos'
    );
    expect(await AsyncStorage.getItem('@doemais/inventory/v1')).toBe(before);
  });

  it('JSON corrompido também é erro, não "primeiro uso"', async () => {
    await AsyncStorage.setItem('@doemais/inventory/v1', '{quebrado');
    await expect(createLocalInventory().load(demoUser)).rejects.toThrow('Nada foi apagado');
    expect(await AsyncStorage.getItem('@doemais/inventory/v1')).toBe('{quebrado');
  });

  it('falha ao ler as contas não apaga os cadastros', async () => {
    const auth = createLocalAuth();
    await auth.signUp({ name: 'João', email: 'joao@gmail.com', password: 'segredo123', inviteCode: 'ESPV26' });
    __resetAuthCacheForTests();

    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('I/O'));
    await expect(auth.signIn('joao@gmail.com', 'segredo123')).rejects.toThrow('Nada foi apagado');

    await expect(auth.signIn('joao@gmail.com', 'segredo123')).resolves.toEqual(
      expect.objectContaining({ email: 'joao@gmail.com' })
    );
  });

  it('falha ao gravar rejeita a operação e não altera o saldo', async () => {
    const inventory = createLocalInventory();
    const items = (await inventory.load(demoUser)).items;
    const arroz = items.find((it) => it.id === 'item-1')!;

    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    await expect(
      inventory.registerExit(demoUser, { itemId: 'item-1', quantity: 5, reason: 'descarte' })
    ).rejects.toThrow('A operação não foi registrada');

    const after = await inventory.load(demoUser);
    expect(after.items.find((it) => it.id === 'item-1')!.quantity).toBe(arroz.quantity);
    expect(after.movements).toHaveLength(0);
  });

  it('operações simultâneas não se sobrescrevem', async () => {
    const inventory = createLocalInventory();
    await inventory.load(demoUser);

    await Promise.all([
      inventory.registerEntry(demoUser, entry()),
      inventory.registerEntry(demoUser, entry()),
      inventory.registerExit(demoUser, { itemId: 'item-1', quantity: 1, reason: 'descarte' }),
      inventory.registerExit(demoUser, { itemId: 'item-1', quantity: 1, reason: 'descarte' }),
    ]);

    const { items, movements } = await inventory.load(demoUser);
    expect(items.find((it) => it.name === 'Feijão Preto')!.quantity).toBe(10);
    expect(items.find((it) => it.id === 'item-1')!.quantity).toBe(143);
    expect(movements).toHaveLength(4);
  });

  it('entrada com foto salva arquivo; desfazer a entrada que criou o item apaga a foto', async () => {
    const inventory = createLocalInventory();
    const { item, movement } = await inventory.registerEntry(
      demoUser,
      entry({ image: 'data:image/jpeg;base64,FOTO' })
    );
    expect(item.image).toMatch(/^file:\/\//);
    expect(await AsyncStorage.getItem('@doemais/inventory/v1')).not.toContain('base64');

    // mesmo lote com outra foto: mantém a primeira e não deixa arquivo órfão
    await inventory.registerEntry(demoUser, entry({ image: 'data:image/jpeg;base64,OUTRA' }));
    expect([...files.values()]).toEqual(['FOTO']);

    await inventory.undo(demoUser, (await inventory.load(demoUser)).movements[0].id);
    const result = await inventory.undo(demoUser, movement.id);
    expect(result.itemDeleted).toBe(true);
    expect(files.size).toBe(0);
  });

  it('exclusão de conta: senha errada não apaga nada', async () => {
    const auth = createLocalAuth();
    const voluntario = await auth.signIn('voluntario@doemais.org', 'doemais2026');
    await expect(auth.deleteAccount(voluntario, 'errada')).rejects.toThrow('Senha incorreta.');
    await expect(auth.signIn('voluntario@doemais.org', 'doemais2026')).resolves.toBeTruthy();
  });

  it('exclusão de conta: voluntário sai, a ONG fica e o histórico perde só o nome dele', async () => {
    const auth = createLocalAuth();
    const voluntario = await auth.signIn('voluntario@doemais.org', 'doemais2026');
    const inventory = createLocalInventory();
    await inventory.registerEntry(voluntario, entry());
    await inventory.registerEntry(demoUser, entry({ name: 'Arroz' }));

    await expect(auth.deleteAccount(voluntario, 'doemais2026')).resolves.toEqual({
      orgDeleted: false,
    });

    await expect(auth.signIn('voluntario@doemais.org', 'doemais2026')).rejects.toThrow(
      'Credenciais inválidas'
    );
    expect(await auth.restoreSession()).toBeNull();
    expect(await auth.findOrganizationByInvite('ESPV26')).not.toBeNull();
    const { movements } = await createLocalInventory().load(demoUser);
    expect(movements.map((m) => m.volunteer)).toEqual(['Helena Santos', 'Conta excluída']);
    expect(movements[1].volunteerId).toBeUndefined();
  });

  it('exclusão de conta: única pessoa da coordenação com voluntários é recusada', async () => {
    const auth = createLocalAuth();
    const coordenadora = await auth.signIn('coordenador@esperancaviva.org', 'doemais2026');
    await expect(auth.deleteAccount(coordenadora, 'doemais2026')).rejects.toThrow(
      'outra pessoa precisa assumir a coordenação'
    );
    await expect(auth.signIn('coordenador@esperancaviva.org', 'doemais2026')).resolves.toBeTruthy();
  });

  it('exclusão de conta: última pessoa da ONG apaga a ONG, o estoque e as fotos', async () => {
    const auth = createLocalAuth();
    const { user } = await auth.signUpOrganization(newOrg());
    const inventory = createLocalInventory();
    await inventory.registerEntry(user!, entry({ image: 'data:image/jpeg;base64,FOTO' }));
    const org = await auth.getOrganization(user!);
    expect(files.size).toBe(1);

    await expect(auth.deleteAccount(user!, 'segredo123')).resolves.toEqual({ orgDeleted: true });

    expect(await auth.findOrganizationByInvite(org.inviteCode!)).toBeNull();
    expect(await auth.isCnpjAvailable(org.cnpj!)).toBe(true);
    expect(await AsyncStorage.getItem(`@doemais/inventory/v1:${user!.ongId}`)).toBeNull();
    expect(files.size).toBe(0);
  });

  it('estoque antigo com fotos dentro do JSON é migrado para arquivos', async () => {
    const inventory = createLocalInventory();
    await inventory.load(demoUser);
    const saved = JSON.parse((await AsyncStorage.getItem('@doemais/inventory/v1'))!);
    saved.items[0].image = 'data:image/jpeg;base64,ANTIGA';
    await AsyncStorage.setItem('@doemais/inventory/v1', JSON.stringify(saved));

    const { items } = await createLocalInventory().load(demoUser);
    expect(items[0].image).toMatch(/^file:\/\//);
    expect(files.get(items[0].image!)).toBe('ANTIGA');
    expect(await AsyncStorage.getItem('@doemais/inventory/v1')).not.toContain('base64');
  });
});
