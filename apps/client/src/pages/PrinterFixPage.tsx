import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Info,
  Loader2,
  Network,
  Printer,
  RefreshCw,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ActionResult, PrinterHealthResponse, StepStatus, SystemInfoResponse } from '../types';
import { buildPrinterFixLogPayload } from '../services/logPayload';
import {
  checkRepairServices,
  fixLanPrinterErrors,
  fixPrinterErrorCode,
  getPrinterServiceStatus,
  isTauriRuntime,
  openBackupsDir,
  openDevicesPrinters,
  resetPrintSpooler,
  restartLanServices,
} from '../services/tauri';

interface PrinterFixPageProps {
  clientVersion: string;
  systemInfo: SystemInfoResponse | null;
  onLogUpdated?: () => void;
}

type ActionKey =
  | 'reset_spooler'
  | 'fix_lan_printer_errors'
  | 'check_repair_services'
  | 'restart_lan_services'
  | 'open_devices_printers'
  | 'fix_error_code';

const PRINTER_ERROR_OPTIONS: { code: string; label: string; hint: string }[] = [
  { code: '0x000006d9', label: '0x000006d9 (Firewall Svc)', hint: 'Bật BFE, mpssvc và rule File & Printer Sharing.' },
  { code: '0x000003e3', label: '0x000003e3 (SMB Share)', hint: 'Bật AllowInsecureGuestAuth và khởi động lại SMB.' },
  { code: '0x00000012', label: '0x00000012 (Credential)', hint: 'Mở Credential Manager & hỗ trợ SMB Share.' },
  { code: '0x000003eb', label: '0x000003eb (Spool Folder)', hint: 'Tạo lại thư mục Spool, cấp quyền icacls và dọn file kẹt.' },
  { code: '0x00000771', label: '0x00000771 (Registry)', hint: 'Backup Registry & áp dụng các khóa RPC/LAN.' },
  { code: 'policy_prevent', label: 'Policy Connection Prevents', hint: 'Gỡ chặn PointAndPrint và chạy gpupdate /force.' },
  { code: 'comm_error', label: 'Communication Error', hint: 'Reset Spooler, flush DNS và restart dịch vụ LAN.' },
  { code: 'cannot_connect', label: 'Cannot Connect', hint: 'Sửa tường lửa + Registry LAN + dịch vụ chia sẻ.' },
  { code: 'all_in_one', label: 'All-In-One Fix (Fix All)', hint: 'Chạy toàn bộ các bước backup & sửa lỗi phổ biến.' },
  { code: 'clear_queue', label: 'Xóa hàng đợi in', hint: 'Dừng Spooler, xóa file kẹt và khởi động lại.' },
];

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

