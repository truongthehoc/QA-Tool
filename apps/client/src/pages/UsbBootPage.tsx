import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import {
  AlertTriangle,
  CheckCircle2,
  Disc,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
  Usb,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  createWindowsBootUsb,
  inspectIsoFile,
  isTauriRuntime,
  listUsbDrives,
} from '../services/tauri';
import type {
  ActionResult,
  IsoInspectResult,
  UsbBootProgressEvent,
  UsbBootScheme,
  UsbDriveItem,
} from '../types';

interface UsbBootPageProps {
  onLogUpdated?: () => void;
}

const SCHEMES: {
  id: UsbBootScheme;
  title: string;
  subtitle: string;
  badge: string;
}[] = [
  {
    id: 'uefi_fat32',
    title: 'UEFI (GPT · FAT32)',
    subtitle: 'Tự động tách install.wim (>4GB) bằng dism. Hỗ trợ Secure Boot cho máy mới.',
    badge: 'Khuyên dùng',
  },
  {
    id: 'uefi_ntfs',
    title: 'UEFI (GPT · NTFS)',
    subtitle: 'Sao chép nhanh, không cần tách file. Hợp máy UEFI đã tắt Secure Boot.',
    badge: 'Nhanh',
  },
  {
    id: 'legacy_mbr',
    title: 'Legacy BIOS (MBR · NTFS)',
    subtitle: 'Tự ghi bootsector bootsect /nt60. Dùng cho máy đời cũ không hỗ trợ UEFI.',
    badge: 'Máy cũ',
  },
];

