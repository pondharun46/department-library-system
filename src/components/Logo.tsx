import { cn } from '@/utils';

interface LogoProps {
  className?: string;
}

export function Logo({ className }: LogoProps) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <img
        src="https://www.ritrjpm.ac.in/ritlogo.png"
        alt="RIT Logo"
        className="h-9 w-9 shrink-0 rounded-md bg-white object-contain p-0.5"
      />
      <div className="leading-tight">
        <p className="font-serif text-base font-semibold text-primary-900">CSBS Library</p>
        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400">Computer Science &amp; Business Systems</p>
      </div>
    </div>
  );
}
