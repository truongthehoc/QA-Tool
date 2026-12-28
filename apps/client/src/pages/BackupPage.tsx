import {
  BookOpen,
  Check,
  Copy,
  FolderOpen,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  createRestorePoint,
  createStandardBackup,
  createSystemImageBackup,
  getBackupOverview,
  isTauriRuntime,
  openBackupUtility,
} from '../services/tauri';
import type { ActionResult, BackupOverview } from '../types';

interface BackupPageProps {
  onLogUpdated?: () => void;
}

export function BackupPage({ onLogUpdated }: BackupPageProps) {
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [targetDrive, setTargetDrive] = useState('');
  const [rpLabel, setRpLabel] = useState('QA AIO Tool - Truoc khi sua may');
  const [includeDrivers, setIncludeDrivers] = useState(true);
  const [includeWifi, setIncludeWifi] = useState(true);
  const [includeLicense, setIncludeLicense] = useState(true);
  const [busy, setBusy] = useState<'rp' | 'std' | 'img' | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getBackupOverview();
      setOverview(data);
      const nonSystem = data.drives.find((d) => !d.is_system);
      setTargetDrive((prev) => prev || nonSystem?.letter || data.drives[0]?.letter || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyCommand = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedCmd(key);
      window.setTimeout(() => setCopiedCmd(null), 1600);
    });
  };

  const handleRestorePoint = async () => {
    setBusy('rp');
    setError(null);
    setResult(null);
    try {
      const res = await createRestorePoint(rpLabel);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleStandardBackup = async () => {
    if (!targetDrive) {
      setError('Vui lòng chọn ổ đĩa đích để lưu bản backup.');
      return;
    }
    setBusy('std');
    setError(null);
    setResult(null);
    try {
      const res = await createStandardBackup({
        targetDrive,
        includeDrivers,
        includeWifi,
        includeLicense,
      });
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleSystemImage = async () => {
    if (!targetDrive) {
      setError('Vui lòng chọn ổ đĩa khác ổ hệ thống (ví dụ D: hoặc ổ cứng ngoài).');
      return;
    }
    setBusy('img');
    setError(null);
    setResult(null);
    try {
      const res = await createSystemImageBackup(targetDrive);
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const selectedDriveObj = overview?.drives.find((d) => d.letter === targetDrive) ?? null;

  const driverRestoreCmd = 'pnputil /add-driver ".\\Drivers\\*.inf" /subdirs /install';
  const wifiRestoreCmd =
    'Get-ChildItem ".\\WiFi\\*.xml" | ForEach-Object { netsh wlan add profile filename="$($_.FullName)" }';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Backup Windows chuẩn &amp; Hướng dẫn khôi phục
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tạo điểm khôi phục nhanh, sao lưu Driver/Wi-Fi/Bản quyền/Danh sách App hoặc tạo Full System Image bằng công cụ chuẩn của Windows.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới ổ đĩa
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      {/* 1. System Restore Point */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              1. Tạo System Restore Point (Nhanh, khuyến nghị trước khi sửa lỗi)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void openBackupUtility('rstrui')}
            className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            Mở System Restore (rstrui.exe) →
          </button>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={rpLabel}
            onChange={(e) => setRpLabel(e.target.value)}
            placeholder="Tên điểm khôi phục..."
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void handleRestorePoint()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
          >
            {busy === 'rp' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Tạo Restore Point
          </button>
        </div>

        {overview && overview.restore_points.length > 0 && (
          <div className="space-y-1 pt-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Các điểm khôi phục hiện có ({overview.restore_points.length}):
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {overview.restore_points.map((rp) => (
                <div
                  key={rp.sequence_number}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] dark:bg-slate-800/50"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    #{rp.sequence_number} — {rp.description}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {rp.restore_point_type} · {rp.creation_time}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Standard Backup & Full System Image */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            2. Chọn ổ đĩa đích &amp; Tạo bản Backup
          </h2>
          {result?.backup_path && (
            <button
              type="button"
              onClick={() => void openBackupUtility(result.backup_path!)}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Mở thư mục vừa tạo
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {overview?.drives.map((d) => {
            const active = targetDrive === d.letter;
            return (
              <button
                key={d.letter}
                type="button"
                onClick={() => setTargetDrive(d.letter)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                  <span>
                    {d.letter} ({d.label})
                  </span>
                  {d.is_system && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      OS
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Trống <strong>{d.free_gb}</strong> / {d.total_gb} GB · {d.file_system}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeDrivers}
              onChange={(e) => setIncludeDrivers(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            Driver bên thứ 3 (pnputil)
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeWifi}
              onChange={(e) => setIncludeWifi(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            Hồ sơ Wi-Fi &amp; mật khẩu
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={includeLicense}
              onChange={(e) => setIncludeLicense(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            Bản quyền Windows &amp; Key OEM
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy !== null || !targetDrive}
            onClick={() => void handleStandardBackup()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy === 'std' ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
            Tạo Backup chuẩn (Driver + Wi-Fi + App + Guide)
          </button>

          <button
            type="button"
            disabled={busy !== null || !targetDrive || Boolean(selectedDriveObj?.is_system)}
            onClick={() => void handleSystemImage()}
            title={
              selectedDriveObj?.is_system
                ? 'Hãy chọn ổ đĩa khác ổ hệ thống (D:, E:, USB/HDD ngoài)'
                : 'Tạo bản ghost/System Image chuẩn Windows (wbadmin)'
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
          >
            {busy === 'img' ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
            Tạo Full System Image (wbadmin)
          </button>

          <button
            type="button"
            onClick={() => void openBackupUtility('sdclt')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Mở Backup &amp; Restore (Windows)
          </button>
        </div>
      </div>

      {/* 3. Built-in Restore Guide */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <BookOpen className="h-4 w-4 text-indigo-500" />
          Hướng dẫn khôi phục (Restore)
        </div>

        <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="font-semibold text-slate-900 dark:text-white">
              Cách A: Khôi phục nhanh bằng System Restore Point
            </div>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4">
              <li>Nhấn <strong>Win + R</strong>, gõ <code className="font-mono">rstrui.exe</code> rồi Enter (hoặc bấm nút mở ở mục 1).</li>
              <li>Chọn điểm khôi phục đã tạo → <strong>Next</strong> → <strong>Finish</strong>.</li>
              <li>Máy sẽ tự khởi động lại và quay về trạng thái hệ thống trước đó (không mất tài liệu cá nhân).</li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="font-semibold text-slate-900 dark:text-white">
              Cách B: Khôi phục Driver &amp; Wi-Fi từ thư mục Backup chuẩn
            </div>
            <p className="mt-1">Mở <strong>PowerShell (Admin)</strong> ngay trong thư mục backup và chạy:</p>
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-100">
                <span className="truncate">{driverRestoreCmd}</span>
                <button
                  type="button"
                  onClick={() => copyCommand('drv', driverRestoreCmd)}
                  className="shrink-0 text-slate-300 hover:text-white"
                  title="Copy lệnh"
                >
                  {copiedCmd === 'drv' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-100">
                <span className="truncate">{wifiRestoreCmd}</span>
                <button
                  type="button"
                  onClick={() => copyCommand('wifi', wifiRestoreCmd)}
                  className="shrink-0 text-slate-300 hover:text-white"
                  title="Copy lệnh"
                >
                  {copiedCmd === 'wifi' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="font-semibold text-slate-900 dark:text-white">
              Cách C: Khôi phục Full System Image (WindowsImageBackup)
            </div>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4">
              <li>Cắm ổ đĩa chứa thư mục <code className="font-mono">WindowsImageBackup</code> vào máy.</li>
              <li>Giữ phím <strong>Shift</strong> khi bấm <strong>Restart</strong> (hoặc vào Settings → System → Recovery → Restart now).</li>
              <li>Chọn <strong>Troubleshoot → Advanced options → System Image Recovery</strong>.</li>
              <li>Chọn bản image mới nhất và làm theo hướng dẫn trên màn hình để khôi phục toàn bộ ổ C:.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
