import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DonationItem, NewDonationInput, NewExitInput, StockMovement } from '../types/inventory';
import { applyEntry, applyExit } from '../domain/inventory';
import { addDaysISO } from '../domain/date';
import { readJSON, STORAGE_KEYS, writeJSON } from '../services/storage';
import { useAuth } from './AuthContext';

interface InventoryContextData {
  /** true depois de carregar o estoque salvo no dispositivo. */
  ready: boolean;
  items: DonationItem[];
  movements: StockMovement[];
  /** Registra uma entrada. Lança Error se os dados forem inválidos. */
  addItem: (item: NewDonationInput) => DonationItem;
  /** Registra uma saída. Lança Error se o saldo for insuficiente. */
  dispatchItem: (movement: NewExitInput) => DonationItem;
}

interface PersistedInventory {
  items: DonationItem[];
  movements: StockMovement[];
}

/** Máximo de movimentações guardadas no histórico local. */
const MAX_MOVEMENTS = 500;

/** Estoque de demonstração para o primeiro uso, com validades relativas a hoje. */
export function buildDemoItems(today: Date = new Date()): DonationItem[] {
  const created = today.toISOString();
  const base = { createdAt: created, updatedAt: created };
  return [
    {
      ...base,
      id: 'item-1',
      name: 'Arroz Branco Tipo 1 (5kg)',
      category: 'Alimentos',
      quantity: 145,
      unit: 'Unidades',
      expirationDate: addDaysISO(today, 60),
      location: 'Prateleira A2',
      source: 'Campanha UNIVALI Solidária',
    },
    {
      ...base,
      id: 'item-2',
      name: 'Leite Integral UHT (1L)',
      category: 'Alimentos',
      quantity: 8,
      unit: 'Fardos',
      expirationDate: addDaysISO(today, 4),
      location: 'Setor B1',
      source: 'Empresa Parceira Supermercados',
    },
    {
      ...base,
      id: 'item-3',
      name: 'Sabonete Antibacteriano',
      category: 'Higiene',
      quantity: 50,
      unit: 'Unidades',
      isNonPerishable: true,
      location: 'Setor C - Higiene',
      source: 'Pessoa Física',
    },
    {
      ...base,
      id: 'item-4',
      name: 'Cobertor Térmico Casal',
      category: 'Vestuário',
      quantity: 20,
      unit: 'Unidades',
      isNonPerishable: true,
      location: 'Prateleira D1',
      source: 'Campanha do Agasalho Itajaí',
    },
    {
      ...base,
      id: 'item-5',
      name: 'Kit Primeiros Socorros',
      category: 'Medicamentos',
      quantity: 14,
      unit: 'Unidades',
      expirationDate: addDaysISO(today, 120),
      location: 'Farmácia Social',
      source: 'Defesa Civil SC',
    },
  ];
}

const InventoryContext = createContext<InventoryContextData | null>(null);

export const InventoryProvider: React.FC<{
  children: React.ReactNode;
  /** Permite injetar um estoque inicial (testes). Ignora o que está salvo. */
  initialItems?: DonationItem[];
}> = ({ children, initialItems }) => {
  const { currentUser } = useAuth();
  const [ready, setReady] = useState(Boolean(initialItems));
  const [state, setState] = useState<PersistedInventory>({
    items: initialItems ?? [],
    movements: [],
  });

  // Ref sempre com o estado mais recente: as operações validam de forma síncrona
  // e podem lançar erro para a tela, sem lançar dentro de um updater do setState.
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (initialItems) return;
    let cancelled = false;
    (async () => {
      const saved = await readJSON<PersistedInventory>(STORAGE_KEYS.inventory);
      if (cancelled) return;
      setState(saved ?? { items: buildDemoItems(), movements: [] });
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialItems]);

  useEffect(() => {
    if (ready) writeJSON(STORAGE_KEYS.inventory, state);
  }, [ready, state]);

  const volunteerName = currentUser?.name ?? 'Voluntário DoeMais';

  const commit = useCallback((items: DonationItem[], movement: StockMovement) => {
    const next = {
      items,
      movements: [movement, ...stateRef.current.movements].slice(0, MAX_MOVEMENTS),
    };
    stateRef.current = next;
    setState(next);
  }, []);

  const addItem = useCallback(
    (data: NewDonationInput) => {
      const result = applyEntry(stateRef.current.items, data, volunteerName);
      commit(result.items, result.movement);
      return result.item;
    },
    [commit, volunteerName]
  );

  const dispatchItem = useCallback(
    (data: NewExitInput) => {
      const result = applyExit(stateRef.current.items, data, volunteerName);
      commit(result.items, result.movement);
      return result.item;
    },
    [commit, volunteerName]
  );

  const value = useMemo(
    () => ({
      ready,
      items: state.items,
      movements: state.movements,
      addItem,
      dispatchItem,
    }),
    [ready, state, addItem, dispatchItem]
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};

export function useInventory(): InventoryContextData {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory deve ser usado dentro de <InventoryProvider>.');
  return ctx;
}
