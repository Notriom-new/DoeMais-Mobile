/**
 * Regras de cadastro de ONG: CNPJ (numérico e alfanumérico), contato, endereço
 * e código de convite para voluntários.
 */

// ---------------------------------------------------------------------------
// CNPJ
// ---------------------------------------------------------------------------

/**
 * Desde julho/2026 a Receita emite CNPJ alfanumérico: 12 posições com letras ou
 * números + 2 dígitos verificadores numéricos. O cálculo é o mesmo módulo 11,
 * usando (código ASCII − 48) de cada caractere — para números, o próprio dígito.
 * Ex.: 11.222.333/0001-81 e 12.ABC.345/01DE-35 são válidos.
 */
const DV_WEIGHTS_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const DV_WEIGHTS_2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

/** Remove pontuação e converte para maiúsculas. */
export function normalizeCnpj(value: string): string {
  return (value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

function checkDigit(base: string): number {
  const weights = base.length === 12 ? DV_WEIGHTS_1 : DV_WEIGHTS_2;
  const sum = [...base].reduce((acc, ch, i) => acc + (ch.charCodeAt(0) - 48) * weights[i], 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

export function isValidCnpj(value: string): boolean {
  const cnpj = normalizeCnpj(value);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false; // 00.000.000/0000-00 etc.
  const base = cnpj.slice(0, 12);
  const d1 = checkDigit(base);
  const d2 = checkDigit(base + d1);
  return cnpj === `${base}${d1}${d2}`;
}

/** Máscara progressiva XX.XXX.XXX/XXXX-XX enquanto o usuário digita. */
export function maskCnpj(value: string): string {
  const v = normalizeCnpj(value).slice(0, 14);
  const parts = [v.slice(0, 2), v.slice(2, 5), v.slice(5, 8), v.slice(8, 12), v.slice(12, 14)];
  let out = parts[0];
  if (parts[1]) out += `.${parts[1]}`;
  if (parts[2]) out += `.${parts[2]}`;
  if (parts[3]) out += `/${parts[3]}`;
  if (parts[4]) out += `-${parts[4]}`;
  return out;
}

/** CNPJ só com números: consulta pública (BrasilAPI) ainda não cobre o alfanumérico. */
export function isNumericCnpj(value: string): boolean {
  return /^\d{14}$/.test(normalizeCnpj(value));
}

// ---------------------------------------------------------------------------
// Telefone, CEP e UF
// ---------------------------------------------------------------------------

export function maskPhoneBR(value: string): string {
  const d = (value || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function maskCep(value: string): string {
  const d = (value || '').replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

// ---------------------------------------------------------------------------
// Formulário da ONG
// ---------------------------------------------------------------------------

export interface OrganizationForm {
  cnpj: string;
  /** Nome fantasia (exibido no app). */
  name: string;
  /** Razão social. */
  legalName: string;
  phone: string;
  email?: string;
  cep?: string;
  city: string;
  state: string;
  address?: string;
}

export type OrganizationFormErrors = Partial<Record<keyof OrganizationForm, string>>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateOrganizationForm(form: OrganizationForm): {
  isValid: boolean;
  errors: OrganizationFormErrors;
} {
  const errors: OrganizationFormErrors = {};
  const cnpj = normalizeCnpj(form.cnpj);

  if (!cnpj) errors.cnpj = 'CNPJ é obrigatório.';
  else if (cnpj.length !== 14) errors.cnpj = 'O CNPJ tem 14 caracteres.';
  else if (!isValidCnpj(cnpj)) errors.cnpj = 'CNPJ inválido. Confira os dígitos.';

  if (form.name.trim().length < 3) errors.name = 'Informe o nome da ONG (mínimo 3 letras).';
  if (form.legalName.trim().length < 3) errors.legalName = 'Informe a razão social.';

  const phoneDigits = form.phone.replace(/\D/g, '');
  if (phoneDigits.length < 10) errors.phone = 'Telefone com DDD (10 ou 11 dígitos).';

  if (form.email?.trim() && !EMAIL_REGEX.test(form.email.trim())) {
    errors.email = 'Informe um e-mail válido.';
  }

  const cepDigits = (form.cep ?? '').replace(/\D/g, '');
  if (cepDigits && cepDigits.length !== 8) errors.cep = 'O CEP tem 8 dígitos.';

  if (form.city.trim().length < 2) errors.city = 'Informe a cidade.';
  if (!(UFS as readonly string[]).includes(form.state.trim().toUpperCase())) {
    errors.state = 'UF inválida.';
  }

  return { isValid: Object.keys(errors).length === 0, errors };
}

/** Dados limpos para gravar (CNPJ sem pontuação, UF maiúscula, opcionais vazios removidos). */
export function cleanOrganizationForm(form: OrganizationForm): OrganizationForm {
  const opt = (v?: string) => (v && v.trim() ? v.trim() : undefined);
  return {
    cnpj: normalizeCnpj(form.cnpj),
    name: form.name.trim(),
    legalName: form.legalName.trim(),
    phone: form.phone.replace(/\D/g, ''),
    email: opt(form.email)?.toLowerCase(),
    cep: opt(form.cep)?.replace(/\D/g, ''),
    city: form.city.trim(),
    state: form.state.trim().toUpperCase(),
    address: opt(form.address),
  };
}

// ---------------------------------------------------------------------------
// Código de convite
// ---------------------------------------------------------------------------

/** Sem 0/O e 1/I/L, que se confundem quando ditados ou escritos à mão. */
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;

export function generateInviteCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_ALPHABET[Math.floor(random() * INVITE_ALPHABET.length)];
  }
  return code;
}

export function normalizeInviteCode(value: string): string {
  return (value || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, INVITE_CODE_LENGTH);
}

export function isValidInviteCodeFormat(value: string): boolean {
  return normalizeInviteCode(value).length === INVITE_CODE_LENGTH;
}
