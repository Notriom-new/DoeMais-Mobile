import { lookupCnpj, mapBrasilApi } from './cnpjLookup';

describe('consulta de CNPJ', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('converte a resposta da BrasilAPI para o formulário', () => {
    expect(
      mapBrasilApi({
        razao_social: 'ASSOCIACAO BOM SAMARITANO DE ITAJAI',
        nome_fantasia: '',
        ddd_telefone_1: '4733334444',
        email: 'CONTATO@ABRIGO.ORG',
        cep: '88301-000',
        municipio: 'ITAJAI',
        uf: 'sc',
        descricao_tipo_de_logradouro: 'RUA',
        logradouro: 'HERCILIO LUZ',
        numero: '100',
        bairro: 'CENTRO',
        descricao_situacao_cadastral: 'ATIVA',
      })
    ).toEqual({
      legalName: 'Associacao Bom Samaritano De Itajai',
      name: 'Associacao Bom Samaritano De Itajai',
      phone: '4733334444',
      email: 'contato@abrigo.org',
      cep: '88301000',
      city: 'Itajai',
      state: 'SC',
      address: 'Rua Hercilio Luz, 100 — Centro',
      situation: 'ATIVA',
      active: true,
    });
    expect(mapBrasilApi({ razao_social: 'X', descricao_situacao_cadastral: 'BAIXADA' }).active).toBe(false);
  });

  it('retorna null para CNPJ inexistente e erro amigável quando a consulta falha', async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 404, ok: false }) as unknown as typeof fetch;
    expect(await lookupCnpj('11.222.333/0001-81')).toBeNull();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://brasilapi.com.br/api/cnpj/v1/11222333000181',
      expect.anything()
    );

    global.fetch = jest.fn().mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;
    await expect(lookupCnpj('11222333000181')).rejects.toThrow('Não foi possível consultar o CNPJ');
  });

  it('não consulta CNPJ alfanumérico (ainda sem base pública)', async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    await expect(lookupCnpj('12.ABC.345/01DE-35')).rejects.toThrow('CNPJ com letras');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
