import { Organization, SignUpResult, UserProfile } from '../../types/auth';
import {
  DonationItem,
  NewDonationInput,
  NewExitInput,
  OperationResult,
  StockMovement,
  UndoResult,
} from '../../types/inventory';

export type BackendMode = 'local' | 'supabase';

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  orgId?: string;
}

export interface AuthBackend {
  mode: BackendMode;
  /** Recuperação de senha por e-mail só existe com servidor. */
  supportsPasswordReset: boolean;
  /** Sessão salva no aparelho (ou null). */
  restoreSession(): Promise<UserProfile | null>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signUp(input: SignUpInput): Promise<SignUpResult>;
  signOut(): Promise<void>;
  listOrganizations(): Promise<Organization[]>;
  /** Envia um código de recuperação para o e-mail. */
  requestPasswordReset(email: string): Promise<void>;
  /** Valida o código recebido por e-mail e define a nova senha (já entra logado). */
  confirmPasswordReset(email: string, code: string, newPassword: string): Promise<UserProfile>;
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
  /** Avisa quando outro aparelho alterou o estoque. Retorna a função de cancelamento. */
  subscribe(user: UserProfile, onRemoteChange: () => void): () => void;
}

export interface Backend {
  mode: BackendMode;
  auth: AuthBackend;
  inventory: InventoryBackend;
}
