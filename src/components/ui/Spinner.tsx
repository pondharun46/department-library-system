import { cn } from '@/utils';

interface SpinnerProps {
  className?: string;
  label?: string;
}

export function Spinner({ className, label = 'Loading' }: SpinnerProps) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)} role="status" aria-live="polite">
      <span
        className="h-4 w-4 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600"
        aria-hidden="true"
      />
      <span className="text-sm text-gray-500">{label}</span>
    </span>
  );
}
