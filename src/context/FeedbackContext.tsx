import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Snackbar, SnackbarVariant } from '../components/Snackbar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { haptics } from '../services/haptics';

export interface SnackbarOptions {
  message: string;
  variant?: SnackbarVariant;
  actionLabel?: string;
  onAction?: () => void;
  /** Padrão: 4s, ou 7s quando há ação (tempo para tocar em "Desfazer"). */
  durationMs?: number;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface FeedbackContextData {
  showSnackbar: (options: SnackbarOptions) => void;
  hideSnackbar: () => void;
  /** Abre um diálogo de confirmação. Resolve true se o usuário confirmar. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextData | null>(null);

/** Sem provider (ex.: telas testadas isoladamente): não mostra nada e confirma tudo. */
const FALLBACK: FeedbackContextData = {
  showSnackbar: () => undefined,
  hideSnackbar: () => undefined,
  confirm: async () => true,
};

export const FeedbackProvider: React.FC<{ children: React.ReactNode; bottomOffset?: number }> = ({
  children,
  bottomOffset,
}) => {
  const [snackbar, setSnackbar] = useState<SnackbarOptions | null>(null);
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const hideSnackbar = useCallback(() => {
    clearTimeout(timer.current);
    setVisible(false);
  }, []);

  const showSnackbar = useCallback(
    (options: SnackbarOptions) => {
      clearTimeout(timer.current);
      setSnackbar(options);
      setVisible(true);
      if (options.variant === 'success') haptics.success();
      if (options.variant === 'error') haptics.error();
      const duration = options.durationMs ?? (options.onAction ? 7000 : 4000);
      timer.current = setTimeout(hideSnackbar, duration);
    },
    [hideSnackbar]
  );

  const confirm = useCallback((options: ConfirmOptions) => {
    resolver.current?.(false); // fecha um diálogo anterior, se houver
    if (options.destructive) haptics.warning();
    setDialog(options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const closeDialog = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setDialog(null);
  };

  const value = useMemo(
    () => ({ showSnackbar, hideSnackbar, confirm }),
    [showSnackbar, hideSnackbar, confirm]
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <Snackbar
        visible={visible}
        message={snackbar?.message ?? ''}
        variant={snackbar?.variant}
        actionLabel={snackbar?.actionLabel}
        onAction={
          snackbar?.onAction
            ? () => {
                hideSnackbar();
                snackbar.onAction?.();
              }
            : undefined
        }
        onDismiss={hideSnackbar}
        bottomOffset={bottomOffset}
      />
      <ConfirmDialog
        visible={dialog !== null}
        title={dialog?.title ?? ''}
        message={dialog?.message}
        confirmLabel={dialog?.confirmLabel}
        cancelLabel={dialog?.cancelLabel}
        destructive={dialog?.destructive}
        onConfirm={() => closeDialog(true)}
        onCancel={() => closeDialog(false)}
      />
    </FeedbackContext.Provider>
  );
};

export function useFeedback(): FeedbackContextData {
  return useContext(FeedbackContext) ?? FALLBACK;
}
