import {
  Bluetooth,
  Camera,
  ExternalLink,
  FolderSync,
  Loader2,
  Mic,
  ShoppingBag,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  checkAndFixCameraMic,
  fixBluetoothWifi,
  fixExplorerAndIconCache,
  isTauriRuntime,
  openWindowsUtility,
  resetMicrosoftStore,
} from '../services/tauri';
import type { ActionResult } from '../types';

interface WindowsFixesPageProps {
  onLogUpdated?: () => void;
}

export function WindowsFixesPage({ onLogUpdated }: WindowsFixesPageProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (key: string, fn: () => Promise<ActionResult>) => {
    if (!isTauriRuntime() || busy) return;
    setBusy(key);
    setError(null);
    setResult(null);
    try {
      const res = await fn();
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Sửa lỗi lặt vặt Windows (1-Click)
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Khắc phục nhanh các sự cố thường gặp hằng ngày — không làm mất dữ liệu cá nhân.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 1. Explorer & Icon Cache */}
        <div className="glass-card flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
              <FolderSync className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              File Explorer / Taskbar đơ &amp; lỗi icon trắng
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Khởi động lại thanh Taskbar, dọn bộ nhớ đệm IconCache &amp; Thumbnail để ảnh xem trước và icon hiện lại bình thường.
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction('explorer', fixExplorerAndIconCache)}
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
          >
            {busy === 'explorer' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderSync className="h-4 w-4" />}
            Khởi động lại Explorer &amp; Dọn Icon
          </button>
        </div>

        {/* 2. Bluetooth & Wi-Fi */}
        <div className="glass-card flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Bluetooth className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Bluetooth / Wi-Fi mất kết nối hoặc chập chờn
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Khởi động lại dịch vụ Bluetooth (<code className="font-mono">bthserv</code>) và làm mới card Wi-Fi khi bị treo (không làm mất mật khẩu Wi-Fi).
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => void runAction('btwifi', fixBluetoothWifi)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy === 'btwifi' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
              Làm mới Bluetooth &amp; Wi-Fi
            </button>
            <button
              type="button"
              onClick={() => void openWindowsUtility('bluetooth')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Cài đặt
            </button>
          </div>
        </div>

        {/* 3. Webcam & Micro */}
        <div className="glass-card flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Camera className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Webcam / Micro không nhận khi họp Online
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Kiểm tra quyền riêng tư Camera &amp; Micro trong Windows, đồng thời khởi động lại dịch vụ <code className="font-mono">FrameServer</code> và <code className="font-mono">Audiosrv</code>.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busy)}
              onClick={() => void runAction('cammic', checkAndFixCameraMic)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy === 'cammic' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              Kiểm tra &amp; Sửa ngay
            </button>
            <button
              type="button"
              onClick={() => void openWindowsUtility('camera_privacy')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Mở quyền Camera"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void openWindowsUtility('mic_privacy')}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Mở quyền Micro"
            >
              <Mic className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 4. Microsoft Store */}
        <div className="glass-card flex flex-col justify-between rounded-2xl p-5">
          <div>
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Microsoft Store / App mặc định không mở
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Xóa bộ nhớ đệm <code className="font-mono">wsreset.exe</code> và đăng ký lại gói Microsoft Store khi bị treo hoặc không tải được ứng dụng.
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void runAction('store', resetMicrosoftStore)}
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-60"
          >
            {busy === 'store' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}
            Reset Microsoft Store
          </button>
        </div>
      </div>
    </div>
  );
}
