import { Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getWindowsToggles, isTauriRuntime, setWindowsToggle } from '../services/tauri';
import type { WindowsToggleItem } from '../types';

interface OptimizeWindowsPageProps {
  onLogUpdated?: () => void;
}

export function OptimizeWindowsPage({ onLogUpdated }: OptimizeWindowsPageProps) {
  const [items, setItems] = useState<WindowsToggleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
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

  const loadToggles = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const list = await getWindowsToggles();
      setItems(list);
    } catch (err) {
      showNotice(false, err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadToggles();
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [loadToggles]);

  const handleToggle = async (item: WindowsToggleItem) => {
    if (busyKey) return;
    const next = !item.enabled;
    setBusyKey(item.key);
    try {
      const res = await setWindowsToggle(item.key, next);
      setItems((prev) =>
        prev.map((it) => (it.key === item.key ? { ...it, enabled: res.enabled } : it))
      );
      showNotice(res.ok, res.message);
      onLogUpdated?.();
    } catch (err) {
      showNotice(false, err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Hệ thống
        </h1>
        <button
          type="button"
          onClick={loadToggles}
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

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-xl border border-slate-200/70 bg-white/60 dark:border-slate-700 dark:bg-slate-800/50"
            />
          ))}
        </div>
      ) : !isTauriRuntime() ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-xs text-amber-800">
          Cần chạy trên Tauri Desktop (`pnpm dev:client`) để đọc và thay đổi cấu hình Windows.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((item) => {
            const isBusy = busyKey === item.key;
            return (
              <div
                key={item.key}
                className="flex items-center gap-3.5 rounded-xl border border-slate-200/60 bg-white/65 px-4 py-3 transition hover:bg-white/90 dark:border-slate-700/60 dark:bg-slate-800/45 dark:hover:bg-slate-800/75"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.enabled}
                  disabled={Boolean(busyKey)}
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

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-100">
                    {item.label}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {item.description}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
