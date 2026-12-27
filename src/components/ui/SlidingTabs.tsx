import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
} from 'react';

interface Tab {
  id: string;
  label: string;
  count?: number;
  icon?: ComponentType<{ className?: string }>;
}

interface SlidingTabsProps {
  tabs: Tab[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function SlidingTabs({
  tabs,
  activeId,
  onChange,
  className,
}: SlidingTabsProps) {
  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
  }>({ left: 0, width: 0 });

  const updateIndicator = useCallback(() => {
    const tab = tabRefs.current.get(activeId);
    if (!tab || !tablistRef.current) {
      return;
    }
    setIndicator({
      left: tab.offsetLeft,
      width: tab.offsetWidth,
    });
  }, [activeId]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [tabs, activeId, updateIndicator]);

  useLayoutEffect(() => {
    window.addEventListener('resize', updateIndicator);
    return () => {
      window.removeEventListener('resize', updateIndicator);
    };
  }, [updateIndicator]);

  return (
    <div
      ref={tablistRef}
      role="tablist"
      className={`
        relative inline-flex items-center gap-1 rounded-lg border border-line
        bg-surface-bone px-2 py-1
        ${className ?? ''}
      `}
    >
      <div className="flex items-stretch">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === activeId;

          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) {
                  tabRefs.current.set(tab.id, el);
                }
              }}
              role="tab"
              aria-selected={isActive}
              id={`sliding-tab-${tab.id}`}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`
                relative z-10 flex items-center gap-2 px-3 py-2 text-sm
                font-medium whitespace-nowrap transition-colors rounded-md
                ${isActive ? 'text-brand-primary' : 'text-ink-muted'}
              `}
            >
              {Icon && <Icon className="h-4 w-4 shrink-0" />}
              {tab.label}
              {tab.count != null && (
                <span className="ml-1 text-xs text-ink-muted">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tabs.length > 0 && (
        <div
          className="absolute top-1 bottom-1 left-0 z-0 flex items-center
            rounded-lg bg-white shadow-sm transition-all duration-200
            ease-out pointer-events-none"
          style={{
            left: indicator.left,
            width: indicator.width,
          }}
        />
      )}
    </div>
  );
}
