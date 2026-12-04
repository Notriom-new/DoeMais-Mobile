import {
  cleanOrganizationForm,
  generateInviteCode,
  isValidCnpj,
  isValidInviteCodeFormat,
  maskCep,
  maskCnpj,
  maskPhoneBR,
  normalizeInviteCode,
  OrganizationForm,
  validateOrganizationForm,
} from './organization';

describe('CNPJ', () => {
  it.each(['11.222.333/0001-81', '11222333000181', '12.ABC.345/01DE-35', '12abc34501de35'])(
    'aceita %s',
    (cnpj) => expect(isValidCnpj(cnpj)).toBe(true)
  );

  it.each([
    ['dígito verificador errado', '11.222.333/0001-82'],
    ['alfanumérico com DV errado', '12.ABC.345/01DE-36'],
    ['letra no dígito verificador', '12.ABC.345/01DE-3A'],
    ['tamanho errado', '11.222.333/0001'],
    ['todos iguais', '00.000.000/0000-00'],
    ['vazio', ''],
  ])('recusa %s', (_desc, cnpj) => expect(isValidCnpj(cnpj)).toBe(false));

  it('aplica a máscara enquanto digita, inclusive com letras', () => {
    expect(maskCnpj('1122')).toBe('11.22');
    expect(maskCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(maskCnpj('12abc34501de35xyz')).toBe('12.ABC.345/01DE-35');
  });
});

describe('máscaras de contato', () => {
  it('formata celular e fixo', () => {
    expect(maskPhoneBR('47999998888')).toBe('(47) 99999-8888');
    expect(maskPhoneBR('4733334444')).toBe('(47) 3333-4444');
    expect(maskPhoneBR('47')).toBe('(47');
  });

  it('formata CEP', () => {
    expect(maskCep('88301000')).toBe('88301-000');
  });
});

describe('validateOrganizationForm', () => {
  const valid: OrganizationForm = {
    cnpj: '11.222.333/0001-81',
    name: 'Abrigo Bom Samaritano',
    legalName: 'Associação Bom Samaritano de Itajaí',
    phone: '(47) 99999-8888',
    email: 'contato@bomsamaritano.org',
    cep: '88301-000',
    city: 'Itajaí',
    state: 'sc',
  };

  it('aceita uma ONG válida', () => {
    expect(validateOrganizationForm(valid)).toEqual({ isValid: true, errors: {} });
  });

  it('aponta cada campo com problema', () => {
    const { errors } = validateOrganizationForm({
      cnpj: '11.222.333/0001-00',
      name: 'A',
      legalName: '',
      phone: '9999',
      email: 'sem-arroba',
      cep: '123',
      city: '',
      state: 'XX',
    });
    expect(Object.keys(errors).sort()).toEqual(
      ['cep', 'city', 'cnpj', 'email', 'legalName', 'name', 'phone', 'state'].sort()
    );
    expect(errors.cnpj).toMatch(/inválido/);
  });

  it('limpa os dados para gravar', () => {
    expect(cleanOrganizationForm({ ...valid, email: '  ', address: ' Rua A, 10 ' })).toEqual({
      cnpj: '11222333000181',
      name: 'Abrigo Bom Samaritano',
      legalName: 'Associação Bom Samaritano de Itajaí',
      phone: '47999998888',
      email: undefined,
      cep: '88301000',
      city: 'Itajaí',
      state: 'SC',
      address: 'Rua A, 10',
    });
  });
});

describe('código de convite', () => {
  it('gera 6 caracteres sem letras ambíguas', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    }
  });

  it('normaliza o que o voluntário digita', () => {
    expect(normalizeInviteCode(' ab-3 x9k ')).toBe('AB3X9K');
    expect(isValidInviteCodeFormat('ab3x9k')).toBe(true);
    expect(isValidInviteCodeFormat('ab3')).toBe(false);
  });
});
