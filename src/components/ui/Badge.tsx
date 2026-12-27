import type { ReactNode } from 'react';
import { cn } from '@/utils';

type Tone = 'primary' | 'success' | 'accent' | 'error' | 'warning' | 'neutral';

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

const toneClasses: Record<Tone, string> = {
  primary: 'bg-status-issued-bg text-status-issued-text ring-status-issued-text/15',
  success: 'bg-status-available-bg text-status-available-text ring-status-available-text/15',
  accent: 'bg-status-reserved-bg text-status-reserved-text ring-status-reserved-text/15',
  error: 'bg-status-overdue-bg text-status-overdue-text ring-status-overdue-text/15',
  warning: 'bg-status-damaged-bg text-status-damaged-text ring-status-damaged-text/15',
  neutral: 'bg-status-maintenance-bg text-status-maintenance-text ring-line',
};

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        toneClasses[tone],
        className
      )}
    >
      {children}
    </span>
  );
}
