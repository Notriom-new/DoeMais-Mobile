import { StockStatus } from '../types/inventory';
import { BadgeVariant } from './Badge';

export const STATUS_BADGES: Record<StockStatus, { label: string; variant: BadgeVariant }> = {
  NORMAL: { label: 'Normal', variant: 'normal' },
  LOW: { label: 'Estoque Baixo', variant: 'low' },
  EXPIRING: { label: 'Vencendo', variant: 'expiring' },
  EXPIRED: { label: 'Vencido', variant: 'expired' },
  OUT_OF_STOCK: { label: 'Sem estoque', variant: 'neutral' },
};
