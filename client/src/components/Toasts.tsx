import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Kind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  message: ReactNode;
  kind: Kind;
  action?: { label: string; onClick: () => void };
}
interface ShowOptions {
  kind?: Kind;
  durationMs?: number;
  action?: { label: string; onClick: () => void };
}

const ToastContext = createContext<(message: ReactNode, opts?: ShowOptions) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const show = useCallback(
    (message: ReactNode, opts: ShowOptions = {}) => {
      const id = nextId.current++;
      const action = opts.action && {
        label: opts.action.label,
        onClick: () => {
          dismiss(id);
          opts.action!.onClick();
        },
      };
      setToasts((t) => [...t.slice(-2), { id, message, kind: opts.kind ?? 'success', action }]);
      window.setTimeout(() => dismiss(id), opts.durationMs ?? 4000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'toast-error' : t.kind === 'info' ? 'toast-info' : ''}`}>
            <span>{t.message}</span>
            {t.action && <button onClick={t.action.onClick}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
