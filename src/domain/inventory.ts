import {
  DonationItem,
  ExitReason,
  MovementType,
  NewDonationInput,
  NewExitInput,
  OperationResult,
  UNDO_WINDOW_MINUTES,
  UndoResult,
  StockMovement,
  StockStatus,
} from '../types/inventory';
import { parseDateBR, parseISODate } from './date';
import { createId } from './ids';

/** Abaixo (ou igual) a este saldo o item é considerado em estoque baixo. */
export const LOW_STOCK_THRESHOLD = 10;

/** Janela (em dias) para alertar vencimento próximo. */
export const EXPIRATION_ALERT_DAYS = 7;

export interface ExpirationAlertResult {
  hasAlert: boolean;
  status: StockStatus;
  daysRemaining: number | null;
}

/**
 * Calcula o novo saldo em estoque a partir de uma movimentação (Entrada ou Saída).
 *
 * @throws Error se a quantidade não for um número positivo ou se a saída exceder o saldo atual
 */
export function calculateBalance(
  currentStock: number,
  quantity: number,
  type: MovementType
): number {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('A quantidade deve ser maior que zero.');
  }

  if (type === 'ENTRY') {
    return currentStock + quantity;
  }

  if (type === 'EXIT') {
    if (quantity > currentStock) {
      throw new Error('Saldo insuficiente em estoque para realizar esta saída.');
    }
    return currentStock - quantity;
  }

  throw new Error(`Tipo de movimentação inválido: ${type}`);
}

/**
 * Avalia se um item está com validade próxima (próximos 7 dias) ou já vencido.
 * Datas ausentes ou inválidas não geram alerta.
 */
export function checkExpirationAlert(
  expirationDate?: string,
  referenceDate: Date = new Date()
): ExpirationAlertResult {
  const expiry = parseISODate(expirationDate);
  if (!expiry) {
    return { hasAlert: false, status: 'NORMAL', daysRemaining: null };
  }

  const ref = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const diffDays = Math.round((expiry.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return { hasAlert: true, status: 'EXPIRED', daysRemaining: diffDays };
  }

  if (diffDays <= EXPIRATION_ALERT_DAYS) {
    return { hasAlert: true, status: 'EXPIRING', daysRemaining: diffDays };
  }

  return { hasAlert: false, status: 'NORMAL', daysRemaining: diffDays };
}

/**
 * Status consolidado de um item para exibição.
 * Prioridade: sem estoque > vencido > vencendo > estoque baixo > normal.
 */
export function getItemStatus(item: DonationItem, referenceDate: Date = new Date()): StockStatus {
  if (item.quantity <= 0) return 'OUT_OF_STOCK';
  if (!item.isNonPerishable) {
    const alert = checkExpirationAlert(item.expirationDate, referenceDate);
    if (alert.hasAlert) return alert.status;
  }
  if (item.quantity <= LOW_STOCK_THRESHOLD) return 'LOW';
  return 'NORMAL';
}

export interface InventoryMetrics {
  /** Itens (lotes) com saldo. Somar as quantidades misturaria unidades, kg, litros e fardos. */
  itemsInStock: number;
  lowStockCount: number;
  expiringCount: number;
  expiredCount: number;
}

export function computeMetrics(
  items: DonationItem[],
  referenceDate: Date = new Date()
): InventoryMetrics {
  const metrics: InventoryMetrics = {
    itemsInStock: 0,
    lowStockCount: 0,
    expiringCount: 0,
    expiredCount: 0,
  };

  items.forEach((item) => {
    if (item.quantity <= 0) return; // sem estoque não entra na contagem nem nos alertas
    metrics.itemsInStock++;
    if (item.quantity <= LOW_STOCK_THRESHOLD) metrics.lowStockCount++;
    if (!item.isNonPerishable) {
      const { status } = checkExpirationAlert(item.expirationDate, referenceDate);
      if (status === 'EXPIRING') metrics.expiringCount++;
      if (status === 'EXPIRED') metrics.expiredCount++;
    }
  });

  return metrics;
}

export type SortMode = 'expiration' | 'name' | 'quantity';

export const SORT_LABELS: Record<SortMode, string> = {
  expiration: 'Validade',
  name: 'Nome',
  quantity: 'Quantidade',
};

/** Ordem FIFO/FEFO: vence primeiro sai primeiro; itens sem validade vão para o final. */
function compareByExpiration(a: DonationItem, b: DonationItem): number {
  const da = a.isNonPerishable ? null : parseISODate(a.expirationDate);
  const db = b.isNonPerishable ? null : parseISODate(b.expirationDate);
  if (da && db) return da.getTime() - db.getTime();
  if (da) return -1;
  if (db) return 1;
  return a.name.localeCompare(b.name, 'pt-BR');
}

export function sortItems(items: DonationItem[], mode: SortMode): DonationItem[] {
  const copy = [...items];
  switch (mode) {
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    case 'quantity':
      return copy.sort((a, b) => a.quantity - b.quantity);
    case 'expiration':
    default:
      return copy.sort(compareByExpiration);
  }
}

/** Remove acentos e caixa para comparação de textos. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Dois registros são o mesmo lote quando têm mesmo nome, categoria, unidade e validade.
 * Lotes com validades diferentes ficam separados para preservar o controle FIFO.
 */
export function isSameLot(item: DonationItem, data: NewDonationInput): boolean {
  return (
    normalizeText(item.name) === normalizeText(data.name) &&
    item.category === data.category &&
    item.unit === data.unit &&
    (item.expirationDate || null) === (data.expirationDate || null)
  );
}

export interface DonationFormValues {
  name: string;
  quantity: string;
  expirationDate: string; // DD/MM/AAAA digitado pelo usuário
  isNonPerishable: boolean;
}

export interface DonationFormErrors {
  name?: string;
  quantity?: string;
  expirationDate?: string;
}

export interface DonationFormResult {
  isValid: boolean;
  errors: DonationFormErrors;
  /** Quantidade numérica e validade em ISO, quando válidas. */
  quantity?: number;
  expirationDateISO?: string;
}

export function validateDonationForm(
  values: DonationFormValues,
  referenceDate: Date = new Date()
): DonationFormResult {
  const errors: DonationFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Informe o nome do item doado.';
  }

  const quantity = Number(values.quantity.replace(',', '.'));
  if (!values.quantity.trim() || !Number.isFinite(quantity) || quantity <= 0) {
    errors.quantity = 'Informe uma quantidade maior que zero.';
  }

  let expirationDateISO: string | undefined;
  if (!values.isNonPerishable) {
    if (!values.expirationDate.trim()) {
      errors.expirationDate = 'Informe a validade ou marque o item como não perecível.';
    } else {
      const iso = parseDateBR(values.expirationDate);
      if (!iso) {
        errors.expirationDate = 'Data inválida. Use o formato DD/MM/AAAA.';
      } else if (checkExpirationAlert(iso, referenceDate).status === 'EXPIRED') {
        errors.expirationDate = 'Item já vencido. Doações vencidas não devem entrar no estoque.';
      } else {
        expirationDateISO = iso;
      }
    }
  }

  const isValid = Object.keys(errors).length === 0;
  return {
    isValid,
    errors,
    quantity: isValid ? quantity : undefined,
    expirationDateISO,
  };
}