export function PrinterFixPage({ clientVersion, systemInfo, onLogUpdated }: PrinterFixPageProps) {
  const [health, setHealth] = useState<PrinterHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<ActionKey | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [history, setHistory] = useState<ActionResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedCode, setSelectedCode] = useState<string>('0x000006d9');

  const activeErrorOption =
    PRINTER_ERROR_OPTIONS.find((o) => o.code === selectedCode) ?? PRINTER_ERROR_OPTIONS[0];

  const loadHealth = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setHealthLoading(true);
    try {
      const res = await getPrinterServiceStatus();
      setHealth(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const executeAction = async (key: ActionKey, runner: () => Promise<ActionResult>) => {
    setError(null);
    setRunningAction(key);
    try {
      const result = await runner();
      void buildPrinterFixLogPayload(result, clientVersion, systemInfo);
      setLastResult(result);
      setHistory((prev) => [result, ...prev].slice(0, 8));
      onLogUpdated?.();
      if (key !== 'open_devices_printers') {
        await loadHealth();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningAction(null);
    }
  };

  const handleOpenBackups = async () => {
    try {
      await openBackupsDir();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const busy = runningAction !== null;

  return (
    <div className="grid grid-cols-1 gap-4 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* CENTER ZONE: Status + 1-Click Actions */}
      <div className="min-w-0 space-y-4 xl:overflow-y-auto xl:pr-1">
        {/* Top Row: 3 Live Health Status Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {['Spooler', 'RPCSS'].map((svcName) => {
            const svc = health?.services.find(
              (s) => s.name.toLowerCase() === svcName.toLowerCase()
            );
            const running = svc?.status === 'Running';
            return (
              <div
                key={svcName}
                className="glass-card flex items-center justify-between rounded-2xl px-4 py-3.5"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Dịch vụ {svcName}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    {svc ? svc.status : '—'}
                  </div>
                  <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                    StartType: {svc?.start_type ?? '—'}
                  </div>
                </div>
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    svc
                      ? running
                        ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                        : 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                      : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      svc
                        ? running
                          ? 'bg-emerald-500 animate-pulse'
                          : 'bg-rose-500'
                        : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  />
                </span>
              </div>
            );
          })}

          <div className="glass-card flex items-center justify-between rounded-2xl px-4 py-3.5">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                File kẹt trong Spool
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                {health ? `${health.stuck_files_count} file` : '—'}
              </div>
              <div className="truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                spool\PRINTERS\*
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-500 dark:bg-sky-950/60 dark:text-sky-400">
              <Printer className="h-4.5 w-4.5" />
            </div>
          </div>
        </div>

        {/* Action Panel */}
        <section className="glass-card rounded-2xl p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h1 className="inline-flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Printer className="h-4.5 w-4.5 text-sky-500" />
              Sửa lỗi máy in (1-Click)
            </h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenBackups}
                className="inline-flex w-[140px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
              >
                <FolderOpen className="h-3.5 w-3.5 text-sky-500" />
                Backup Registry
              </button>
              <button
                type="button"
                onClick={loadHealth}
                disabled={healthLoading}
                className="inline-flex w-[140px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-sky-500 ${healthLoading ? 'animate-spin' : ''}`}
                />
                Kiểm tra
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Targeted Error Code Fixer */}
          <div className="mb-3 rounded-xl border border-sky-200/80 bg-sky-50/55 p-3.5 dark:border-sky-800/60 dark:bg-sky-950/30">
            <label
              htmlFor="printer-error-code"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Chọn mã lỗi bạn đang gặp phải:
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="printer-error-code"
                value={selectedCode}
                disabled={busy}
                onChange={(e) => setSelectedCode(e.target.value)}
                className="min-w-[220px] flex-1 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 shadow-xs outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {PRINTER_ERROR_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  executeAction('fix_error_code', () => fixPrinterErrorCode(selectedCode))
                }
                className="inline-flex w-[140px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {runningAction === 'fix_error_code' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wrench className="h-3.5 w-3.5" />
                )}
                Khắc phục
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {activeErrorOption.hint}
            </p>
          </div>

          {/* 4 Sleek Action Rows */}
          <div className="space-y-2.5">
            {/* 1. Reset Spooler */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/75 px-4 py-3 transition hover:bg-white/95 dark:border-slate-700/60 dark:bg-slate-800/50 dark:hover:bg-slate-800/80">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800/50">
                  <Printer className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                    1. Reset Print Spooler & xóa lệnh in kẹt
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    Dừng Spooler, xóa file kẹt trong <code className="font-mono">spool\PRINTERS\*</code> rồi khởi động lại.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeAction('reset_spooler', resetPrintSpooler)}
                className="inline-flex w-[140px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {runningAction === 'reset_spooler' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Chạy ngay
              </button>
            </div>

            {/* 2. Fix LAN Registry */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/75 px-4 py-3 transition hover:bg-white/95 dark:border-slate-700/60 dark:bg-slate-800/50 dark:hover:bg-slate-800/80">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 ring-1 ring-violet-200/70 dark:bg-violet-950/60 dark:text-violet-400 dark:ring-violet-800/50">
                  <Wrench className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                    2. Fix lỗi chia sẻ máy in LAN (Registry)
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    Tự backup Registry và sửa mã lỗi <code className="font-mono">0x0000011b</code>, <code className="font-mono">0x00000709</code>, <code className="font-mono">0x0000007c</code>.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeAction('fix_lan_printer_errors', fixLanPrinterErrors)}
                className="inline-flex w-[140px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {runningAction === 'fix_lan_printer_errors' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wrench className="h-3.5 w-3.5" />
                )}
                Backup & Fix
              </button>
            </div>

            {/* 3. Check & Repair Services */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/75 px-4 py-3 transition hover:bg-white/95 dark:border-slate-700/60 dark:bg-slate-800/50 dark:hover:bg-slate-800/80">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-800/50">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                    3. Kiểm tra & bật dịch vụ Spooler / RPCSS
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    Đảm bảo Spooler đặt ở Automatic & Running, kiểm tra dịch vụ nền RPCSS.
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => executeAction('check_repair_services', checkRepairServices)}
                className="inline-flex w-[140px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
              >
                {runningAction === 'check_repair_services' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Kiểm tra & Sửa
              </button>
            </div>

            {/* 4. LAN Services & Devices */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/75 px-4 py-3 transition hover:bg-white/95 dark:border-slate-700/60 dark:bg-slate-800/50 dark:hover:bg-slate-800/80">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/70 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-800/50">
                  <Network className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                    4. Tiện ích mạng LAN & Devices & Printers
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    Restart LanmanWorkstation, LanmanServer, FDResPub, fdPHost hoặc mở máy in.
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => executeAction('restart_lan_services', restartLanServices)}
                  className="inline-flex w-[140px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {runningAction === 'restart_lan_services' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-sky-500" />
                  )}
                  Restart LAN
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => executeAction('open_devices_printers', openDevicesPrinters)}
                  className="inline-flex w-[140px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-sky-500" />
                  Devices
                </button>
              </div>
            </div>
          </div>

          {/* Compact Security Note */}
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200/70 bg-amber-50/75 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Fix chia sẻ LAN hạ mức xác thực RPC in ấn nội bộ. Tool luôn tự động backup Registry tại{' '}
              <code className="font-mono">%APPDATA%\ITSupportTool\backups\</code> trước khi chỉnh sửa.
            </span>
          </div>
        </section>
      </div>

      {/* RIGHT ZONE: Live Execution Result & History */}
      <aside className="glass-card flex max-h-[calc(100vh-88px)] flex-col overflow-hidden rounded-2xl p-5 xl:h-full xl:max-h-none xl:min-h-0">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Kết quả thực thi
          </h2>
          {lastResult && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {lastResult.duration_ms} ms
            </span>
          )}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
          {!lastResult ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/50 px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900/30">
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-500 dark:bg-sky-950/60 dark:text-sky-400">
                <Printer className="h-5 w-5" />
              </div>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Chưa có thao tác nào
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Chọn 1 tác vụ bên trái để xem log chi tiết từng bước.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                  lastResult.ok
                    ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50/90 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
                }`}
              >
                {lastResult.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span className="font-medium leading-snug">{lastResult.message}</span>
              </div>

              {lastResult.backup_path && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-[11px] dark:border-slate-700 dark:bg-slate-800/60">
                  <span className="truncate font-mono text-slate-600 dark:text-slate-300" title={lastResult.backup_path}>
                    {lastResult.backup_path}
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenBackups}
                    className="shrink-0 font-semibold text-sky-600 hover:underline dark:text-sky-400"
                  >
                    Mở
                  </button>
                </div>
              )}

              <ul className="space-y-2">
                {lastResult.steps.map((step, i) => (
                  <li
                    key={`${step.label}-${i}`}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-white/75 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    {stepIcon(step.status)}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-100">
                        {step.label}
                      </div>
                      <div className="mt-0.5 break-words text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        {step.detail}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {history.length > 1 && (
          <div className="mt-3 border-t border-slate-200/70 pt-3 dark:border-slate-700/60">
            <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Lịch sử phiên ({history.length})
            </div>
            <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
              {history.slice(1).map((item, idx) => (
                <button
                  key={`${item.action_name}-${idx}`}
                  type="button"
                  onClick={() => setLastResult(item)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] transition hover:bg-white/70 dark:hover:bg-slate-800/60"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    {item.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                    )}
                    <span className="truncate">{item.action_name}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    {item.duration_ms}ms
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
