import { useEffect, useState } from 'react';

interface NumberTickerProps {
  value: number | string | null | undefined;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

function easeOutCubic(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function toNumber(value: number | string | null | undefined): number {
  if (value == null) return 0;
  const num =
    typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(num) ? num : 0;
}

export function NumberTicker({
  value,
  duration = 550,
  decimals = 0,
  prefix = '',
  suffix = '',
  className = '',
}: NumberTickerProps) {
  const target = toNumber(value);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    setCurrent(0);

    if (target === 0) {
      return () => {
        cancelled = true;
      };
    }

    const startTime = performance.now();

    const step = (now: number) => {
      if (cancelled) return;

      const t = Math.min((now - startTime) / duration, 1);
      const eased = easeOutCubic(t);
      setCurrent(target * eased);

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setCurrent(target);
      }
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [target, duration]);

  const formatted = current.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
