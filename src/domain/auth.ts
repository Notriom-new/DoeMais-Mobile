import * as Crypto from 'expo-crypto';
import { AuthValidationResult, UserProfile } from '../types/auth';
import { readJSONStrict, writeJSONStrict, STORAGE_KEYS } from '../services/storage';
import { createId } from './ids';

/**
 * ATENÇÃO: esta autenticação é 100% local (MVP offline). As senhas nunca são
 * guardadas em texto puro (SHA-256 com salt por usuário), mas para produção
 * multiusuário a validação deve ir para um backend.
 */

interface StoredUser extends UserProfile {
  salt: string;
  passwordHash: string;
}

export const DEFAULT_ONG_NAME = 'ONG Esperança Viva — Unidade Central';
export const MIN_REGISTER_PASSWORD_LENGTH = 6;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_CREDENTIALS = 'Credenciais inválidas. Verifique seu e-mail e senha.';

/** Contas de demonstração (senha: doemais2026), criadas no primeiro uso. */
const DEMO_PASSWORD = 'doemais2026';
const DEMO_USERS: UserProfile[] = [
  {
    id: 'usr-1',
    name: 'Helena Santos',
    email: 'coordenador@esperancaviva.org',
    role: 'COORDINATOR',
    ongId: 'ong-1',
    ongName: DEFAULT_ONG_NAME,
  },
  {
    id: 'usr-2',
    name: 'Carlos Eduardo',
    email: 'voluntario@doemais.org',
    role: 'VOLUNTEER',
    ongId: 'ong-1',
    ongName: DEFAULT_ONG_NAME,
  },
];

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSalt(): string {
  return toHex(Crypto.getRandomBytes(16));
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);
}

function toProfile(user: StoredUser): UserProfile {
  const { salt: _salt, passwordHash: _hash, ...profile } = user;
  return profile;
}

let usersCache: StoredUser[] | null = null;

async function loadUsers(): Promise<StoredUser[]> {
  if (usersCache) return usersCache;

  // Leitura estrita: se falhar, lança erro em vez de recriar as contas de demonstração
  // por cima das contas já cadastradas.
  const stored = await readJSONStrict<StoredUser[]>(STORAGE_KEYS.users);
  if (stored && stored.length > 0) {
    usersCache = stored;
    return stored;
  }

  const seeded: StoredUser[] = [];
  for (const demo of DEMO_USERS) {
    const salt = generateSalt();
    seeded.push({ ...demo, salt, passwordHash: await hashPassword(DEMO_PASSWORD, salt) });
  }
  usersCache = seeded;
  await writeJSONStrict(STORAGE_KEYS.users, seeded);
  return seeded;
}

async function saveUsers(users: StoredUser[]): Promise<void> {
  // Grava antes de atualizar o cache: se falhar, o cadastro não "existe pela metade".
  await writeJSONStrict(STORAGE_KEYS.users, users);
  usersCache = users;
}

/** Perfis cadastrados no aparelho (sem senha). */
export async function listLocalProfiles(): Promise<UserProfile[]> {
  return (await loadUsers()).map(toProfile);
}

/** Remove uma conta local (exclusão de conta). */
export async function removeLocalUser(id: string): Promise<void> {
  const users = await loadUsers();
  await saveUsers(users.filter((u) => u.id !== id));
}

/** Apenas para testes: descarta o cache em memória. */
export function __resetAuthCacheForTests(): void {
  usersCache = null;
}

function validateEmail(email: string): string | undefined {
  if (!email) return 'E-mail é obrigatório.';
  if (!EMAIL_REGEX.test(email)) return 'Informe um e-mail válido.';
  return undefined;
}

/**
 * Validação de formulário de login (E-mail e Senha)
 */
export function validateLoginForm(email?: string, password?: string): AuthValidationResult {
  const errors: AuthValidationResult['errors'] = {};

  const emailError = validateEmail((email || '').trim());
  if (emailError) errors.email = emailError;

  const trimmedPassword = (password || '').trim();
  if (!trimmedPassword) {
    errors.password = 'Senha é obrigatória.';
  } else if (trimmedPassword.length < 4) {
    errors.password = 'A senha deve ter pelo menos 4 caracteres.';
  }

  return { isValid: Object.keys(errors).length === 0, errors };
}

export interface RegisterValidationResult {
  isValid: boolean;
  errors: {
    name?: string;
    email?: string;
    password?: string;
    general?: string;
  };
}

/**
 * Validação de formulário de cadastro de conta
 */
export function validateRegisterForm(
  name?: string,
  email?: string,
  password?: string
): RegisterValidationResult {
  const errors: RegisterValidationResult['errors'] = {};

  const trimmedName = (name || '').trim();
  if (!trimmedName) {
    errors.name = 'Nome completo é obrigatório.';
  } else if (trimmedName.length < 3) {
    errors.name = 'O nome deve ter pelo menos 3 caracteres.';
  }

  const emailError = validateEmail((email || '').trim());
  if (emailError) errors.email = emailError;

  const trimmedPassword = (password || '').trim();
  if (!trimmedPassword) {
    errors.password = 'Senha é obrigatória.';
  } else if (trimmedPassword.length < MIN_REGISTER_PASSWORD_LENGTH) {
    errors.password = `A senha deve ter pelo menos ${MIN_REGISTER_PASSWORD_LENGTH} caracteres.`;
  }

  return { isValid: Object.keys(errors).length === 0, errors };
}

/**
 * Registro de novo voluntário/usuário no aplicativo
 */
export interface RegisterOptions {
  ongId?: string;
  ongName?: string;
  role?: UserProfile['role'];
}

/** Só verifica se o e-mail já tem conta (para validar antes de criar a ONG). */
export async function isEmailRegistered(email: string): Promise<boolean> {
  const cleanEmail = email.trim().toLowerCase();
  const users = await loadUsers();
  return users.some((u) => u.email.toLowerCase() === cleanEmail);
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  { ongId = 'ong-1', ongName = DEFAULT_ONG_NAME, role = 'VOLUNTEER' }: RegisterOptions = {}
): Promise<UserProfile> {
  const validation = validateRegisterForm(name, email, password);
  if (!validation.isValid) {
    const { errors } = validation;
    throw new Error(errors.name || errors.email || errors.password || 'Dados inválidos.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const users = await loadUsers();

  if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error('Este e-mail já está cadastrado no sistema.');
  }

  const salt = generateSalt();
  const newUser: StoredUser = {
    id: createId('usr'),
    name: name.trim(),
    email: cleanEmail,
    role,
    ongId,
    ongName,
    salt,
    passwordHash: await hashPassword(password.trim(), salt),
  };

  await saveUsers([...users, newUser]);
  return toProfile(newUser);
}

/**
 * Autenticação de usuário com credenciais.
 * A mensagem de erro é a mesma para e-mail inexistente e senha errada,
 * para não revelar quais e-mails estão cadastrados.
 */
export async function authenticateUser(email: string, password: string): Promise<UserProfile> {
  const validation = validateLoginForm(email, password);
  if (!validation.isValid) {
    throw new Error(validation.errors.email || validation.errors.password || 'Dados inválidos.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const users = await loadUsers();
  const found = users.find((u) => u.email.toLowerCase() === cleanEmail);

  if (!found) {
    throw new Error(INVALID_CREDENTIALS);
  }

  const hash = await hashPassword(password.trim(), found.salt);
  if (hash !== found.passwordHash) {
    throw new Error(INVALID_CREDENTIALS);
  }

  return toProfile(found);
}
