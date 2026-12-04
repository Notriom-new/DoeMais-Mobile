import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DonationItem,
  NewDonationInput,
  NewExitInput,
  OperationResult,
  StockMovement,
  UndoResult,
} from '../types/inventory';
import { canUndo as canUndoRule } from '../domain/inventory';
import { readJSON, STORAGE_KEYS, writeJSON } from '../services/storage';
import { Backend, getBackend, InventorySnapshot } from '../services/backend';
import { useAuth } from './AuthContext';

interface InventoryContextData {
  /** true depois de carregar o estoque do usuário logado. */
  ready: boolean;
  items: DonationItem[];
  movements: StockMovement[];
  /** Falha ao ler o estoque salvo no aparelho (modo local). Nada foi apagado. */
  loadError: string | null;
  /** Sem conexão com o servidor: exibindo a última cópia salva (somente leitura). */
  offline: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  /** Registra uma entrada. Rejeita com Error amigável se falhar. */
  addItem: (item: NewDonationInput) => Promise<OperationResult>;
  /** Registra uma saída. Rejeita com Error amigável se falhar. */
  dispatchItem: (movement: NewExitInput) => Promise<OperationResult>;
  /** Desfaz (estorna) uma movimentação recente do próprio usuário. */
  undoMovement: (movementId: string) => Promise<UndoResult>;
  canUndo: (movement: StockMovement) => boolean;
  /** Troca (ou remove, com null) a foto de um item. */
  setItemImage: (itemId: string, image: string | null) => Promise<DonationItem>;
}

const EMPTY: InventorySnapshot = { items: [], movements: [] };
const REMOTE_RELOAD_DEBOUNCE_MS = 400;

const InventoryContext = createContext<InventoryContextData | null>(null);

function upsertItem(items: DonationItem[], item: DonationItem): DonationItem[] {
  const index = items.findIndex((it) => it.id === item.id);
  if (index < 0) return [item, ...items];
  const next = [...items];
  next[index] = item;
  return next;
}

export const InventoryProvider: React.FC<{ children: React.ReactNode; backend?: Backend }> = ({
  children,
  backend: injected,
}) => {
  const { inventory, mode } = injected ?? getBackend();
  const { currentUser } = useAuth();
  const userRef = useRef(currentUser);
  userRef.current = currentUser;

  const [state, setState] = useState<InventorySnapshot>(EMPTY);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const user = userRef.current;
    if (!user) return;
    try {
      const snapshot = await inventory.load(user);
      if (userRef.current?.id !== user.id) return;
      setState(snapshot);
      setOffline(false);
      setLoadError(null);
      if (mode === 'supabase') {
        writeJSON(STORAGE_KEYS.inventoryCache, { userId: user.id, ...snapshot });
      }
    } catch (err) {
      if (mode === 'local') {
        // Não há servidor: a falha é do armazenamento do aparelho, não da rede.
        if (userRef.current?.id !== user.id) return;
        setState(EMPTY);
        setLoadError((err as Error).message || 'Não foi possível ler o estoque salvo.');
        return;
      }
      const cached = await readJSON<InventorySnapshot & { userId: string }>(
        STORAGE_KEYS.inventoryCache
      );
      if (userRef.current?.id !== user.id) return;
      setState(cached && cached.userId === user.id ? cached : EMPTY);
      setOffline(true);
    } finally {
      if (userRef.current?.id === user.id) setReady(true);
    }
  }, [inventory, mode]);

  // Carrega ao entrar, limpa ao sair, e escuta alterações de outros aparelhos.
  useEffect(() => {
    if (!currentUser) {
      setState(EMPTY);
      setReady(false);
      setOffline(false);
      setLoadError(null);
      return;
    }
    setReady(false);
    load();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = inventory.subscribe(currentUser, () => {
      clearTimeout(timer);
      timer = setTimeout(load, REMOTE_RELOAD_DEBOUNCE_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [currentUser, inventory, load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const requireUser = () => {
    const user = userRef.current;
    if (!user) throw new Error('Sessão encerrada. Entre novamente.');
    return user;
  };

  const applyOperation = (result: OperationResult) => {
    setState((prev) => ({
      items: upsertItem(prev.items, result.item),
      movements: [result.movement, ...prev.movements.filter((m) => m.id !== result.movement.id)],
    }));
  };

  const addItem = useCallback(
    async (data: NewDonationInput) => {
      const result = await inventory.registerEntry(requireUser(), data);
      applyOperation(result);
      return result;
    },
    [inventory]
  );

  const dispatchItem = useCallback(
    async (data: NewExitInput) => {
      const result = await inventory.registerExit(requireUser(), data);
      applyOperation(result);
      return result;
    },
    [inventory]
  );

  const undoMovement = useCallback(
    async (movementId: string) => {
      const result = await inventory.undo(requireUser(), movementId);
      setState((prev) => ({
        items: result.itemDeleted
          ? prev.items.filter((it) => it.id !== result.itemId)
          : upsertItem(prev.items, result.item!),
        movements: [
          result.movement,
          ...prev.movements.map((m) =>
            m.id === movementId ? { ...m, revertedAt: result.movement.timestamp } : m
          ),
        ],
      }));
      return result;
    },
    [inventory]
  );

  const setItemImage = useCallback(
    async (itemId: string, image: string | null) => {
      const item = await inventory.setItemImage(requireUser(), itemId, image);
      setState((prev) => ({ ...prev, items: upsertItem(prev.items, item) }));
      return item;
    },
    [inventory]
  );

  const canUndo = useCallback(
    (movement: StockMovement) => !offline && canUndoRule(movement, currentUser?.id),
    [currentUser, offline]
  );

  const value = useMemo<InventoryContextData>(
    () => ({
      ready,
      items: state.items,
      movements: state.movements,
      offline,
      loadError,
      refreshing,
      refresh,
      addItem,
      dispatchItem,
      undoMovement,
      canUndo,
      setItemImage,
    }),
    [ready, state, offline, loadError, refreshing, refresh, addItem, dispatchItem, undoMovement, canUndo,
      setItemImage]
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};

export function useInventory(): InventoryContextData {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory deve ser usado dentro de <InventoryProvider>.');
  return ctx;
}
