import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileWarning,
  FolderSearch,
  Info,
  Loader2,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import {
  checkFolderAccess,
  cleanOfficeCache,
  closeHungOfficeProcesses,
  isTauriRuntime,
  openOfficeSafeMode,
} from '../services/tauri';
import type { ActionResult, StepStatus } from '../types';

interface OfficeFixPageProps {
  onLogUpdated?: () => void;
}

type OfficeActionKey = 'kill' | 'cache' | 'access';

function stepIcon(status: StepStatus) {
  switch (status) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />;
    case 'warning':
      return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />;
    case 'error':
      return <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />;
    default:
      return <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />;
  }
}

export function OfficeFixPage({ onLogUpdated }: OfficeFixPageProps) {
  const [busy, setBusy] = useState<OfficeActionKey | null>(null);
  const [folderPath, setFolderPath] = useState('');
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (key: OfficeActionKey, fn: () => Promise<ActionResult>) => {
    setError(null);
    setBusy(key);
    try {
      const res = await fn();
      setLastResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const isBusy = busy !== null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Sửa lỗi Office &amp; File Lock
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Đóng tiến trình Office treo, xoá cache &amp; file lock tạm (<code>~$*</code>) và kiểm tra quyền thư mục / SMB share.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('kill', closeHungOfficeProcesses)}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-left transition hover:border-rose-400 disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/50"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              {busy === 'kill' ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileWarning className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Đóng tiến trình Office treo
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Buộc đóng <code>WINWORD</code>, <code>EXCEL</code>, <code>POWERPNT</code>, <code>OUTLOOK</code>, <code>ONENOTE</code> đang chạy ngầm gây khoá file.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">Đóng tiến trình →</span>
        </button>

        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('cache', cleanOfficeCache)}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-left transition hover:border-sky-400 disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/50"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
              {busy === 'cache' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Trash2 className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Xoá cache Office &amp; file lock tạm
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Dọn <code>OfficeFileCache</code>, <code>Wef</code> add-in cache và các file lock <code>~$*</code> trong <code>%TEMP%</code> &amp; <code>Templates</code>.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-sky-600 dark:text-sky-400">Dọn cache Office →</span>
        </button>
      </div>

      {/* Folder / SMB access checker */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <FolderSearch className="h-4 w-4 text-indigo-500" />
          Kiểm tra quyền thư mục / SMB Share
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Nhập đường dẫn cục bộ hoặc share mạng LAN (vd: <code>\\192.168.1.10\KeToan</code>) để kiểm tra quyền Đọc &amp; Ghi thực tế.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={folderPath}
            onChange={(e) => setFolderPath(e.target.value)}
            placeholder="\\server\share hoặc D:\DuLieu"
            className="min-w-[240px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={isBusy || !isTauriRuntime()}
            onClick={() => void runAction('access', () => checkFolderAccess(folderPath))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy === 'access' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderSearch className="h-3.5 w-3.5" />}
            Kiểm tra quyền
          </button>
        </div>
      </section>

      {/* Safe Mode shortcuts */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Mở chế độ an toàn (Safe Mode — bỏ qua Add-in lỗi)
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'word', label: 'Word /safe' },
              { key: 'excel', label: 'Excel /safe' },
              { key: 'outlook', label: 'Outlook /safe' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={!isTauriRuntime()}
              onClick={() => openOfficeSafeMode(item.key).catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {lastResult && (
        <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="mb-2 flex items-center justify-between text-sm font-semibold">
            <span className="flex items-center gap-2 text-slate-900 dark:text-white">
              {lastResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-500" />
              )}
              {lastResult.message}
            </span>
            <span className="text-[11px] font-normal text-slate-500">{lastResult.duration_ms} ms</span>
          </div>
          <ul className="space-y-1.5 border-t border-slate-100 pt-2 text-xs dark:border-slate-700/60">
            {lastResult.steps.map((step, i) => (
              <li key={i} className="flex items-start gap-2">
                {stepIcon(step.status)}
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">{step.label}</div>
                  <div className="text-slate-500 dark:text-slate-400">{step.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
