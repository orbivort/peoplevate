import { Search } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { NavItem, VisibleNavSection } from '@/components/layout/nav-config';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: VisibleNavSection[];
  onSelect: (to: string) => void;
}

/**
 * Keyboard-first destination switcher (⌘K / Ctrl+K). It filters the same
 * navigation model the sidebar renders, so labels, grouping and permissions can
 * never drift between the two.
 */
export function CommandPalette({ open, onOpenChange, sections, onSelect }: CommandPaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="top-[12%] max-h-[70vh] max-w-xl translate-y-0 gap-0 p-0"
        onOpenAutoFocus={(event) => {
          // The query field owns focus; let its own `autoFocus` apply.
          event.preventDefault();
        }}
      >
        <DialogTitle className="sr-only">Search navigation</DialogTitle>
        <DialogDescription className="sr-only">
          Type to filter destinations, then press Enter to open one.
        </DialogDescription>
        <PaletteBody sections={sections} onSelect={onSelect} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

interface PaletteBodyProps {
  sections: VisibleNavSection[];
  onSelect: (to: string) => void;
  onClose: () => void;
}

/**
 * Mounted only while the dialog is open, so query and highlight state reset for
 * free every time the palette is summoned.
 */
function PaletteBody({ sections, onSelect, onClose }: PaletteBodyProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const { groups, flat } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const nextGroups: { key: string; title?: string | undefined; items: NavItem[] }[] = [];
    const nextFlat: NavItem[] = [];

    for (const section of sections) {
      const items = section.items.filter((item) => {
        if (!needle) return true;
        const haystack = [item.label, section.title ?? '', ...(item.keywords ?? [])]
          .join(' ')
          .toLowerCase();
        return haystack.includes(needle);
      });
      if (items.length === 0) continue;
      nextGroups.push({ key: section.key, title: section.title, items });
      nextFlat.push(...items);
    }

    return { groups: nextGroups, flat: nextFlat };
  }, [query, sections]);

  useEffect(() => {
    const active = document.getElementById(`nav-option-${activeIndex}`);
    active?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const commit = (index: number) => {
    const item = flat[index];
    if (!item) return;
    onSelect(item.to);
    onClose();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (flat.length === 0) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % flat.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + flat.length) % flat.length);
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(flat.length - 1);
        break;
      case 'Enter':
        event.preventDefault();
        commit(activeIndex);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 border-b border-border px-4 pr-12">
        <Search className="size-4 shrink-0 text-ink-400" aria-hidden="true" />
        <input
          type="text"
          autoFocus
          role="combobox"
          aria-label="Search destinations"
          aria-expanded="true"
          aria-controls="nav-command-list"
          aria-activedescendant={flat.length > 0 ? `nav-option-${activeIndex}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search or jump to…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className="h-12 w-full bg-transparent text-sm text-foreground placeholder:text-ink-400 focus:outline-hidden"
        />
      </div>

      <ul
        id="nav-command-list"
        role="listbox"
        aria-label="Destinations"
        className="max-h-[48vh] overflow-y-auto p-2"
      >
        {groups.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-ink-500">
            No destination matches “{query.trim()}”.
          </li>
        )}

        {groups.map((section) => (
          <li key={section.key} className="mb-1 last:mb-0">
            {section.title && (
              <div className="px-3 pt-2 pb-1 text-2xs font-semibold tracking-wider text-ink-500 uppercase">
                {section.title}
              </div>
            )}
            <ul>
              {section.items.map((item) => {
                const index = flat.findIndex((entry) => entry.to === item.to);
                const isActive = index === activeIndex;
                const Icon = item.icon;
                return (
                  <li
                    key={item.to}
                    id={`nav-option-${index}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseMove={() => setActiveIndex(index)}
                    onClick={() => commit(index)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm',
                      isActive ? 'bg-ink-900 text-ink-50' : 'text-ink-700',
                    )}
                  >
                    <Icon
                      className={cn(
                        'size-4 shrink-0',
                        isActive ? 'text-accent-300' : 'text-ink-400',
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                    {isActive && (
                      <span className="ml-auto text-2xs text-ink-400">{section.title ?? 'Go'}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between border-t border-border px-4 py-2 text-2xs text-ink-500">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> to navigate
        </span>
        <span className="flex items-center gap-3">
          <span>
            <Kbd>↵</Kbd> to open
          </span>
          <span>
            <Kbd>esc</Kbd> to close
          </span>
        </span>
      </div>
    </>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-border bg-background px-1 py-0.5 font-mono text-2xs text-ink-600">
      {children}
    </kbd>
  );
}
