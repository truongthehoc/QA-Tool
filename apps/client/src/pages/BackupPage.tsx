import { listen } from '@tauri-apps/api/event';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Disc,
  ExternalLink,
  FolderOpen,
  HardDrive,
  History,
  ListChecks,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  createRestorePoint,
  createStandardBackup,
  createSystemImageBackup,
  createVhdxBackup,
  deleteWindowsBackupFile,
  exportWimWinpeKit,
  getBackupOverview,
  getWindowsImageOverview,
  isTauriRuntime,
  openBackupUtility,
  openDisk2vhdDownload,
  readBackupMetadataApps,
} from '../services/tauri';
import type {
  ActionResult,
  BackupOverview,
  BackupProgressEvent,
  WindowsImageBackupItem,
  WindowsImageOverview,
} from '../types';

interface BackupPageProps {
  onLogUpdated?: () => void;
}

type BackupTab = 'vhdx' | 'wim' | 'classic';

function getParentDir(fullPath: string): string {
  const idx = Math.max(fullPath.lastIndexOf('\\'), fullPath.lastIndexOf('/'));
  return idx > 0 ? fullPath.slice(0, idx) : fullPath;
}

export function BackupPage({ onLogUpdated }: BackupPageProps) {
  const [activeTab, setActiveTab] = useState<BackupTab>('vhdx');
  const [overview, setOverview] = useState<BackupOverview | null>(null);
  const [imgOverview, setImgOverview] = useState<WindowsImageOverview | null>(null);
  const [loading, setLoading] = useState(false);

  const [targetDrive, setTargetDrive] = useState('');
  const [vhdxName, setVhdxName] = useState('');
  const [wimName, setWimName] = useState('');
  const [disk2vhdExe, setDisk2vhdExe] = useState('');

  // Classic tab state
  const [rpLabel, setRpLabel] = useState('QA AIO Tool - Truoc khi sua may');
  const [includeDrivers, setIncludeDrivers] = useState(true);
  const [includeWifi, setIncludeWifi] = useState(true);
  const [includeLicense, setIncludeLicense] = useState(true);

  const [busy, setBusy] = useState<'rp' | 'std' | 'img' | 'vhdx' | 'wim' | 'del' | null>(null);
  const [progress, setProgress] = useState<BackupProgressEvent | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // App preview modal
  const [appsModalTitle, setAppsModalTitle] = useState<string | null>(null);
  const [appsModalList, setAppsModalList] = useState<string[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    try {
      const [base, img] = await Promise.all([
        getBackupOverview(),
        getWindowsImageOverview(),
      ]);
      setOverview(base);
      setImgOverview(img);

      const nonSystem = base.drives.find((d) => !d.is_system && d.file_system.toUpperCase() === 'NTFS')
        ?? base.drives.find((d) => !d.is_system);
      setTargetDrive((prev) => prev || nonSystem?.letter || '');
      setVhdxName((prev) => prev || img.suggested_vhdx_name);
      setWimName((prev) => prev || img.suggested_wim_name);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<BackupProgressEvent>('windows-backup-progress', (event) => {
      setProgress(event.payload);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const nonSystemDrives = useMemo(
    () => overview?.drives.filter((d) => !d.is_system) ?? [],
    [overview]
  );

  const selectedDriveObj = overview?.drives.find((d) => d.letter === targetDrive) ?? null;
  const requiredSpaceGb = imgOverview ? Math.round(imgOverview.system_used_gb * 1.15 * 10) / 10 : 0;
  const notEnoughSpace =
    selectedDriveObj && !selectedDriveObj.is_system && requiredSpaceGb > 0
      ? selectedDriveObj.free_gb < requiredSpaceGb
      : false;
  const notNtfs =
    selectedDriveObj && selectedDriveObj.file_system.toUpperCase() !== 'NTFS';

  const copyCommand = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedCmd(key);
      window.setTimeout(() => setCopiedCmd(null), 1600);
    });
  };

  const handleVhdxBackup = async () => {
    if (!targetDrive || selectedDriveObj?.is_system) {
      setError('Vui lòng chọn ổ đĩa khác ổ C: (VD: D:, E: hoặc ổ cứng gắn ngoài).');
      return;
    }
    setBusy('vhdx');
    setError(null);
    setResult(null);
    setProgress(null);
    try {
      const res = await createVhdxBackup({
        targetDrive,
        customName: vhdxName.trim() || null,
        disk2vhdExe: disk2vhdExe.trim() || null,
      });
      setResult(res);
      onLogUpdated?.();
      if (res.ok) await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleExportWimKit = async () => {
    if (!targetDrive || selectedDriveObj?.is_system) {
      setError('Vui lòng chọn ổ đĩa khác ổ C: để lưu bộ công cụ chụp/bung .wim.');
      return;
    }
    setBusy('wim');
    setError(null);
    setResult(null);
    try {
      const res = await exportWimWinpeKit({
        targetDrive,
        customName: wimName.trim() || null,
      });
      setResult(res);
      onLogUpdated?.();
      if (res.ok) await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteBackup = async (item: WindowsImageBackupItem) => {
    const ok = window.confirm(
      `Bạn có chắc muốn xóa file backup "${item.name}" (${item.size_gb} GB) khỏi ${item.drive}?`
    );
    if (!ok) return;
    setBusy('del');
    setError(null);
    setResult(null);
    try {
      const res = await deleteWindowsBackupFile(item.path);
      setResult(res);
      onLogUpdated?.();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleViewApps = async (item: WindowsImageBackupItem) => {
    if (!item.metadata_path) return;
    setAppsModalTitle(item.name);
    setAppsModalList([]);
    setAppsLoading(true);
    try {
      const apps = await readBackupMetadataApps(item.metadata_path);
      setAppsModalList(apps);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setAppsModalTitle(null);
    } finally {
      setAppsLoading(false);
    }
  };

  const handleRestorePoint = async () => {
    setBusy('rp');
    setError(null);
    setResult(null);
    try {
      const res = await createRestorePoint(rpLabel);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) await loadAll();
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

  const driverRestoreCmd = 'pnputil /add-driver ".\\Drivers\\*.inf" /subdirs /install';
  const wifiRestoreCmd =
    'Get-ChildItem ".\\WiFi\\*.xml" | ForEach-Object { netsh wlan add profile filename="$($_.FullName)" }';

  const renderDrivePicker = (onlyNonSystem: boolean) => {
    const list = onlyNonSystem ? nonSystemDrives : overview?.drives ?? [];
    if (list.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-4 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          Không tìm thấy phân vùng nào khác ổ C:. Hãy cắm ổ cứng gắn ngoài / USB NTFS rồi bấm{' '}
          <strong>Làm mới</strong>.
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {list.map((d) => {
          const active = targetDrive === d.letter;
          return (
            <button
              key={d.letter}
              type="button"
              disabled={busy !== null}
              onClick={() => setTargetDrive(d.letter)}
              className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                active
                  ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-800/50'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                <span>
                  {d.letter} ({d.label})
                </span>
                {d.is_system ? (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    OS
                  </span>
                ) : (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      d.file_system.toUpperCase() === 'NTFS'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    {d.file_system}
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Trống <strong>{d.free_gb}</strong> / {d.total_gb} GB
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  const renderBackupList = (items: WindowsImageBackupItem[]) => {
    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
          Chưa tìm thấy file backup nào trong thư mục <code className="font-mono">QA_WindowsBackups\</code> trên các ổ đĩa khác ổ C:.
        </div>
      );
    }
    return (
      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white/80 dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900/40">
        {items.map((item) => (
          <div
            key={item.path}
            className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all font-bold text-slate-900 dark:text-white">
                  {item.name}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                    item.kind === 'vhdx'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  }`}
                >
                  .{item.kind}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {item.size_gb} GB
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Ổ {item.drive}</span>
                <span>{item.created_at}</span>
                {item.motherboard && <span>MB: {item.motherboard}</span>}
                {item.hostname && <span>PC: {item.hostname}</span>}
                {item.apps_count !== null && <span>{item.apps_count} phần mềm</span>}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {item.has_metadata && item.metadata_path && (
                <button
                  type="button"
                  onClick={() => void handleViewApps(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                >
                  <ListChecks className="h-3.5 w-3.5" />
                  Xem App
                </button>
              )}
              <button
                type="button"
                onClick={() => void openBackupUtility(getParentDir(item.path))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Mở
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleDeleteBackup(item)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="glass-card space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Sao lưu &amp; Khôi phục Windows nâng cao
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Tạo 1 file backup nóng (.vhdx) ngay trong Windows, xuất bộ chụp/bung chuẩn nén (.wim) cho WinPE hoặc sao lưu cấu hình nhanh.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading || busy !== null}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('vhdx');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'vhdx'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Backup nóng 1 file (.vhdx)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('wim');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'wim'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300'
            }`}
          >
            <Disc className="h-3.5 w-3.5" />
            Chuẩn nén .wim (WinPE / USB Boot)
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('classic');
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'classic'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Restore Point &amp; Cấu hình
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      {progress && (
        <div className="glass-card space-y-2 rounded-2xl border-emerald-200/80 p-4 dark:border-emerald-800/60">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-2 text-slate-900 dark:text-white">
              {progress.status === 'running' && (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              )}
              {progress.status === 'success' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
              {progress.status === 'error' && (
                <AlertTriangle className="h-4 w-4 text-rose-500" />
              )}
              Bước {progress.step}/{progress.total_steps}: {progress.label}
            </span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400">
              {progress.percent}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress.status === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {progress.detail && (
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {progress.detail}
            </p>
          )}
        </div>
      )}

      {/* TAB 1: Hot VHDX Backup */}
      {activeTab === 'vhdx' && (
        <div className="space-y-4">
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Chụp nóng Windows + App ra 1 file .vhdx (Microsoft Disk2VHD)
              </h2>
              {imgOverview && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Ổ C đang dùng: {imgOverview.system_used_gb} GB
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Chụp toàn bộ ổ <code className="font-mono">C:</code> ngay khi Windows đang chạy (không cần khởi động lại), hỗ trợ cả{' '}
              <strong>Windows Home &amp; Pro</strong>. File được lưu gọn tại{' '}
              <code className="font-mono">&lt;Ổ đích&gt;\QA_WindowsBackups\</code> kèm danh sách phần mềm đã cài.
            </p>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Chọn ổ lưu (khóa an toàn: chỉ hiện ổ khác ổ C:)
              </div>
              {renderDrivePicker(true)}
            </div>

            {(notNtfs || notEnoughSpace) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                {notNtfs && 'Ổ đang chọn không phải định dạng NTFS (không lưu được file > 4 GB). '}
                {notEnoughSpace &&
                  `Dung lượng trống có thể không đủ (cần tối thiểu ~${requiredSpaceGb} GB theo dung lượng ổ C: đang dùng).`}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Tên file backup (tự đặt theo Mainboard / Windows / ngày)
                </label>
                <input
                  type="text"
                  value={vhdxName}
                  disabled={busy !== null}
                  onChange={(e) => setVhdxName(e.target.value)}
                  placeholder="QA_WinBackup_B660M_Win11_20261230.vhdx"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Đường dẫn disk2vhd64.exe (để trống = tự tải)
                  </label>
                  <button
                    type="button"
                    onClick={() => void openDisk2vhdDownload()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    Tải thủ công <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
                <input
                  type="text"
                  value={disk2vhdExe}
                  disabled={busy !== null}
                  onChange={(e) => setDisk2vhdExe(e.target.value)}
                  placeholder={
                    imgOverview?.disk2vhd_found
                      ? `Đã có sẵn: ${imgOverview.disk2vhd_path}`
                      : 'Tự tải từ Microsoft Sysinternals khi chạy'
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {imgOverview?.disk2vhd_found
                  ? '✓ Đã có sẵn công cụ Microsoft Disk2VHD trên máy.'
                  : 'Khi chạy lần đầu, công cụ sẽ tự tải Disk2VHD chính chủ từ Microsoft (~1 MB).'}
              </div>
              <button
                type="button"
                disabled={busy !== null || !targetDrive || Boolean(selectedDriveObj?.is_system) || Boolean(notNtfs)}
                onClick={() => void handleVhdxBackup()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === 'vhdx' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                {busy === 'vhdx' ? 'Đang tạo file backup...' : 'Bắt đầu sao lưu 1 file (.vhdx)'}
              </button>
            </div>
          </div>

          <div className="glass-card space-y-3 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              2. Các bản Backup hiện có trên máy ({imgOverview?.backups.length ?? 0})
            </h2>
            {renderBackupList(imgOverview?.backups ?? [])}
          </div>
        </div>
      )}

      {/* TAB 2: WIM WinPE Kit */}
      {activeTab === 'wim' && (
        <div className="space-y-4">
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              1. Xuất bộ công cụ chụp &amp; bung 1 file .wim (dùng trong WinPE / USB Boot)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              File <code className="font-mono">.wim</code> nén gọn nhất bằng <code className="font-mono">DISM</code>, có thể{' '}
              <strong>bung lại siêu nhanh (5–10 phút)</strong> hoặc <strong>chép đè vào USB Boot Windows</strong> thay cho{' '}
              <code className="font-mono">sources\install.wim</code> để cài lại máy khác ra đúng bản Windows + App sạch.
            </p>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Chọn ổ lưu bộ script WinPE &amp; file .wim (khác ổ C:)
              </div>
              {renderDrivePicker(true)}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tên file .wim dự kiến
              </label>
              <input
                type="text"
                value={wimName}
                disabled={busy !== null}
                onChange={(e) => setWimName(e.target.value)}
                placeholder="QA_WinBackup_B660M_Win11_20261230.wim"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy !== null || !targetDrive || Boolean(selectedDriveObj?.is_system)}
                onClick={() => void handleExportWimKit()}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === 'wim' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Disc className="h-4 w-4" />}
                Xuất bộ script chụp &amp; bung .wim (WinPE)
              </button>
            </div>
          </div>

          <div className="glass-card space-y-3 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <BookOpen className="h-4 w-4 text-indigo-500" />
              Quy trình chụp &amp; khôi phục .wim chuẩn IT
            </div>
            <ol className="list-decimal space-y-1.5 pl-4 text-xs text-slate-700 dark:text-slate-300">
              <li>Cài Windows + Office + các phần mềm cần thiết thật sạch, sau đó bấm nút xuất bộ script ở trên.</li>
              <li>Khởi động máy vào <strong>WinPE / USB Boot</strong> (đã có trong mục <em>Tạo USB Boot</em>).</li>
              <li>Mở thư mục <code className="font-mono">&lt;Ổ đích&gt;\QA_WindowsBackups\WinPE_Kit_...\</code> và chạy <strong>CAPTURE_WIN_WINPE.bat</strong> để nén ổ C: thành 1 file <code className="font-mono">.wim</code>.</li>
              <li>Sau này khi máy lỗi: vào lại WinPE, format ổ C: và chạy <strong>RESTORE_WIN_WINPE.bat</strong> — toàn bộ Windows + App sẽ quay lại sạch sẽ.</li>
            </ol>
          </div>

          <div className="glass-card space-y-3 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              2. Các file .wim / .esd hiện có
            </h2>
            {renderBackupList((imgOverview?.backups ?? []).filter((b) => b.kind === 'wim' || b.kind === 'esd'))}
          </div>
        </div>
      )}

      {/* TAB 3: Classic Restore Point, Standard Backup & wbadmin */}
      {activeTab === 'classic' && (
        <div className="space-y-4">
          {/* 1. System Restore Point */}
          <div className="glass-card space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  1. Tạo System Restore Point (Nhanh, trước khi sửa lỗi)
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
              <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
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
            )}
          </div>

          {/* 2. Standard Backup & wbadmin */}
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              2. Sao lưu Driver / Wi-Fi / License &amp; Full System Image (wbadmin)
            </h2>
            {renderDrivePicker(false)}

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
                Tạo Backup chuẩn (Driver + Wi-Fi + App)
              </button>

              <button
                type="button"
                disabled={busy !== null || !targetDrive || Boolean(selectedDriveObj?.is_system)}
                onClick={() => void handleSystemImage()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                {busy === 'img' ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
                Full System Image (wbadmin)
              </button>

              <button
                type="button"
                onClick={() => void openBackupUtility('sdclt')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Mở Backup &amp; Restore (Windows)
              </button>
            </div>

            <div className="space-y-1.5 pt-2">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Lệnh khôi phục nhanh Driver &amp; Wi-Fi:
              </div>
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
        </div>
      )}

      {/* Modal: Preview installed apps in backup */}
      {appsModalTitle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-700">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  Phần mềm trong bản backup
                </h3>
                <p className="truncate font-mono text-[11px] text-slate-500">{appsModalTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setAppsModalTitle(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {appsLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang đọc danh sách phần mềm...
                </div>
              ) : appsModalList.length === 0 ? (
                <p className="text-xs text-slate-500">Không có dữ liệu phần mềm.</p>
              ) : (
                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                  {appsModalList.map((app, i) => (
                    <li
                      key={`${app}-${i}`}
                      className="rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-800/60"
                    >
                      {app}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
