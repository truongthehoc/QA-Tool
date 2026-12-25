import { Loader2, RefreshCw, Rocket, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pagination } from '../components/Pagination';
import { getStartupItems, isTauriRuntime, setStartupItemEnabled } from '../services/tauri';
import type { StartupItem } from '../types';

interface OptimizeStartupPageProps {
  onLogUpdated?: () => void;
}

export function OptimizeStartupPage({ onLogUpdated }: OptimizeStartupPageProps) {
  const [items, setItems] = useState<StartupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const timerRef = useRef<number | null>(null);

  const showNotice = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setNotice(null);
      timerRef.current = null;
    }, 3000);
  };

  const loadStartup = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const list = await getStartupItems();
      setItems(list);
    } catch (err) {
      showNotice(false, err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStartup();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [loadStartup]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) => it.name.toLowerCase().includes(q) || it.command.toLowerCase().includes(q)
    );
  }, [items, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  const handleToggle = async (item: StartupItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await setStartupItemEnabled(item.scope, item.name, !item.enabled);
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, enabled: res.enabled } : it))
      );
      showNotice(res.ok, res.message);
      onLogUpdated?.();
    } catch (err) {
      showNotice(false, err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Khởi chạy cùng hệ thống
        </h1>
        <button
          type="button"
          onClick={loadStartup}
          disabled={loading}
          className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-sky-500 ${loading ? 'animate-spin' : ''}`} />
          Tải lại
        </button>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium shadow-xs ${
            notice.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo tên hoặc đường dẫn khởi chạy..."
          className="w-full rounded-xl border border-slate-200/80 bg-white/90 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-700/70 dark:bg-slate-900/60">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
          <span>Ứng dụng ({filtered.length})</span>
          <span>Trạng thái</span>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
          {loading && items.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Đang tải danh sách khởi động...
            </div>
          ) : paginated.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              <Rocket className="mx-auto mb-1.5 h-6 w-6 text-slate-300 dark:text-slate-600" />
              Không tìm thấy mục khởi động nào.
            </div>
          ) : (
            paginated.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 transition hover:bg-sky-50/40 dark:hover:bg-slate-800/50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800/50">
                      <Rocket className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                          {item.name}
                        </span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          {item.scope}
                        </span>
                      </div>
                      <div
                        className="mt-0.5 truncate font-mono text-[11px] text-slate-400"
                        title={item.command}
                      >
                        {item.command}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.enabled}
                    disabled={Boolean(busyId)}
                    onClick={() => void handleToggle(item)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-wait disabled:opacity-70 ${
                      item.enabled ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white shadow-sm transition-transform ${
                        item.enabled ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    >
                      {isBusy && <Loader2 className="h-3 w-3 animate-spin text-sky-500" />}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <Pagination
          page={safePage}
          pageSize={pageSize}
          total={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}
