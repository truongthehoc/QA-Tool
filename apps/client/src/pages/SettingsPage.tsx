import {
  ArrowUpCircle,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pagination } from '../components/Pagination';
import { API_BASE_URL } from '../services/logPayload';
import {
  clearLocalLogs,
  getRecentLogs,
  isTauriRuntime,
  openAppDataDir,
  openBackupsDir,
} from '../services/tauri';
import type { LocalLogEntry } from '../types';

interface SettingsPageProps {
  clientVersion: string;
  logTick: number;
  checkingUpdate?: boolean;
  updateStatusMessage?: string | null;
  onCheckUpdate?: () => void;
}

function levelBadge(level: LocalLogEntry['level']): string {
  switch (level) {
    case 'success':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'warning':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300';
    case 'error':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function SettingsPage({
  clientVersion,
  logTick,
  checkingUpdate = false,
  updateStatusMessage = null,
  onCheckUpdate,
}: SettingsPageProps) {
  const [logs, setLogs] = useState<LocalLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, safePage, pageSize]);

  const loadLogs = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const items = await getRecentLogs(100);
      setLogs(items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, logTick]);

  const handleClear = async () => {
    await clearLocalLogs();
    setLogs([]);
    setNotice('Đã xóa toàn bộ nhật ký cục bộ.');
    setTimeout(() => setNotice(null), 2000);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Cài đặt & Nhật ký cục bộ
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Cấu hình giao diện và log gọn nhẹ được lưu tại <code className="font-mono text-xs">%APPDATA%\ITSupportTool\</code>.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Auto-Update */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cập nhật ứng dụng (Auto-Update)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Phiên bản hiện tại: <code className="font-mono font-medium">v{clientVersion}</code>
              {updateStatusMessage ? ` — ${updateStatusMessage}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onCheckUpdate}
            disabled={checkingUpdate || !onCheckUpdate}
            className="inline-flex w-[160px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checkingUpdate ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : (
              <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            {checkingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}
          </button>
        </div>
      </section>

      {/* Environment & Storage */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Thông tin cấu hình ứng dụng
        </h2>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
            <dt className="text-slate-500 dark:text-slate-400">Phiên bản Client</dt>
            <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
              v{clientVersion} (Phase V0.5 Queue)
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
            <dt className="text-slate-500 dark:text-slate-400">VITE_API_BASE_URL</dt>
            <dd className="mt-0.5 truncate font-mono font-medium text-slate-900 dark:text-slate-100">
              {API_BASE_URL || '(Chưa thiết lập trong .env)'}
            </dd>
          </div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openAppDataDir().catch(() => {})}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Mở thư mục AppData
          </button>
          <button
            type="button"
            onClick={() => openBackupsDir().catch(() => {})}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Mở thư mục Backup Registry
          </button>
        </div>
      </section>

      {/* Local logs */}
      <section className="flex min-h-[260px] flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Nhật ký cục bộ gần đây ({logs.length})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadLogs}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Tải lại
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Xóa log
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {logs.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              Chưa có nhật ký cục bộ.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedLogs.map((entry, idx) => (
                <li key={`${entry.timestamp}-${idx}`} className="px-4 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${levelBadge(entry.level)}`}>
                      {entry.level}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {entry.source}.{entry.action}
                    </span>
                    <span className="ml-auto text-[11px] text-slate-400">
                      {new Date(entry.timestamp).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-200">{entry.message}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Pagination
          page={safePage}
          pageSize={pageSize}
          total={logs.length}
          totalPages={totalPages}
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </section>
    </div>
  );
}
