import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['Ctrl + K', '⌘ + K'], label: 'Open Command Palette' },
  { keys: ['/'], label: 'Focus search input on the current page' },
  { keys: ['?'], label: 'Show / hide this shortcuts help' },
  { keys: ['Esc'], label: 'Close open modal or palette' },
];

function ShortcutKey({ children }: { children: ReactNode }) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center rounded-md border border-line bg-gray-100 px-1.5 py-0.5 text-xs font-mono text-ink-primary shadow-sm',
      )}
    >
      {children}
    </kbd>
  );
}

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const [exited, setExited] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    },
    [onClose],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    const element = contentRef.current;
    element?.focus();

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, onClose]);

  if (!open && exited) {
    return null;
  }

  return (
    <div
      className={cn(
        'fixed inset-0 z-50 overflow-y-auto bg-primary-950/40 p-4 sm:p-8',
        !open && 'pointer-events-none opacity-0',
      )}
      onClick={handleBackdropClick}
      onAnimationStart={() => setExited(false)}
      onAnimationEnd={() => {
        if (!open) {
          setExited(true);
        }
      }}
    >
      <div
        ref={contentRef}
        tabIndex={-1}
        className="mx-auto w-full max-w-md rounded-xl bg-white shadow-card border border-line"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="font-serif text-xl font-semibold text-primary-900">
            Keyboard shortcuts
          </h3>

          <button
            type="button"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pb-4 space-y-3">
          <p className="text-sm text-ink-secondary">
            Press <ShortcutKey>?</ShortcutKey> again to close this help.
          </p>

          <div className="space-y-2">
            {SHORTCUTS.map(({ keys, label }, index) => (
              <div
                key={index}
                className="flex items-baseline gap-4"
              >
                <div className="flex flex-wrap gap-1.5 text-xs font-mono text-ink-muted">
                  {keys.map((key) => (
                    <ShortcutKey key={key}>
                      {key}
                    </ShortcutKey>
                  ))}
                </div>
                <span className="text-sm text-ink-secondary">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
