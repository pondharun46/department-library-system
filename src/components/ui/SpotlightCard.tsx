import { useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/utils';

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  size?: number;
}

export function SpotlightCard({
  children,
  className,
  spotlightColor = 'rgba(34, 197, 94, 0.24)',
  size = 300,
}: SpotlightCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    setCoords({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handleMouseEnter = () => {
    const el = containerRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      setCoords({ x: rect.width / 2, y: rect.height / 2 });
    }
    setActive(true);
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setActive(false)}
      className={cn('relative h-full w-full overflow-hidden rounded-xl', className)}
    >
      <div className="relative z-10 h-full w-full">{children}</div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-150"
        style={{
          opacity: active ? 1 : 0,
          background: `radial-gradient(${size}px circle at ${coords.x}px ${coords.y}px, ${spotlightColor}, transparent 75%)`,
        }}
      />
    </div>
  );
}
