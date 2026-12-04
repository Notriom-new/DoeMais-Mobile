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
  reason?: ExitReason | 'doacao_recebida';
  beneficiary?: string;
  volunteer?: string;
  timestamp: string;
}

/** Dados de uma nova entrada (o que o formulário produz). */
export type NewDonationInput = Omit<DonationItem, 'id' | 'createdAt' | 'updatedAt'>;

/** Dados de uma nova saída (o que o formulário produz). */
export type NewExitInput = Omit<StockMovement, 'id' | 'timestamp'>;

export interface InventoryStats {
  totalItems: number;
  lowStockCount: number;
  expiringCount: number;
}
