import {
  Organization,
  OrganizationPreview,
  SignUpResult,
  UserProfile,
} from '../../types/auth';
import {
  DonationItem,
  NewDonationInput,
  NewExitInput,
  OperationResult,
  StockMovement,
  UndoResult,
} from '../../types/inventory';
import { OrganizationForm } from '../../domain/organization';

export type BackendMode = 'local' | 'supabase';

/** Cadastro de voluntário: entra numa ONG existente pelo código de convite. */
export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  inviteCode: string;
}

/** Cadastro de uma nova ONG; quem cadastra vira coordenador(a). */
export interface OrganizationSignUpInput {
  organization: OrganizationForm;
  responsible: { name: string; email: string; password: string };
}

export interface AuthBackend {
  mode: BackendMode;
  /** Recuperação de senha e confirmação por e-mail só existem com servidor. */
  supportsPasswordReset: boolean;
  /** Sessão salva no aparelho (ou null). */
  restoreSession(): Promise<UserProfile | null>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signUp(input: SignUpInput): Promise<SignUpResult>;
  signUpOrganization(input: OrganizationSignUpInput): Promise<SignUpResult>;
  signOut(): Promise<void>;
  /** ONG do código de convite, ou null se não existir. */
  findOrganizationByInvite(code: string): Promise<OrganizationPreview | null>;
  /** false se já há uma ONG com este CNPJ. */
  isCnpjAvailable(cnpj: string): Promise<boolean>;
  /** Dados completos da ONG do usuário. */
  getOrganization(user: UserProfile): Promise<Organization>;
  /** Gera um novo código de convite (só coordenação). O antigo deixa de valer. */
  regenerateInviteCode(user: UserProfile): Promise<string>;
  /** Envia um código de recuperação para o e-mail. */
  requestPasswordReset(email: string): Promise<void>;
  /** Valida o código recebido por e-mail e define a nova senha (já entra logado). */
  confirmPasswordReset(email: string, code: string, newPassword: string): Promise<UserProfile>;
  /** Reenvia o e-mail de confirmação de cadastro. */
  resendConfirmation(email: string): Promise<void>;
  /**
   * Avisa quando o servidor encerrou a sessão (token expirado/revogado, senha trocada
   * em outro aparelho). Retorna a função de cancelamento.
   */
  onSessionEnded(callback: () => void): () => void;
}

export interface InventorySnapshot {
  items: DonationItem[];
  movements: StockMovement[];
}

export interface InventoryBackend {
  mode: BackendMode;
  load(user: UserProfile): Promise<InventorySnapshot>;
  registerEntry(user: UserProfile, data: NewDonationInput): Promise<OperationResult>;
  registerExit(user: UserProfile, data: NewExitInput): Promise<OperationResult>;
  undo(user: UserProfile, movementId: string): Promise<UndoResult>;
  /** Troca (ou remove, com null) a foto de um item. */
  setItemImage(user: UserProfile, itemId: string, image: string | null): Promise<DonationItem>;
  /** Avisa quando outro aparelho alterou o estoque. Retorna a função de cancelamento. */
  subscribe(user: UserProfile, onRemoteChange: () => void): () => void;
}

export interface Backend {
  mode: BackendMode;
  auth: AuthBackend;
  inventory: InventoryBackend;
}
