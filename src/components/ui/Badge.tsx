import type { ReactNode } from 'react';
import { cn } from '@/utils';

type Tone = 'primary' | 'success' | 'accent' | 'error' | 'warning' | 'neutral';

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

const toneClasses: Record<Tone, string> = {
  primary: 'bg-primary-50 text-primary-700 ring-primary-200',
  success: 'bg-success-50 text-success-700 ring-success-200',
  accent: 'bg-accent-50 text-accent-700 ring-accent-200',
  error: 'bg-error-50 text-error-700 ring-error-200',
  warning: 'bg-warning-50 text-warning-700 ring-warning-200',
  neutral: 'bg-gray-100 text-gray-600 ring-gray-200',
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
