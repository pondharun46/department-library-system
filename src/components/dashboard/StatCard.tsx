import { cn } from '@/utils';
import type { DashboardStat } from '@/types';

const toneStyles: Record<DashboardStat['tone'], { bg: string; text: string; ring: string }> = {
  primary: { bg: 'bg-primary-50', text: 'text-primary-600', ring: 'ring-primary-100' },
  success: { bg: 'bg-success-50', text: 'text-success-600', ring: 'ring-success-100' },
  accent: { bg: 'bg-accent-50', text: 'text-accent-600', ring: 'ring-accent-100' },
  error: { bg: 'bg-error-50', text: 'text-error-600', ring: 'ring-error-100' },
};

interface StatCardProps {
  stat: DashboardStat;
}

export function StatCard({ stat }: StatCardProps) {
  const tone = toneStyles[stat.tone];
  const Icon = stat.icon;

  return (
    <div className="card p-5 transition-shadow duration-200 hover:shadow-card-hover">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{stat.label}</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-primary-900">{stat.value.toLocaleString()}</p>
        </div>
        <div
          className={cn(
            'flex h-11 w-11 items-center justify-center rounded-lg ring-1 ring-inset',
            tone.bg,
            tone.text,
            tone.ring
          )}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <p className="mt-3 text-xs text-gray-400">{stat.hint}</p>
    </div>
  );
}
