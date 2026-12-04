export type DonationCategory = 'Alimentos' | 'Higiene' | 'Vestuário' | 'Medicamentos';

export const DONATION_CATEGORIES: DonationCategory[] = [
  'Alimentos',
  'Higiene',
  'Vestuário',
  'Medicamentos',
];

export type DonationUnit = 'Unidades' | 'Kg' | 'Litros' | 'Fardos';

export const DONATION_UNITS: DonationUnit[] = ['Unidades', 'Kg', 'Litros', 'Fardos'];

export type MovementType = 'ENTRY' | 'EXIT';

export type StockStatus = 'NORMAL' | 'LOW' | 'EXPIRING' | 'EXPIRED' | 'OUT_OF_STOCK';

export type ExitReason = 'direta' | 'cesta' | 'repasse' | 'descarte';

export interface DonationItem {
  id: string;
  name: string;
  category: DonationCategory;
  quantity: number;
  unit: DonationUnit;
  expirationDate?: string; // Formato YYYY-MM-DD
  isNonPerishable?: boolean;
  location?: string;
  source?: string;
  notes?: string;
  /**
   * Imagem do item: "demo:<nome>" (ilustração do app), "data:image/jpeg;base64,..."
   * (foto tirada no aparelho, já reduzida) ou URL.
   */
  image?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  itemId: string;
  itemName: string;
  type: MovementType;
  quantity: number;
  unit?: DonationUnit;
  reason?: ExitReason | 'doacao_recebida' | 'estorno';
  beneficiary?: string;
  /** Nome de quem registrou. */
  volunteer?: string;
  /** Id de quem registrou (permite desfazer só o que é seu). */
  volunteerId?: string;
  /** Esta entrada criou o item (desfazê-la pode remover o item). */
  createdItem?: boolean;
  /** Preenchido nos movimentos de estorno: qual movimento foi desfeito. */
  revertsMovementId?: string;
  /** Quando este movimento foi desfeito. */
  revertedAt?: string;
  timestamp: string;
}

/** Dados de uma nova entrada (o que o formulário produz). */
export type NewDonationInput = Omit<DonationItem, 'id' | 'createdAt' | 'updatedAt'>;

/** Dados de uma nova saída (o que o formulário produz). */
export interface NewExitInput {
  itemId: string;
  quantity: number;
  reason: ExitReason;
  beneficiary?: string;
}

/** Resultado de uma entrada/saída já aplicada. */
export interface OperationResult {
  item: DonationItem;
  movement: StockMovement;
}

/** Resultado de um estorno (desfazer). */
export interface UndoResult {
  /** Item atualizado, ou null se ele foi removido. */
  item: DonationItem | null;
  itemId: string;
  itemDeleted: boolean;
  /** Movimento de estorno criado. */
  movement: StockMovement;
}

/** Janela para desfazer uma movimentação. */
export const UNDO_WINDOW_MINUTES = 15;

export interface InventoryStats {
  totalItems: number;
  lowStockCount: number;
  expiringCount: number;
}
