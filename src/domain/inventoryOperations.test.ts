import {
  applyEntry,
  applyExit,
  checkExpirationAlert,
  computeMetrics,
  getItemStatus,
  sortItems,
  validateDonationForm,
} from './inventory';
import { DonationItem, NewDonationInput } from '../types/inventory';

const REF = new Date(2026, 9, 21); // 21/10/2026
const HELENA = { id: 'u-helena', name: 'Helena' };
const CARLOS = { id: 'u-carlos', name: 'Carlos' };
const H = HELENA;
const C = CARLOS;

const baseItem = (over: Partial<DonationItem>): DonationItem => ({
  id: 'x',
  name: 'Item',
  category: 'Alimentos',
  quantity: 20,
  unit: 'Unidades',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  ...over,
});

const entry = (over: Partial<NewDonationInput> = {}): NewDonationInput => ({
  name: 'Feijão Preto 1kg',
  category: 'Alimentos',
  quantity: 10,
  unit: 'Unidades',
  expirationDate: '2026-12-31',
  ...over,
});

describe('Inventory Domain - operações de estoque', () => {
  describe('checkExpirationAlert com dados inválidos', () => {
    it('não deve gerar NaN nem alerta para datas mal formatadas', () => {
      const result = checkExpirationAlert('31/12/2026', REF);
      expect(result).toEqual({ hasAlert: false, status: 'NORMAL', daysRemaining: null });
    });
  });

  describe('applyEntry', () => {
    it('cria um novo item e uma movimentação de entrada apontando para ele', () => {
      const { items, item, movement } = applyEntry([], entry(), HELENA, REF);
      expect(items).toHaveLength(1);
      expect(movement.type).toBe('ENTRY');
      expect(movement.itemId).toBe(item.id); // antes era sempre 'entry'
      expect(movement.volunteer).toBe('Helena');
      expect(movement.volunteerId).toBe('u-helena');
      expect(movement.createdItem).toBe(true);
    });

    it('soma ao lote existente com mesmo nome (sem diferenciar acento/caixa), categoria, unidade e validade', () => {
      const existing = baseItem({ id: 'a', name: 'Feijão Preto 1kg', expirationDate: '2026-12-31' });
      const { items, item } = applyEntry(
        [existing],
        entry({ name: '  feijao preto 1KG ' }),
        HELENA,
        REF
      );
      expect(items).toHaveLength(1);
      expect(item.id).toBe('a');
      expect(item.quantity).toBe(30);
    });

    it('cria lote separado quando a validade é diferente (preserva FIFO)', () => {
      const existing = baseItem({ id: 'a', name: 'Feijão Preto 1kg', expirationDate: '2026-11-30' });
      const { items } = applyEntry([existing], entry(), HELENA, REF);
      expect(items).toHaveLength(2);
      expect(items.find((i) => i.id === 'a')!.quantity).toBe(20);
    });

    it('cria item separado quando a categoria ou unidade é diferente', () => {
      const existing = baseItem({ id: 'a', name: 'Feijão Preto 1kg', expirationDate: '2026-12-31' });
      expect(applyEntry([existing], entry({ unit: 'Kg' }), H, REF).items).toHaveLength(2);
      expect(applyEntry([existing], entry({ category: 'Higiene' }), H, REF).items).toHaveLength(2);
    });

    it('gera IDs distintos para item e movimentação criados no mesmo instante', () => {
      const a = applyEntry([], entry(), H, REF);
      const b = applyEntry(a.items, entry({ name: 'Outro' }), H, REF);
      const ids = [a.item.id, a.movement.id, b.item.id, b.movement.id];
      expect(new Set(ids).size).toBe(4);
    });

    it('rejeita quantidade inválida sem alterar o estoque', () => {
      const items = [baseItem({})];
      expect(() => applyEntry(items, entry({ quantity: 0 }), H, REF)).toThrow(
        'A quantidade deve ser maior que zero.'
      );
      expect(items[0].quantity).toBe(20);
    });
  });

  describe('applyExit', () => {
    it('baixa o saldo e registra a movimentação com unidade e responsável', () => {
      const items = [baseItem({ id: 'a', unit: 'Fardos' })];
      const { items: next, movement } = applyExit(
        items,
        { itemId: 'a', quantity: 5, reason: 'cesta', beneficiary: 'Família' },
        CARLOS,
        REF
      );
      expect(next[0].quantity).toBe(15);
      expect(items[0].quantity).toBe(20); // imutável
      expect(movement).toEqual(
        expect.objectContaining({ unit: 'Fardos', volunteer: 'Carlos', reason: 'cesta' })
      );
    });

    it('lança erro (em vez de travar o app) quando o saldo é insuficiente', () => {
      const items = [baseItem({ id: 'a', quantity: 3 })];
      expect(() =>
        applyExit(items, { itemId: 'a', quantity: 4, reason: 'descarte' }, C, REF)
      ).toThrow('Saldo insuficiente');
    });

    it('lança erro quando o item não existe', () => {
      expect(() =>
        applyExit([], { itemId: 'nope', quantity: 1, reason: 'descarte' }, C, REF)
      ).toThrow('Item não encontrado no estoque.');
    });
  });

  describe('getItemStatus e computeMetrics', () => {
    const items = [
      baseItem({ id: '1', quantity: 100, expirationDate: '2026-12-31' }), // normal
      baseItem({ id: '2', quantity: 5, isNonPerishable: true }), // baixo
      baseItem({ id: '3', quantity: 50, expirationDate: '2026-10-25' }), // vencendo
      baseItem({ id: '4', quantity: 50, expirationDate: '2026-10-01' }), // vencido
      baseItem({ id: '5', quantity: 0, expirationDate: '2026-10-01' }), // sem estoque
    ];

    it('prioriza sem estoque > vencido > vencendo > baixo', () => {
      expect(items.map((i) => getItemStatus(i, REF))).toEqual([
        'NORMAL',
        'LOW',
        'EXPIRING',
        'EXPIRED',
        'OUT_OF_STOCK',
      ]);
    });

    it('ignora a validade de itens marcados como não perecíveis', () => {
      expect(
        getItemStatus(baseItem({ isNonPerishable: true, expirationDate: '2026-10-01' }), REF)
      ).toBe('NORMAL');
    });

    it('calcula métricas separando vencendo e vencidos e ignorando itens zerados', () => {
      expect(computeMetrics(items, REF)).toEqual({
        itemsInStock: 4,
        lowStockCount: 1,
        expiringCount: 1,
        expiredCount: 1,
      });
    });
  });

  describe('sortItems', () => {
    const items = [
      baseItem({ id: 'b', name: 'Banana', quantity: 3, expirationDate: '2026-12-01' }),
      baseItem({ id: 'c', name: 'Cobertor', quantity: 9, isNonPerishable: true }),
      baseItem({ id: 'a', name: 'Arroz', quantity: 7, expirationDate: '2026-11-01' }),
    ];

    it('ordena por validade (FIFO), deixando itens sem validade por último', () => {
      expect(sortItems(items, 'expiration').map((i) => i.id)).toEqual(['a', 'b', 'c']);
    });

    it('ordena por nome e por quantidade sem mutar a lista original', () => {
      expect(sortItems(items, 'name').map((i) => i.id)).toEqual(['a', 'b', 'c']);
      expect(sortItems(items, 'quantity').map((i) => i.id)).toEqual(['b', 'a', 'c']);
      expect(items.map((i) => i.id)).toEqual(['b', 'c', 'a']);
    });
  });

  describe('validateDonationForm', () => {
    const valid = {
      name: 'Arroz',
      quantity: '5',
      expirationDate: '31/12/2026',
      isNonPerishable: false,
    };

    it('aceita dados válidos e converte a validade para ISO', () => {
      const result = validateDonationForm(valid, REF);
      expect(result.isValid).toBe(true);
      expect(result.quantity).toBe(5);
      expect(result.expirationDateISO).toBe('2026-12-31');
    });

    it('acusa nome vazio, quantidade inválida e validade ausente', () => {
      const result = validateDonationForm(
        { name: ' ', quantity: '0', expirationDate: '', isNonPerishable: false },
        REF
      );
      expect(result.isValid).toBe(false);
      expect(Object.keys(result.errors).sort()).toEqual(['expirationDate', 'name', 'quantity']);
    });

    it('não exige validade para itens não perecíveis', () => {
      const result = validateDonationForm({ ...valid, expirationDate: '', isNonPerishable: true }, REF);
      expect(result.isValid).toBe(true);
      expect(result.expirationDateISO).toBeUndefined();
    });

    it('rejeita doação já vencida', () => {
      const result = validateDonationForm({ ...valid, expirationDate: '20/10/2026' }, REF);
      expect(result.errors.expirationDate).toMatch(/já vencido/);
    });
  });
});
