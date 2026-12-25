import { CheckCircle2, Download, Layers, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getNetFxStatus, installNetFx, isTauriRuntime } from '../services/tauri';
import type { NetFxVersionStatus, ToolActionResult } from '../types';

interface NetFxPageProps {
  onLogUpdated?: () => void;
}

export function NetFxPage({ onLogUpdated }: NetFxPageProps) {
  const [items, setItems] = useState<NetFxVersionStatus[]>([]);
  const [loading, setLoading] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [result, setResult] = useState<ToolActionResult | null>(null);

  const loadStatus = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const list = await getNetFxStatus();
      setItems(list);
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        detail: null,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleInstall = async (id: string) => {
    if (installingId) return;
    setResult(null);
    setInstallingId(id);
    try {
      const res = await installNetFx(id);
      setResult(res);
      onLogUpdated?.();
      await loadStatus();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        detail: null,
      });
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          .NET Framework
        </h1>
        <button
          type="button"
          onClick={loadStatus}
          disabled={loading || Boolean(installingId)}
          className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-sky-500 ${loading ? 'animate-spin' : ''}`} />
          Kiểm tra
        </button>
      </div>

      {result && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs ${
            result.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {result.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-semibold">{result.message}</div>
            {result.detail && (
              <div className="mt-0.5 break-words font-mono text-[11px] opacity-85">
                {result.detail}
              </div>
            )}
          </div>
        </div>
      )}

      {!isTauriRuntime() ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Cần chạy trên Tauri Desktop (`pnpm dev:client`) để kiểm tra và cài đặt .NET Framework.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const busy = installingId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/75 px-4 py-3.5 transition hover:bg-white/95 dark:border-slate-700/60 dark:bg-slate-800/50"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800/50">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.installed
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.installed ? 'Đã cài đặt' : 'Chưa cài'}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {item.description} • {item.detail}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={item.installed || Boolean(installingId)}
                  onClick={() => void handleInstall(item.id)}
                  className="inline-flex w-[132px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  ) : item.installed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Download className="h-3.5 w-3.5 shrink-0" />
                  )}
                  {busy ? 'Đang cài...' : item.installed ? 'Hoàn tất' : 'Cài đặt'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-auto rounded-xl border border-slate-200/70 bg-white/60 px-4 py-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-700/60 dark:bg-slate-800/40 dark:text-slate-400">
        <strong>Lưu ý:</strong> <strong>.NET Framework 3.5</strong> được bật trực tiếp qua Windows Feature (DISM). Các bản <strong>4.8 / 4.8.1</strong> tải bộ cài Web chính thức từ Microsoft (<code className="font-mono">go.microsoft.com</code>) và cài đặt ngầm tự động dọn file tạm.
      </div>
    </div>
  );
}