export function UsbBootPage({ onLogUpdated }: UsbBootPageProps) {
  const [usbDrives, setUsbDrives] = useState<UsbDriveItem[]>([]);
  const [selectedDisk, setSelectedDisk] = useState<number | null>(null);
  const [usbLoading, setUsbLoading] = useState(false);

  const [isoPath, setIsoPath] = useState('');
  const [isoInfo, setIsoInfo] = useState<IsoInspectResult | null>(null);
  const [inspectingIso, setInspectingIso] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [scheme, setScheme] = useState<UsbBootScheme>('uefi_fat32');
  const [volumeLabel, setVolumeLabel] = useState('WIN_BOOT');
  const [bypassWin11, setBypassWin11] = useState(true);
  const [bypassMsAccount, setBypassMsAccount] = useState(true);
  const [confirmedWipe, setConfirmedWipe] = useState(false);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<UsbBootProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  const loadDrives = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setUsbLoading(true);
    setError(null);
    try {
      const drives = await listUsbDrives();
      setUsbDrives(drives);
      setSelectedDisk((prev) =>
        prev !== null && drives.some((d) => d.disk_number === prev)
          ? prev
          : drives[0]?.disk_number ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUsbLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrives();
  }, [loadDrives]);

  // Listen for real-time progress events from Rust backend
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<UsbBootProgressEvent>('usb-boot-progress', (event) => {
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

  const handleInspectIso = useCallback(async (targetPath: string) => {
    const clean = targetPath.trim().replace(/^"|"$/g, '');
    if (!clean) return;
    setError(null);
    setIsoInfo(null);
    setInspectingIso(true);
    try {
      const info = await inspectIsoFile(clean);
      setIsoInfo(info);
      // Suggest NTFS if ESD > 4GB (cannot split ESD safely)
      if (info.image_file?.toLowerCase().endsWith('install.esd') && info.image_size_gb >= 3.9) {
        setScheme('uefi_ntfs');
      } else if (!info.has_efi_boot && info.has_legacy_boot) {
        setScheme('legacy_mbr');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectingIso(false);
    }
  }, []);

  // Drag & Drop .iso file support via Tauri v2 webview API
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'enter' || event.payload.type === 'over') {
          setIsDragging(true);
        } else if (event.payload.type === 'drop') {
          setIsDragging(false);
          const dropped = event.payload.paths?.[0];
          if (dropped) {
            setIsoPath(dropped);
            void handleInspectIso(dropped);
          }
        } else {
          setIsDragging(false);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [handleInspectIso]);

  const activeDrive = usbDrives.find((d) => d.disk_number === selectedDisk) ?? null;
  const isoTooLarge =
    activeDrive && isoInfo ? activeDrive.size_gb < isoInfo.size_gb + 0.5 : false;

  const canStart =
    !running &&
    isTauriRuntime() &&
    activeDrive !== null &&
    isoPath.trim().length > 0 &&
    confirmedWipe &&
    !isoTooLarge;

  const handleStart = async () => {
    if (!canStart || activeDrive === null) return;
    setError(null);
    setResult(null);
    setProgress(null);
    setRunning(true);
    try {
      const res = await createWindowsBootUsb({
        iso_path: isoPath.trim(),
        disk_number: activeDrive.disk_number,
        scheme,
        volume_label: volumeLabel.trim() || 'WIN_BOOT',
        bypass_win11_checks: bypassWin11,
        bypass_ms_account: bypassMsAccount,
      });
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        setConfirmedWipe(false);
        await loadDrives();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header */}
      <div className="glass-card shrink-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Usb className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Tạo USB Boot Windows (Phase 1)
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Hỗ trợ UEFI (GPT·FAT32 tự tách WIM), UEFI (GPT·NTFS) và Legacy BIOS (MBR·NTFS) — khóa an toàn chỉ hiện thiết bị USB rời.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={usbLoading || running}
            onClick={() => void loadDrives()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${usbLoading ? 'animate-spin' : ''}`} />
            Quét lại USB
          </button>
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="shrink-0">
          <ActionResultPanel result={result} />
        </div>
      )}

      {/* Progress panel */}
      {progress && (
        <div className="glass-card shrink-0 space-y-2 rounded-2xl border-sky-200/80 p-4 dark:border-sky-800/60">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-2 text-slate-900 dark:text-white">
              {progress.status === 'running' && (
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              )}
              {progress.status === 'success' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
              {progress.status === 'error' && (
                <AlertTriangle className="h-4 w-4 text-rose-500" />
              )}
              Bước {progress.step}/{progress.total_steps}: {progress.label}
            </span>
            <span className="font-mono text-sky-600 dark:text-sky-400">{progress.percent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                progress.status === 'error'
                  ? 'bg-rose-500'
                  : progress.status === 'success'
                    ? 'bg-emerald-500'
                    : 'bg-sky-500'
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

      {/* Step 1: Select ISO */}
      <div className="glass-card space-y-3 rounded-2xl p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Disc className="h-4 w-4 text-sky-500" />
          1. Chọn file ISO cài đặt Windows
        </div>

        <div
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${
            isDragging
              ? 'border-sky-500 bg-sky-50/90 dark:bg-sky-950/40'
              : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/40'
          }`}
        >
          <Upload className={`mb-1.5 h-6 w-6 ${isDragging ? 'text-sky-600' : 'text-slate-400'}`} />
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {isDragging ? 'Thả file .iso vào đây!' : 'Kéo thả file Windows .iso vào khung này'}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Hoặc dán đường dẫn file ISO bên dưới</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={isoPath}
            disabled={running}
            onChange={(e) => setIsoPath(e.target.value)}
            placeholder="VD: D:\ISO\Win11_24H2_x64.iso"
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-sky-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="button"
            disabled={inspectingIso || running || !isoPath.trim()}
            onClick={() => void handleInspectIso(isoPath)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {inspectingIso ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Disc className="h-3.5 w-3.5" />}
            Kiểm tra ISO
          </button>
        </div>

        {isoInfo && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">{isoInfo.file_name}</span>
              <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                {isoInfo.size_gb} GB
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  isoInfo.has_efi_boot
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {isoInfo.has_efi_boot ? 'Hỗ trợ UEFI' : 'Không thấy UEFI'}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-medium ${
                  isoInfo.has_legacy_boot
                    ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {isoInfo.has_legacy_boot ? 'Hỗ trợ Legacy' : 'Không thấy Legacy'}
              </span>
              {isoInfo.image_file && (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-mono text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                  {isoInfo.image_file} ({isoInfo.image_size_gb} GB)
                </span>
              )}
              {isoInfo.needs_wim_split && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                  Tự tách .swm khi chọn FAT32
                </span>
              )}
            </div>
            {isoInfo.warning && (
              <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {isoInfo.warning}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Select USB & Scheme */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <HardDrive className="h-4 w-4 text-emerald-500" />
            2. Chọn thiết bị USB (đã lọc an toàn)
          </div>

          {usbDrives.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
              Không tìm thấy USB nào đang cắm. Hãy cắm USB (khuyên dùng ≥ 8 GB) rồi bấm{' '}
              <strong>Quét lại USB</strong>.
            </div>
          ) : (
            <select
              value={selectedDisk ?? ''}
              disabled={running}
              onChange={(e) => {
                setSelectedDisk(Number(e.target.value));
                setConfirmedWipe(false);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {usbDrives.map((d) => (
                <option key={d.disk_number} value={d.disk_number}>
                  Disk #{d.disk_number} — {d.friendly_name} ({d.size_gb} GB)
                  {d.drive_letters ? ` [${d.drive_letters}]` : ''} · {d.partition_style}
                </option>
              ))}
            </select>
          )}

          {isoTooLarge && (
            <p className="text-[11px] font-medium text-rose-600">
              Dung lượng USB ({activeDrive?.size_gb} GB) nhỏ hơn yêu cầu của file ISO ({isoInfo?.size_gb} GB).
            </p>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Nhãn ổ USB (tối đa 11 ký tự không dấu)
            </label>
            <input
              type="text"
              maxLength={11}
              disabled={running}
              value={volumeLabel}
              onChange={(e) => setVolumeLabel(e.target.value)}
              placeholder="WIN_BOOT"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="glass-card space-y-2.5 rounded-2xl p-5">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            3. Chọn chuẩn Boot
          </div>
          {SCHEMES.map((s) => {
            const active = scheme === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={running}
                onClick={() => setScheme(s.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition ${
                  active
                    ? 'border-sky-500 bg-sky-50/80 ring-1 ring-sky-200 dark:bg-sky-950/40 dark:ring-sky-800/60'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{s.title}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {s.badge}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{s.subtitle}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 4: Win 11 options & Safety Confirm */}
      <div className="glass-card space-y-4 rounded-2xl p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Sparkles className="h-4 w-4 text-amber-500" />
          4. Tùy chọn tiện ích Windows 11 &amp; Xác nhận an toàn
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
            <input
              type="checkbox"
              disabled={running}
              checked={bypassWin11}
              onChange={(e) => setBypassWin11(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                Bypass kiểm tra Windows 11
              </div>
              <div className="text-[11px] text-slate-500">
                Bỏ qua yêu cầu TPM 2.0, Secure Boot, RAM 4GB &amp; CPU.
              </div>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
            <input
              type="checkbox"
              disabled={running}
              checked={bypassMsAccount}
              onChange={(e) => setBypassMsAccount(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                Bỏ qua bắt đăng nhập Microsoft Account
              </div>
              <div className="text-[11px] text-slate-500">
                Tạo tài khoản Local nhanh khi cài Windows 11.
              </div>
            </div>
          </label>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 dark:border-rose-900/50 dark:bg-rose-950/30">
          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
            <input
              type="checkbox"
              disabled={running || !activeDrive}
              checked={confirmedWipe}
              onChange={(e) => setConfirmedWipe(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600"
            />
            <span>
              <ShieldAlert className="mr-1 inline h-4 w-4 text-rose-600" />
              Tôi xác nhận muốn <strong>xóa sạch toàn bộ dữ liệu</strong> trên{' '}
              <strong>
                {activeDrive
                  ? `Disk #${activeDrive.disk_number} (${activeDrive.friendly_name} — ${activeDrive.size_gb} GB)`
                  : 'USB đã chọn'}
              </strong>{' '}
              để tạo USB Boot.
            </span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!canStart}
            onClick={() => void handleStart()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Usb className="h-4 w-4" />}
            {running ? 'Đang tạo USB Boot...' : 'Bắt đầu tạo USB Boot'}
          </button>
        </div>
      </div>
    </div>
  );
}
