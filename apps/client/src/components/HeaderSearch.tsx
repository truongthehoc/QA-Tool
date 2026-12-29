import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import type { CommandPaletteItem } from './CommandPalette';

interface HeaderSearchProps {
  items: CommandPaletteItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function HeaderSearch({ items, open, onOpenChange }: HeaderSearchProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return items.slice(0, 8);
    return items.filter((item) => {
      const hay = normalize(
        `${item.label} ${item.description ?? ''} ${item.group} ${item.keywords ?? ''}`
      );
      return hay.includes(q);
    });
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
      return () => window.clearTimeout(timer);
    }
    setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onOpenChange(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [open, onOpenChange]);

  const runItem = (item: CommandPaletteItem | undefined) => {
    if (!item) return;
    onOpenChange(false);
    setQuery('');
    item.action();
  };

  return (
    <div ref={containerRef} className="relative flex items-center justify-end">
      <div
        className={`flex h-8 items-center overflow-hidden rounded-full bg-white/85 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition-all duration-200 ease-out dark:bg-slate-900/80 dark:ring-slate-700/80 ${
          open ? 'w-60 px-2.5 sm:w-72 ring-sky-300/90 dark:ring-sky-700/80' : 'w-8 justify-center'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            if (!open) {
              onOpenChange(true);
            } else {
              inputRef.current?.focus();
            }
          }}
          title="Tìm nhanh công cụ (Ctrl+K)"
          aria-label="Tìm nhanh công cụ"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sky-500 transition hover:text-sky-600"
        >
          <Search className="h-4 w-4 shrink-0" />
        </button>

        {open && (
          <>
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onOpenChange(false);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveIndex((i) => Math.max(i - 1, 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  runItem(filtered[activeIndex]);
                }
              }}
              placeholder="Tìm công cụ, sửa lỗi..."
              className="ml-1.5 min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => {
                if (query) {
                  setQuery('');
                  inputRef.current?.focus();
                } else {
                  onOpenChange(false);
                }
              }}
              aria-label={query ? 'Xóa từ khóa' : 'Đóng tìm kiếm'}
              className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Inline dropdown results */}
      {open && (
        <div className="absolute right-0 top-10 z-50 w-72 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xl backdrop-blur-md sm:w-80 dark:border-slate-700 dark:bg-slate-900/95">
          {filtered.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-400">
              Không tìm thấy công cụ phù hợp với &quot;{query}&quot;
            </div>
          ) : (
            <ul className="max-h-72 overflow-y-auto p-1.5">
              {filtered.map((item, idx) => {
                const active = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => runItem(item)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                        active
                          ? 'bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100'
                          : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-semibold">{item.label}</span>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {item.group}
                          </span>
                        </div>
                        {item.description && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {item.description}
                          </p>
                        )}
                      </div>
                      {active && (
                        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
