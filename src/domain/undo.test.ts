import {
  applyEntry,
  applyExit,
  applyUndo,
  canUndo,
  needsExitConfirmation,
} from './inventory';
import { DonationItem, NewDonationInput } from '../types/inventory';

// Mesmos cenários de supabase/tests/stock_rpc_test.sql: offline e servidor seguem as mesmas regras.

const T0 = new Date(2026, 9, 21, 10, 0, 0);
const plusMinutes = (m: number) => new Date(T0.getTime() + m * 60_000);
const ANA = { id: 'u-ana', name: 'Ana' };
const BETO = { id: 'u-beto', name: 'Beto' };

const entry = (over: Partial<NewDonationInput> = {}): NewDonationInput => ({
  name: 'Feijão',
  category: 'Alimentos',
  quantity: 10,
  unit: 'Unidades',
  isNonPerishable: true,
  ...over,
});

const existing: DonationItem = {
  id: 'arroz',
  name: 'Arroz',
  category: 'Alimentos',
  quantity: 20,
  unit: 'Unidades',
  isNonPerishable: true,
  createdAt: T0.toISOString(),
  updatedAt: T0.toISOString(),
};

describe('applyUndo — desfazer movimentações (estorno)', () => {
  it('desfazer uma saída devolve o saldo e preserva o histórico', () => {
    const exit = applyExit([existing], { itemId: 'arroz', quantity: 5, reason: 'direta', beneficiary: 'Família' }, ANA, T0);
    const undo = applyUndo(exit.items, [exit.movement], exit.movement.id, ANA, plusMinutes(1));

    expect(undo.item!.quantity).toBe(20);
    expect(undo.movements).toHaveLength(2);
    expect(undo.movement).toEqual(
      expect.objectContaining({ type: 'ENTRY', reason: 'estorno', revertsMovementId: exit.movement.id })
    );
    expect(undo.movements.find((m) => m.id === exit.movement.id)!.revertedAt).toBeDefined();
  });

  it('desfazer entrada que somou a um item existente só retira a quantidade', () => {
    const add = applyEntry([existing], entry({ name: 'Arroz', quantity: 7 }), ANA, T0);
    const undo = applyUndo(add.items, [add.movement], add.movement.id, ANA, plusMinutes(1));
    expect(undo.itemDeleted).toBe(false);
    expect(undo.items.find((i) => i.id === 'arroz')!.quantity).toBe(20);
  });

  it('desfazer entrada que criou o item (ex.: nome digitado errado) remove o item', () => {
    const add = applyEntry([existing], entry({ name: 'Fejão (errado)' }), ANA, T0);
    const undo = applyUndo(add.items, [add.movement], add.movement.id, ANA, plusMinutes(1));
    expect(undo.itemDeleted).toBe(true);
    expect(undo.item).toBeNull();
    expect(undo.items.map((i) => i.id)).toEqual(['arroz']);
  });

  it('não desfaz entrada cujo saldo já foi distribuído', () => {
    const add = applyEntry([], entry({ quantity: 5 }), ANA, T0);
    const exit = applyExit(add.items, { itemId: add.item.id, quantity: 5, reason: 'descarte' }, ANA, T0);
    expect(() =>
      applyUndo(exit.items, [exit.movement, add.movement], add.movement.id, ANA, plusMinutes(1))
    ).toThrow('já foi distribuída');
  });

  it('só quem registrou pode desfazer', () => {
    const exit = applyExit([existing], { itemId: 'arroz', quantity: 1, reason: 'descarte' }, ANA, T0);
    expect(() => applyUndo(exit.items, [exit.movement], exit.movement.id, BETO, plusMinutes(1))).toThrow(
      'Só quem registrou'
    );
  });

  it('não desfaz duas vezes nem estorna um estorno', () => {
    const exit = applyExit([existing], { itemId: 'arroz', quantity: 1, reason: 'descarte' }, ANA, T0);
    const undo = applyUndo(exit.items, [exit.movement], exit.movement.id, ANA, plusMinutes(1));
    expect(() => applyUndo(undo.items, undo.movements, exit.movement.id, ANA, plusMinutes(2))).toThrow(
      'já foi desfeita'
    );
    expect(() => applyUndo(undo.items, undo.movements, undo.movement.id, ANA, plusMinutes(2))).toThrow(
      'já foi desfeita'
    );
  });

  it('respeita a janela de 15 minutos', () => {
    const exit = applyExit([existing], { itemId: 'arroz', quantity: 1, reason: 'descarte' }, ANA, T0);
    expect(canUndo(exit.movement, ANA.id, plusMinutes(15))).toBe(true);
    expect(canUndo(exit.movement, ANA.id, plusMinutes(16))).toBe(false);
    expect(canUndo(exit.movement, BETO.id, plusMinutes(1))).toBe(false);
    expect(() => applyUndo(exit.items, [exit.movement], exit.movement.id, ANA, plusMinutes(16))).toThrow(
      'expirou'
    );
  });

  it('exige beneficiário em saídas que não são descarte', () => {
    expect(() =>
      applyExit([existing], { itemId: 'arroz', quantity: 1, reason: 'direta', beneficiary: '  ' }, ANA, T0)
    ).toThrow('Informe quem recebeu');
  });
});

describe('needsExitConfirmation', () => {
  it('sempre confirma descarte', () => {
    expect(needsExitConfirmation('descarte', 1, 100)).toBe('discard');
  });

  it('confirma quando zera o item', () => {
    expect(needsExitConfirmation('direta', 8, 8)).toBe('large');
  });

  it('não incomoda ao entregar a última unidade', () => {
    expect(needsExitConfirmation('direta', 1, 1)).toBeNull();
  });

  it('confirma saídas grandes (>= 10 e >= 50% do saldo)', () => {
    expect(needsExitConfirmation('cesta', 50, 100)).toBe('large');
    expect(needsExitConfirmation('cesta', 49, 100)).toBeNull();
    expect(needsExitConfirmation('cesta', 6, 10)).toBeNull(); // poucas unidades
  });
});
