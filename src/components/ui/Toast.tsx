import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/utils';

type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
  duration: number;
}

interface ToastActions {
  success: (message: string, options?: { duration?: number }) => void;
  error: (message: string, options?: { duration?: number }) => void;
  info: (message: string, options?: { duration?: number }) => void;
}

interface ToastProviderProps {
  children: ReactNode;
}

interface ToastKindConfig {
  icon: React.ComponentType<{ className?: string }>;
  border: string;
  bg: string;
  text: string;
  iconClass: string;
}

const KIND_CONFIG: Record<ToastKind, ToastKindConfig> = {
  success: {
    icon: CheckCircle2,
    border: 'border-success-200',
    bg: 'bg-success-50',
    text: 'text-success-700',
    iconClass: 'text-success-700',
  },
  error: {
    icon: AlertCircle,
    border: 'border-error-200',
    bg: 'bg-error-50',
    text: 'text-error-700',
    iconClass: 'text-error-700',
  },
  info: {
    icon: Info,
    border: 'border-brand-primary/20',
    bg: 'bg-brand-primary/5',
    text: 'text-brand-primary',
    iconClass: 'text-brand-primary',
  },
};

const ToastContext = createContext<{ toast: ToastActions } | null>(null);

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = useCallback(
    (kind: ToastKind, message: string, { duration = 3500 } = {}) => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, kind, message, duration }]);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const value = useMemo<{ toast: ToastActions }>(
    () => ({
      toast: {
        success: (message, options) => addToast('success', message, options),
        error: (message, options) => addToast('error', message, options),
        info: (message, options) => addToast('info', message, options),
      },
    }),
    [addToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <style>{`
        @keyframes toast-slide-in {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-toast-in {
          animation: toast-slide-in 180ms cubic-bezier(0.23, 1, 0.32, 1);
        }

        @media (prefers-reduced-motion: reduce) {
          .animate-toast-in {
            animation: none;
          }
        }
      `}</style>
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: Toast;
  onDismiss: (id: string) => void;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    timerRef.current = setTimeout(() => onDismiss(toast.id), toast.duration);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [toast.id, toast.duration, onDismiss]);

  const { icon: Icon, border, bg, text, iconClass } = KIND_CONFIG[toast.kind];

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center gap-3 rounded-xl border border-line bg-white shadow-card px-4 py-3 text-sm animate-toast-in',
        border,
        bg,
        text,
      )}
    >
      <div className="flex h-5 w-5 items-center justify-center shrink-0">
        <Icon className={cn('h-4 w-4', iconClass)} aria-hidden="true" />
      </div>
      <p className="font-medium">{toast.message}</p>
      <button
        type="button"
        onClick={() => {
          onDismiss(toast.id);
        }}
        aria-label="Dismiss"
        className="ml-auto shrink-0 rounded-md p-1 text-gray-400 hover:text-ink-primary hover:bg-gray-100 transition-colors"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context.toast;
}
