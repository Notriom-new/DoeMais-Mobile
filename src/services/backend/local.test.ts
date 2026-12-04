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
    expect(updated.image).toBe(photo);
    expect((await inventory.load(demo)).items[0].image).toBe(photo);
    expect((await inventory.setItemImage(demo, demoItems[0].id, null)).image).toBeUndefined();
  });
});
