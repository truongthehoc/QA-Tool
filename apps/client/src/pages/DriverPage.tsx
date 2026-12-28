import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  checkDriverUpdates,
  installDriverUpdates,
  isTauriRuntime,
  openDriverUtility,
  scanSystemDrivers,
} from '../services/tauri';
import type { ActionResult, AvailableDriverUpdate, DriverScanResult } from '../types';

interface DriverPageProps {
  onLogUpdated?: () => void;
}

export function DriverPage({ onLogUpdated }: DriverPageProps) {
  const [scan, setScan] = useState<DriverScanResult | null>(null);
  const [updates, setUpdates] = useState<AvailableDriverUpdate[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const handleScanAll = async () => {
    if (!isTauriRuntime()) {
      setError('Vui lòng chạy trên ứng dụng Desktop (Windows) để quét phần cứng và driver.');
      return;
    }
    setError(null);
    setResult(null);
    setScanning(true);
    setCheckingUpdates(true);
    setCheckedOnce(false);
    try {
      const scanRes = await scanSystemDrivers();
      setScan(scanRes);
      setScanning(false);

      const updRes = await checkDriverUpdates();
      setUpdates(updRes);
      setSelectedIds(new Set(updRes.map((u) => u.update_id)));
      setCheckedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
      setCheckingUpdates(false);
    }
  };

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleInstallSelected = async () => {
    if (selectedIds.size === 0 || installing) return;
    setError(null);
    setResult(null);
    setInstalling(true);
    try {
      const res = await installDriverUpdates(Array.from(selectedIds));
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        const remaining = await checkDriverUpdates().catch(() => []);
        setUpdates(remaining);
        setSelectedIds(new Set(remaining.map((u) => u.update_id)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Quét &amp; Cập nhật Driver chính hãng
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tự nhận diện hãng máy / mainboard, tìm driver WHQL mới qua Windows Update và mở đúng trang tải chính thức của hãng.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={scanning || checkingUpdates}
          onClick={() => void handleScanAll()}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
        >
          {scanning || checkingUpdates ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          {scanning
            ? 'Đang quét phần cứng...'
            : checkingUpdates
              ? 'Đang tìm bản driver...'
              : scan
                ? 'Quét lại'
                : 'Quét máy & Tìm Driver'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      {/* Detected Vendor */}
      {scan && (
        <div className="glass-card rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Thông tin máy đã nhận diện ({scan.scanned_at})
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {scan.vendor.manufacturer} — {scan.vendor.model}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Serial/Service Tag:{' '}
                  <strong className="font-mono">{scan.vendor.serial_number || 'N/A'}</strong>
                </span>
                {scan.vendor.motherboard && (
                  <span>
                    Mainboard: <strong>{scan.vendor.motherboard}</strong>
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void openDriverUtility(scan.vendor.support_url)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở {scan.vendor.vendor_label}
              </button>
              <button
                type="button"
                onClick={() => void openDriverUtility('wu_optional')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Optional Updates
              </button>
              <button
                type="button"
                onClick={() => void openDriverUtility('devmgmt')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Settings2 className="h-3.5 w-3.5" />
                Device Manager
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Available Official Driver Updates */}
      {(checkedOnce || checkingUpdates) && (
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Bản cập nhật Driver chính hãng (Windows Update)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nguồn driver WHQL ký số bởi Microsoft &amp; OEM — an toàn hơn công cụ bên thứ 3.
              </p>
            </div>
            {updates.length > 0 && (
              <button
                type="button"
                disabled={installing || selectedIds.size === 0}
                onClick={() => void handleInstallSelected()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {installing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {installing ? 'Đang tải & cài...' : `Cài đặt (${selectedIds.size}) driver`}
              </button>
            )}
          </div>

          {checkingUpdates ? (
            <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              Đang kiểm tra Windows Update (có thể mất 10–30 giây)...
            </div>
          ) : updates.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Không có bản driver mới nào chờ cập nhật qua Windows Update. Bạn vẫn có thể mở trang hãng ở trên để kiểm tra BIOS/chipset mới nhất.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/60 rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
              {updates.map((upd) => (
                <label
                  key={upd.update_id}
                  className="flex cursor-pointer items-start justify-between gap-3 px-3.5 py-3 text-xs transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(upd.update_id)}
                      onChange={() => toggleId(upd.update_id)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{upd.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {upd.driver_class}
                        {upd.manufacturer ? ` · ${upd.manufacturer}` : ''}
                        {upd.version_date ? ` · ${upd.version_date}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {upd.size_mb > 0 ? `${upd.size_mb} MB` : 'Nhỏ'}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Problem devices */}
      {scan && scan.problem_devices.length > 0 && (
        <div className="glass-card rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            Thiết bị đang thiếu driver / báo lỗi ({scan.problem_devices.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {scan.problem_devices.map((dev, idx) => (
              <div
                key={`${dev.device_name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-amber-900 dark:text-amber-200">
                    {dev.device_name}
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-400">
                    {dev.device_class} {dev.manufacturer ? `· ${dev.manufacturer}` : ''}
                  </div>
                </div>
                <span className="shrink-0 rounded bg-amber-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                  {dev.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Key installed drivers */}
      {scan && scan.key_drivers.length > 0 && (
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            Driver chính đang cài ({scan.key_drivers.length})
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/60 rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
            {scan.key_drivers.map((drv, idx) => (
              <div
                key={`${drv.device_class}-${drv.device_name}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {drv.device_name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {drv.device_class} {drv.manufacturer ? `· ${drv.manufacturer}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {drv.driver_version || '—'}
                  </span>
                  {drv.driver_date && (
                    <span className="text-[11px] text-slate-400">{drv.driver_date}</span>
                  )}
                  {drv.is_signed && (
                    <span title="Driver đã ký số">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
