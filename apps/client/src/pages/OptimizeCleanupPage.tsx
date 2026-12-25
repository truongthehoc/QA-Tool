import { CheckCircle2, Globe, HardDrive, Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  isTauriRuntime,
  openDefragGui,
  openDiskCleanup,
  runCleanup,
} from '../services/tauri';
import type { CleanupRequest, CleanupResult } from '../types';

interface OptimizeCleanupPageProps {
  onLogUpdated?: () => void;
}

export function OptimizeCleanupPage({ onLogUpdated }: OptimizeCleanupPageProps) {
  const [opts, setOpts] = useState<CleanupRequest>({
    temp_files: true,
    update_cache: false,
    minidumps: false,
    error_reports: false,
    recycle_bin: false,
    dns_cache: false,
    browser: 'chrome',
    browser_cache: false,
    browser_cookies: false,
    browser_history: false,
    browser_sessions: false,
    browser_passwords: false,
  });

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CleanupResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = (key: keyof CleanupRequest) => {
    setOpts((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRunCleanup = async () => {
    if (!isTauriRuntime()) {
      setError('Cần chạy trên Tauri Desktop (`pnpm dev:client`) để dọn dẹp hệ thống.');
      return;
    }
    setError(null);
    setRunning(true);
    try {
      const res = await runCleanup(opts);
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const winItems: { key: keyof CleanupRequest; label: string }[] = [
    { key: 'temp_files', label: 'Tệp tạm thời' },
    { key: 'update_cache', label: 'Cache cập nhật' },
    { key: 'minidumps', label: 'BSOD Minidumps' },
    { key: 'error_reports', label: 'Báo cáo lỗi (WER)' },
    { key: 'recycle_bin', label: 'Dọn thùng rác' },
    { key: 'dns_cache', label: 'Bộ nhớ đệm DNS' },
  ];

  const browserItems: { key: keyof CleanupRequest; label: string }[] = [
    { key: 'browser_cache', label: 'Cache' },
    { key: 'browser_cookies', label: 'Cookies' },
    { key: 'browser_history', label: 'Lịch sử' },
    { key: 'browser_sessions', label: 'Phiên làm việc' },
    { key: 'browser_passwords', label: 'Mật khẩu' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto pr-1">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Windows & Hệ thống
        </h1>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {winItems.map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200/60 bg-white/65 px-3.5 py-2.5 text-[13px] font-medium text-slate-700 transition hover:bg-white/90 dark:border-slate-700/60 dark:bg-slate-800/45 dark:text-slate-200"
            >
              <input
                type="checkbox"
                checked={Boolean(opts[item.key])}
                onChange={() => toggle(item.key)}
                className="h-4 w-4 rounded border-slate-300 text-sky-500 focus:ring-sky-500"
              />
              {item.label}
            </label>
          ))}
        </div>
      </div>

      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          Trình duyệt
        </h2>

        <div className="mt-3 rounded-2xl border border-slate-200/70 bg-white/75 p-4 dark:border-slate-700/60 dark:bg-slate-800/45">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-500 ring-1 ring-sky-200/70 dark:bg-sky-950/60 dark:text-sky-400">
                <Globe className="h-5 w-5" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-slate-900 dark:text-white">
                  Chọn trình duyệt:
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Google Chrome, Microsoft Edge, Brave, Firefox
                </div>
              </div>
            </div>

            <select
              value={opts.browser}
              onChange={(e) =>
                setOpts((prev) => ({
                  ...prev,
                  browser: e.target.value as CleanupRequest['browser'],
                }))
              }
              className="w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="chrome">Google Chrome</option>
              <option value="edge">Microsoft Edge</option>
              <option value="brave">Brave</option>
              <option value="firefox">Firefox</option>
              <option value="none">Không dọn trình duyệt</option>
            </select>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {browserItems.map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center gap-2 text-[13px] text-slate-700 dark:text-slate-200"
              >
                <input
                  type="checkbox"
                  disabled={opts.browser === 'none'}
                  checked={Boolean(opts[item.key])}
                  onChange={() => toggle(item.key)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-500 focus:ring-sky-500 disabled:opacity-40"
                />
                {item.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Action Buttons (fixed equal width) */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunCleanup()}
          className="inline-flex w-[164px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
          )}
          {running ? 'Đang dọn...' : 'Dọn dẹp ngay'}
        </button>

        <button
          type="button"
          onClick={() => openDiskCleanup().catch((e) => setError(String(e)))}
          className="inline-flex w-[164px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
        >
          <HardDrive className="h-3.5 w-3.5 shrink-0" />
          Disk Cleanup
        </button>

        <button
          type="button"
          onClick={() => openDefragGui().catch((e) => setError(String(e)))}
          className="inline-flex w-[164px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <HardDrive className="h-3.5 w-3.5 shrink-0 text-sky-500" />
          Tối ưu ổ đĩa
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {result.message}
          </div>
          {result.steps.length > 0 && (
            <ul className="mt-2.5 space-y-1 pl-6 text-emerald-700 dark:text-emerald-200">
              {result.steps.map((s, i) => (
                <li key={`${s.label}-${i}`} className="list-disc">
                  <strong>{s.label}:</strong> {s.detail}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
