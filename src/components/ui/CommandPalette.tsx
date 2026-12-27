import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

import {
  Book as BookIcon,
  FlaskConical,
  Search,
  Users,
} from 'lucide-react';

import { getBooks } from '@/services/books';
import { getLabManuals } from '@/services/labManuals';
import { getMembers } from '@/services/members';
import { canAccessView, getAllowedViews } from '@/lib/permissions';
import { navItemMap } from '@/lib/navigation';
import { cn } from '@/utils';
import type {
  BookWithDetails,
  Profile,
  ProfileWithMember,
  ViewId,
} from '@/types';
import type { LabManual } from '@/services/labManuals';

interface CommandPaletteProps {
  profile: Profile;
  onNavigate: (viewId: ViewId) => void;
}

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 200;
const MAX_RESULTS = 5;

type CommandGroup = 'pages' | 'books' | 'labManuals' | 'members';

interface CommandItem {
  group: CommandGroup;
  id: string;
  viewId: ViewId;
  label: string;
  hint?: string;
  icon: ComponentType<{ className?: string }>;
}

type SearchResults = {
  books: BookWithDetails[];
  labManuals: LabManual[];
  members: ProfileWithMember[];
};

export function CommandPalette({
  profile,
  onNavigate,
}: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searchResults, setSearchResults] = useState<SearchResults>({
    books: [],
    labManuals: [],
    members: [],
  });

  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    setSearchResults({ books: [], labManuals: [], members: [] });
  }, []);

  const membersAllowed = canAccessView(profile.role, 'members');
  const allowedViews = getAllowedViews(profile.role);

  const items = useMemo<CommandItem[]>(() => {
    const result: CommandItem[] = [];

    for (const viewId of allowedViews) {
      const nav = navItemMap[viewId];
      result.push({
        group: 'pages',
        id: viewId,
        viewId,
        label: nav.label,
        icon: nav.icon,
      });
    }

    if (query.trim().length >= MIN_QUERY_LENGTH) {
      for (const book of searchResults.books.slice(0, MAX_RESULTS)) {
        const authorNames = book.authors
          .map((author) => author.name)
          .join(', ');
        result.push({
          group: 'books',
          id: book.id,
          viewId: 'books',
          label: book.title,
          hint: (authorNames || book.isbn) ?? undefined,
          icon: BookIcon,
        });
      }

      for (const manual of searchResults.labManuals.slice(0, MAX_RESULTS)) {
        result.push({
          group: 'labManuals',
          id: manual.id,
          viewId: 'lab-manual',
          label: manual.title,
          hint: manual.subject_code || undefined,
          icon: FlaskConical,
        });
      }

      if (membersAllowed) {
        for (const member of searchResults.members.slice(0, MAX_RESULTS)) {
          result.push({
            group: 'members',
            id: member.id,
            viewId: 'members',
            label: member.full_name,
            hint: member.email ?? undefined,
            icon: Users,
          });
        }
      }
    }

    return result;
  }, [allowedViews, membersAllowed, query, searchResults]);

  const searchHits =
    searchResults.books.length +
    searchResults.labManuals.length +
    (membersAllowed ? searchResults.members.length : 0);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key === 'k'
      ) {
        event.preventDefault();
        setOpen((current) => !current);
        return;
      }

      if (open && event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, close]);

  useEffect(() => {
    if (!open) {
      inputRef.current?.blur();
      return;
    }

    inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    if (!open || query.trim().length < MIN_QUERY_LENGTH) {
      setSearchResults({ books: [], labManuals: [], members: [] });
      return;
    }

    const trimmed = query.trim().toLowerCase();

    debounceRef.current = setTimeout(async () => {
      const results: SearchResults = {
        books: [],
        labManuals: [],
        members: [],
      };

      await Promise.all([
        (async () => {
          try {
            const books = await getBooks();
            results.books = books.filter((book) => {
              const haystack = [
                book.title,
                ...book.authors.map((author) => author.name),
                book.isbn ?? '',
              ]
                .join(' ')
                .toLowerCase();
              return haystack.includes(trimmed);
            });
          } catch {
            // Search is best-effort; leave the group empty on failure.
          }
        })(),
        (async () => {
          try {
            const manuals = await getLabManuals();
            results.labManuals = manuals.filter((manual) => {
              const haystack = `${manual.title} ${manual.subject_code}`
                .toLowerCase();
              return haystack.includes(trimmed);
            });
          } catch {
            // Search is best-effort; leave the group empty on failure.
          }
        })(),
        ...(membersAllowed
          ? [
              (async () => {
                try {
                  const members = await getMembers();
                  results.members = members.filter((member) => {
                    const haystack = `${member.full_name} ${
                      member.email ?? ''
                    }`.toLowerCase();
                    return haystack.includes(trimmed);
                  });
                } catch {
                  // Search is best-effort; leave the group empty on failure.
                }
              })(),
            ]
          : []),
      ]);

      setSearchResults(results);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
    }, [open, query, membersAllowed]);

  const handleDialogKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((current) =>
          current >= items.length - 1 ? current : current + 1,
        );
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((current) => (current <= 0 ? 0 : current - 1));
        return;
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        const item = items[activeIndex];
        if (item) {
          close();
          onNavigate(item.viewId);
        }
        return;
      }
    },
    [activeIndex, items, close, onNavigate],
  );

  const handleBackdropClick = useCallback(
    (event: ReactMouseEvent) => {
      if (event.target === backdropRef.current) {
        close();
      }
    },
    [close],
  );

  function groupTitle(group: CommandGroup): string {
    switch (group) {
      case 'pages':
        return 'Pages';
      case 'books':
        return 'Books';
      case 'labManuals':
        return 'Lab Manuals';
      case 'members':
        return 'Members';
    }
  }

  if (!open) {
    return null;
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:p-6"
      onKeyDown={handleDialogKeyDown}
    >
      <div
        ref={backdropRef}
        className="fixed inset-0 bg-black/30 backdrop-blur-[2px]"
        onClick={handleBackdropClick}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-md sm:max-w-lg max-h-[85vh] rounded-xl border border-line bg-white text-ink-primary shadow-elevated flex flex-col overflow-hidden"
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-line bg-white/95">
          <Search className="h-5 w-5 text-brand-primary shrink-0" />
          <input
            ref={inputRef}
            type="search"
            aria-label="Search"
            placeholder="Search books, lab manuals, members…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="flex-1 bg-transparent text-ink-primary placeholder-ink-muted/60 outline-none text-sm"
          />
        </div>

        <div className="overflow-y-auto flex-1">
          {items.length > 0 ? (
            items.map((item, index) => {
              const isFirstOfGroup =
                index === 0 ||
                items[index - 1].group !== item.group;
              const isActive = index === activeIndex;
              const Icon = item.icon;

              return (
                <>
                  {isFirstOfGroup && (
                    <h3
                      key={`group-${item.group}`}
                      className="px-4 py-2 text-xs font-semibold text-ink-muted uppercase tracking-wider"
                    >
                      {groupTitle(item.group)}
                    </h3>
                  )}

                  <button
                    key={`item-${item.group}-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => {
                      onNavigate(item.viewId);
                      close();
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 px-3 py-2 text-sm transition-colors text-ink-primary',
                      isActive
                        ? 'bg-primary/5 text-brand-primary'
                        : 'hover:bg-surface-bone',
                    )}
                  >
                    <Icon className="h-4 w-5 shrink-0 text-brand-primary" />
                    <span className="truncate">{item.label}</span>
                    {item.hint && (
                      <span className="ml-auto shrink-0 text-xs text-ink-muted">
                        {item.hint}
                      </span>
                    )}
                  </button>
                </>
              );
            })
          ) : (
            <div className="px-4 py-8 text-center text-xs text-ink-muted">
              No pages available
            </div>
          )}

          {query.trim().length >= MIN_QUERY_LENGTH && searchHits === 0 && (
            <div className="px-4 py-4 text-center text-xs text-ink-muted">
              No results
            </div>
          )}
        </div>

        <footer className="px-4 py-3 border-t border-line bg-white/80">
          <p className="text-xs text-ink-muted text-center">
            {'↑↓ Navigate · Enter Select · Esc Close'}
          </p>
        </footer>
      </div>
    </div>
  );
}