/** Quem está registrando a operação. */
export interface Actor {
  id: string;
  name: string;
}

export interface EntryResult extends OperationResult {
  items: DonationItem[];
}

/**
 * Aplica uma entrada de doação ao estoque (função pura).
 * Se já existir o mesmo lote, soma ao saldo; caso contrário cria um novo item.
 */
export function applyEntry(
  items: DonationItem[],
  data: NewDonationInput,
  actor: Actor,
  now: Date = new Date()
): EntryResult {
  if (!data.name.trim()) {
    throw new Error('Informe o nome do item doado.');
  }
  const timestamp = now.toISOString();
  const existingIndex = items.findIndex((it) => isSameLot(it, data));

  let item: DonationItem;
  let nextItems: DonationItem[];
  const createdItem = existingIndex < 0;

  if (!createdItem) {
    const existing = items[existingIndex];
    item = {
      ...existing,
      quantity: calculateBalance(existing.quantity, data.quantity, 'ENTRY'),
      // Foto nova só preenche lote que ainda não tinha imagem.
      image: existing.image ?? data.image,
      updatedAt: timestamp,
    };
    nextItems = [...items];
    nextItems[existingIndex] = item;
  } else {
    calculateBalance(0, data.quantity, 'ENTRY'); // valida quantidade
    item = {
      ...data,
      name: data.name.trim(),
      id: createId('item'),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    nextItems = [item, ...items];
  }

  const movement: StockMovement = {
    id: createId('mov'),
    itemId: item.id,
    itemName: item.name,
    type: 'ENTRY',
    quantity: data.quantity,
    unit: item.unit,
    reason: 'doacao_recebida',
    beneficiary: data.source,
    volunteer: actor.name,
    volunteerId: actor.id,
    createdItem,
    timestamp,
  };

  return { items: nextItems, item, movement };
}

export interface ExitResult extends OperationResult {
  items: DonationItem[];
}

/**
 * Aplica uma saída/distribuição ao estoque (função pura).
 * @throws Error se o item não existir, faltar beneficiário ou o saldo for insuficiente
 */
export function applyExit(
  items: DonationItem[],
  data: NewExitInput,
  actor: Actor,
  now: Date = new Date()
): ExitResult {
  const index = items.findIndex((it) => it.id === data.itemId);
  if (index < 0) {
    throw new Error('Item não encontrado no estoque.');
  }
  if (data.reason !== 'descarte' && !data.beneficiary?.trim()) {
    throw new Error('Informe quem recebeu a doação.');
  }

  const current = items[index];
  const item: DonationItem = {
    ...current,
    quantity: calculateBalance(current.quantity, data.quantity, 'EXIT'),
    updatedAt: now.toISOString(),
  };

  const nextItems = [...items];
  nextItems[index] = item;

  const movement: StockMovement = {
    id: createId('mov'),
    itemId: current.id,
    itemName: current.name,
    type: 'EXIT',
    quantity: data.quantity,
    unit: current.unit,
    reason: data.reason,
    beneficiary: data.beneficiary?.trim() || undefined,
    volunteer: actor.name,
    volunteerId: actor.id,
    timestamp: now.toISOString(),
  };

  return { items: nextItems, item, movement };
}

/** Indica se o usuário ainda pode desfazer esta movimentação. */
export function canUndo(
  movement: StockMovement,
  actorId: string | undefined,
  now: Date = new Date()
): boolean {
  if (!actorId || movement.volunteerId !== actorId) return false;
  if (movement.revertedAt || movement.revertsMovementId) return false;
  const ageMs = now.getTime() - new Date(movement.timestamp).getTime();
  return ageMs <= UNDO_WINDOW_MINUTES * 60 * 1000;
}

export interface UndoApplyResult extends UndoResult {
  items: DonationItem[];
  movements: StockMovement[];
}

/**
 * Desfaz (estorna) uma movimentação — mesmas regras da função undo_movement do banco:
 * só quem registrou, dentro da janela, uma única vez, e sem estornar entrada já distribuída.
 * O histórico é preservado: o original é marcado e um movimento de estorno é criado.
 */
export function applyUndo(
  items: DonationItem[],
  movements: StockMovement[],
  movementId: string,
  actor: Actor,
  now: Date = new Date()
): UndoApplyResult {
  const original = movements.find((m) => m.id === movementId);
  if (!original) throw new Error('Movimentação não encontrada.');
  if (original.volunteerId !== actor.id) {
    throw new Error('Só quem registrou a movimentação pode desfazê-la.');
  }
  if (original.revertedAt || original.revertsMovementId) {
    throw new Error('Esta movimentação já foi desfeita.');
  }
  if (!canUndo(original, actor.id, now)) {
    throw new Error(`O prazo para desfazer (${UNDO_WINDOW_MINUTES} minutos) expirou.`);
  }

  const index = items.findIndex((it) => it.id === original.itemId);
  if (index < 0) throw new Error('Item não encontrado no estoque.');
  const current = items[index];

  let quantity: number;
  if (original.type === 'ENTRY') {
    if (current.quantity < original.quantity) {
      throw new Error('Não é possível desfazer: parte desta entrada já foi distribuída.');
    }
    quantity = current.quantity - original.quantity;
  } else {
    quantity = current.quantity + original.quantity;
  }

  const timestamp = now.toISOString();
  const updated: DonationItem = { ...current, quantity, updatedAt: timestamp };
  const itemDeleted = original.type === 'ENTRY' && Boolean(original.createdItem) && quantity === 0;

  const nextItems = itemDeleted
    ? items.filter((it) => it.id !== current.id)
    : items.map((it, i) => (i === index ? updated : it));

  const reversal: StockMovement = {
    id: createId('mov'),
    itemId: current.id,
    itemName: current.name,
    type: original.type === 'ENTRY' ? 'EXIT' : 'ENTRY',
    quantity: original.quantity,
    unit: current.unit,
    reason: 'estorno',
    volunteer: actor.name,
    volunteerId: actor.id,
    revertsMovementId: original.id,
    timestamp,
  };

  const nextMovements = [
    reversal,
    ...movements.map((m) => (m.id === original.id ? { ...m, revertedAt: timestamp } : m)),
  ];

  return {
    items: nextItems,
    movements: nextMovements,
    item: itemDeleted ? null : updated,
    itemId: current.id,
    itemDeleted,
    movement: reversal,
  };
}

/** Saídas a partir desta fração do saldo (e deste mínimo de unidades) pedem confirmação. */
export const LARGE_EXIT_RATIO = 0.5;
export const LARGE_EXIT_MIN_QUANTITY = 10;

/**
 * Decide se uma saída precisa de confirmação antes de ser registrada:
 * - 'discard': descarte (perda definitiva);
 * - 'large': zera o item ou leva boa parte do saldo;
 * - null: segue direto.
 */
export function needsExitConfirmation(
  reason: ExitReason,
  quantity: number,
  stock: number
): 'discard' | 'large' | null {
  if (reason === 'descarte') return 'discard';
  if (quantity === stock && quantity > 1) return 'large';
  if (quantity >= LARGE_EXIT_MIN_QUANTITY && quantity >= stock * LARGE_EXIT_RATIO) return 'large';
  return null;
}
