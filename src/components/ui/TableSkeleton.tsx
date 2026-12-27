import { cn } from '@/utils';

interface TableSkeletonProps {
  rows?: number;
  columns?: number;
  className?: string;
}

export function TableSkeleton({
  rows = 6,
  columns = 5,
  className,
}: TableSkeletonProps) {
  return (
    <>
      <style>
        {`
          .skeleton-shimmer {
            position: relative;
            overflow: hidden;
            background: linear-gradient(
              90deg,
              #e8e1cf 25%,
              #f2efe5 50%,
              #e8e1cf 75%
            );
            background-size: 200% 100%;
            animation: shimmer 1.5s infinite linear;
          }

          @keyframes shimmer {
            0% {
              background-position: 200% 0;
            }
            100% {
              background-position: -200% 0;
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .skeleton-shimmer {
              animation: none;
              background: #e8e1cf;
            }
          }
        `}
      </style>

      <div className={cn('rounded-xl border border-line bg-white shadow-card overflow-hidden', className)}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-y border-line bg-surface-workspace text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              <tr>
                {Array.from({ length: columns }).map((_, colIndex) => (
                  <th key={`head-${colIndex}`} className="px-4 py-3">
                    <div className="h-4 w-24 skeleton-shimmer rounded" />
                  </th>
                ))}
                <th className="px-4 py-3 text-right">
                  <div className="h-4 w-16 skeleton-shimmer rounded" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-surface-elevated">
              {Array.from({ length: rows }).map((_, rowIndex) => (
                <tr key={`row-${rowIndex}`}>
                  {Array.from({ length: columns }).map((_, colIndex) => (
                    <td
                      key={`cell-${rowIndex}-${colIndex}`}
                      className="px-5 py-4"
                    >
                      <div className="h-4 skeleton-shimmer rounded mb-2" />
                      <div className="h-4 skeleton-shimmer rounded w-3/4" />
                    </td>
                  ))}
                  <td className="px-5 py-4 text-right">
                    <div className="h-4 w-12 skeleton-shimmer rounded" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
