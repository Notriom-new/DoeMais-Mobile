export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'VOLUNTEER' | 'COORDINATOR' | 'ADMIN';
  ongId: string;
  ongName: string;
}

export interface Organization {
  id: string;
  name: string;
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
