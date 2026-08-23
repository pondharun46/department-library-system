import { Library } from 'lucide-react';
import { cn } from '@/utils';

interface LogoProps {
  className?: string;
  iconClassName?: string;
}

export function Logo({ className, iconClassName }: LogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-800 text-accent-300 shadow-sm">
        <Library className={cn('h-5 w-5', iconClassName)} />
      </div>
      <div className="leading-tight">
        <p className="font-serif text-base font-semibold text-primary-900">Department Library</p>
        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Management System</p>
      </div>
    </div>
  );
}
