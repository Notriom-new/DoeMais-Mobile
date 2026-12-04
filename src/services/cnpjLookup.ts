/**
 * Consulta pública de CNPJ (BrasilAPI, dados da Receita Federal) para preencher o
 * cadastro da ONG. É só uma ajuda: se falhar, o usuário digita os dados.
 */
import { isNumericCnpj, normalizeCnpj } from '../domain/organization';

export interface CnpjLookupResult {
  legalName: string;
  name: string;
  phone?: string;
  email?: string;
  cep?: string;
  city?: string;
  state?: string;
  address?: string;
  /** Situação cadastral na Receita (ex.: "ATIVA", "BAIXADA"). */
  situation?: string;
  active: boolean;
}

interface BrasilApiCnpj {
  razao_social?: string;
  nome_fantasia?: string | null;
  ddd_telefone_1?: string | null;
  email?: string | null;
  cep?: string | null;
  municipio?: string | null;
  uf?: string | null;
  descricao_tipo_de_logradouro?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  descricao_situacao_cadastral?: string | null;
}

const TIMEOUT_MS = 8000;

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : undefined);

export function mapBrasilApi(data: BrasilApiCnpj): CnpjLookupResult {
  const legalName = clean(data.razao_social) ?? '';
  const street = [clean(data.descricao_tipo_de_logradouro), clean(data.logradouro)]
    .filter(Boolean)
    .join(' ');
  const address = street
    ? [
        [street, clean(data.numero)].filter(Boolean).join(', '),
        clean(data.complemento),
        clean(data.bairro),
      ]
        .filter(Boolean)
        .join(' — ')
    : undefined;
  const situation = clean(data.descricao_situacao_cadastral)?.toUpperCase();

  return {
    legalName: titleCase(legalName),
    name: titleCase(clean(data.nome_fantasia) ?? legalName),
    phone: clean(data.ddd_telefone_1)?.replace(/\D/g, ''),
    email: clean(data.email)?.toLowerCase(),
    cep: clean(data.cep)?.replace(/\D/g, ''),
    city: data.municipio ? titleCase(data.municipio) : undefined,
    state: clean(data.uf)?.toUpperCase(),
    address: address ? titleCase(address) : undefined,
    situation,
    active: situation === undefined || situation === 'ATIVA',
  };
}

export type CnpjLookup = (cnpj: string) => Promise<CnpjLookupResult | null>;

/** Retorna null se o CNPJ não existir na base pública. Lança erro se a consulta falhar. */
export const lookupCnpj: CnpjLookup = async (cnpj) => {
  const digits = normalizeCnpj(cnpj);
  if (!isNumericCnpj(digits)) {
    throw new Error('A consulta automática ainda não cobre CNPJ com letras. Preencha os dados.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return mapBrasilApi((await res.json()) as BrasilApiCnpj);
  } catch (err) {
    if ((err as Error).message?.startsWith('A consulta')) throw err;
    throw new Error('Não foi possível consultar o CNPJ agora. Preencha os dados manualmente.');
  } finally {
    clearTimeout(timer);
  }
};
