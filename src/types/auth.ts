export type UserRole = 'VOLUNTEER' | 'COORDINATOR' | 'ADMIN';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  ongId: string;
  ongName: string;
}

/** ONG cadastrada. Dados completos só são visíveis para os membros dela. */
export interface Organization {
  id: string;
  /** Nome fantasia. */
  name: string;
  /** Só dígitos/letras, sem pontuação. */
  cnpj?: string;
  /** Razão social. */
  legalName?: string;
  phone?: string;
  email?: string;
  cep?: string;
  city?: string;
  state?: string;
  address?: string;
  /** Código que voluntários usam para entrar na ONG (visível aos membros). */
  inviteCode?: string;
  /** CNPJ conferido por um administrador da plataforma. */
  verified?: boolean;
}

/** O mínimo que se mostra a quem ainda não faz parte da ONG (ex.: ao digitar o convite). */
export interface OrganizationPreview {
  id: string;
  name: string;
  city?: string;
  state?: string;
}

export interface SignUpResult {
  /** Usuário já logado, ou null quando é preciso confirmar o e-mail primeiro. */
  user: UserProfile | null;
  needsEmailConfirmation: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
  ongId?: string;
  rememberMe?: boolean;
}

export interface AuthValidationResult {
  isValid: boolean;
  errors: {
    email?: string;
    password?: string;
    general?: string;
  };
}
