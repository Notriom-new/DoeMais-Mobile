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

export interface DeleteAccountResult {
  /** A pessoa era a única da ONG: a ONG e o estoque também foram apagados. */
  orgDeleted: boolean;
}

/** Nome que fica no histórico no lugar de quem excluiu a conta. */
export const DELETED_ACCOUNT_NAME = 'Conta excluída';

export const WRONG_PASSWORD = 'Senha incorreta.';

export const LAST_COORDINATOR_ERROR =
  'Você é a única pessoa na coordenação desta ONG. Antes de excluir a conta, outra pessoa precisa assumir a coordenação.';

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
   * Exclui a conta depois de conferir a senha. O histórico do estoque fica sem o nome
   * da pessoa; se ela era a única da ONG, a ONG e o estoque também são apagados.
   * Recusa se ela for a única da coordenação e ainda houver outros membros.
   */
  deleteAccount(user: UserProfile, password: string): Promise<DeleteAccountResult>;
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
