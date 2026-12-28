import {
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  activateWindowsKey,
  backupLicenseInfo,
  clearCurrentProductKey,
  exportHomeToProScript,
  getOfficeLicenseInfo,
  getWindowsLicenseInfo,
  isTauriRuntime,
  openActivationSettings,
  openBackupsDir,
  upgradeWindowsHomeToPro,
} from '../services/tauri';
import type { ActionResult, LicenseActionResult, LicenseInfo, OfficeLicenseInfo } from '../types';

interface LicensePageProps {
  onLogUpdated?: () => void;
}

export function LicensePage({ onLogUpdated }: LicensePageProps) {
  const [info, setInfo] = useState<LicenseInfo | null>(null);
  const [officeInfo, setOfficeInfo] = useState<OfficeLicenseInfo | null>(null);
  const [officeError, setOfficeError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [productKey, setProductKey] = useState('');
  const [busy, setBusy] = useState<'activate' | 'backup' | 'clear' | null>(null);
  const [result, setResult] = useState<LicenseActionResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [upgradeKey, setUpgradeKey] = useState('');
  const [useGenericKey, setUseGenericKey] = useState(true);
  const [upgradeBusy, setUpgradeBusy] = useState<'upgrade' | 'export' | null>(null);
  const [upgradeResult, setUpgradeResult] = useState<ActionResult | null>(null);

  const loadInfo = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setOfficeError(null);
    try {
      const [winData, officeRes] = await Promise.allSettled([
        getWindowsLicenseInfo(),
        getOfficeLicenseInfo(),
      ]);
      if (winData.status === 'fulfilled') {
        setInfo(winData.value);
      } else {
        setResult({
          ok: false,
          message: winData.reason instanceof Error ? winData.reason.message : String(winData.reason),
          detail: null,
        });
      }
      if (officeRes.status === 'fulfilled') {
        setOfficeInfo(officeRes.value);
      } else {
        setOfficeError(
          officeRes.reason instanceof Error ? officeRes.reason.message : String(officeRes.reason)
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  const copyText = async (field: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleCopyAll = () => {
    if (!info) return;
    const summary = [
      `Trạng thái: ${info.status_text}`,
      `Kênh phân phối: ${info.channel}`,
      `Mã sản phẩm: ${info.cid_or_id ?? 'N/A'}`,
      `5 ký tự cuối key: ${info.partial_key ? `*****-*****-*****-*****-${info.partial_key}` : 'N/A'}`,
      `Khóa OEM BIOS: ${info.oem_key ?? 'Không có'}`,
      `Hệ điều hành: ${info.windows_version} (Build ${info.windows_build})`,
      `Kiến trúc: ${info.architecture}`,
      `Ngày cài đặt: ${info.install_date ?? 'N/A'}`,
    ].join('\n');
    void copyText('all', summary);
  };

  const handleActivate = async () => {
    if (!productKey.trim() || busy) return;
    setResult(null);
    setBusy('activate');
    try {
      const res = await activateWindowsKey(productKey);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        setProductKey('');
        await loadInfo();
      }
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        detail: null,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleBackup = async () => {
    if (busy) return;
    setResult(null);
    setBusy('backup');
    try {
      const res = await backupLicenseInfo();
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        detail: null,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleClearKey = async () => {
    if (busy) return;
    const confirmed = window.confirm(
      'Bạn có chắc muốn gỡ Product Key hiện tại khỏi máy này? Chỉ thực hiện trước khi nhập khóa bản quyền mới.'
    );
    if (!confirmed) return;

    setResult(null);
    setBusy('clear');
    try {
      const res = await clearCurrentProductKey();
      setResult(res);
      onLogUpdated?.();
      await loadInfo();
    } catch (err) {
      setResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
        detail: null,
      });
    } finally {
      setBusy(null);
    }
  };

  const rows: { key: string; label: string; value: string; copyable?: boolean }[] = info
    ? [
        { key: 'channel', label: 'Kênh phân phối', value: info.channel },
        { key: 'cid', label: 'ID sản phẩm', value: info.cid_or_id ?? '—', copyable: Boolean(info.cid_or_id) },
        {
          key: 'partial',
          label: 'Khóa hiện tại',
          value: info.partial_key ? `*****-*****-*****-*****-${info.partial_key}` : '—',
          copyable: Boolean(info.partial_key),
        },
        { key: 'oem', label: 'Khóa OEM BIOS', value: info.oem_key ?? 'Không có', copyable: Boolean(info.oem_key) },
        { key: 'edition', label: 'Phiên bản OEM', value: info.windows_edition },
        { key: 'os', label: 'Hệ điều hành', value: info.windows_version },
        { key: 'build', label: 'Bản dựng', value: info.windows_build || '—' },
        {
          key: 'arch',
          label: 'Kiến trúc / Ngày cài',
          value: `${info.architecture}${info.install_date ? ` • ${info.install_date}` : ''}`,
        },
      ]
    : [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Quản lý bản quyền
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openActivationSettings().catch(() => {})}
            disabled={!isTauriRuntime()}
            className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-500" />
            Mở Settings
          </button>
          <button
            type="button"
            onClick={loadInfo}
            disabled={loading}
            className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-sky-500 ${loading ? 'animate-spin' : ''}`} />
            Kiểm tra lại
          </button>
        </div>
      </div>

      {/* Status Banner */}
      <div className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                info?.activated
                  ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'bg-amber-50 text-amber-600 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-400'
              }`}
            >
              {info?.activated ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  {info ? (info.activated ? 'Windows đã được kích hoạt' : info.status_text) : 'Đang đọc trạng thái...'}
                </span>
                {info && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300">
                    {info.channel}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {info?.product_name ?? 'Đọc từ Windows SoftwareLicensingProduct'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/60 bg-slate-50/70 px-3 py-2 dark:border-slate-700/50 dark:bg-slate-900/40">
            <div className="text-[10px] text-slate-500">Trạng thái</div>
            <div className={`text-xs font-semibold ${info?.activated ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
              {info?.status_text ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/60 bg-slate-50/70 px-3 py-2 dark:border-slate-700/50 dark:bg-slate-900/40">
            <div className="text-[10px] text-slate-500">Phương thức</div>
            <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              {info?.channel ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/60 bg-slate-50/70 px-3 py-2 dark:border-slate-700/50 dark:bg-slate-900/40">
            <div className="text-[10px] text-slate-500">Ngày cài đặt</div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {info?.install_date ?? '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200/60 bg-slate-50/70 px-3 py-2 dark:border-slate-700/50 dark:bg-slate-900/40">
            <div className="text-[10px] text-slate-500">Tình trạng</div>
            <div className={`text-xs font-semibold ${info?.activated ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
              {info ? (info.activated ? 'Hợp lệ' : 'Chưa kích hoạt') : '—'}
            </div>
          </div>
        </div>
      </div>

      {result && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-4 py-2.5 text-xs ${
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
              <div className="mt-0.5 break-all font-mono text-[11px] opacity-85">
                {result.detail}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2-Column Details + Actions */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Left: License info + Genuine activation */}
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Thông tin bản quyền
              </h2>
              <button
                type="button"
                disabled={!info}
                onClick={handleCopyAll}
                className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {copiedField === 'all' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedField === 'all' ? 'Đã sao chép' : 'Sao chép tất cả'}
              </button>
            </div>

            <dl className="divide-y divide-slate-100 text-xs dark:divide-slate-700/50">
              {rows.map((r) => (
                <div key={r.key} className="flex items-center justify-between gap-3 py-2">
                  <dt className="shrink-0 text-slate-500 dark:text-slate-400">{r.label}</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 text-right font-medium text-slate-800 dark:text-slate-100">
                    <span
                      className={`truncate ${
                        r.key === 'oem' || r.key === 'partial' || r.key === 'cid'
                          ? 'font-mono text-[11px]'
                          : ''
                      } ${r.key === 'partial' && info?.activated ? 'text-sky-600 dark:text-sky-400' : ''}`}
                    >
                      {r.value}
                    </span>
                    {r.copyable && (
                      <button
                        type="button"
                        onClick={() => void copyText(r.key, r.value)}
                        className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700"
                        title="Sao chép"
                      >
                        {copiedField === r.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
              <KeyRound className="h-4 w-4 text-sky-500" />
              Kích hoạt Windows (Product Key)
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                type="text"
                value={productKey}
                onChange={(e) => setProductKey(e.target.value.toUpperCase())}
                placeholder="Nhập khóa sản phẩm 25 ký tự"
                className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-800 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={Boolean(busy) || !productKey.trim() || !isTauriRuntime()}
                onClick={() => void handleActivate()}
                className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy === 'activate' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                Kích hoạt
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Cần kết nối internet và khóa bản quyền Windows hợp lệ (sử dụng <code className="font-mono">slmgr.vbs</code> gốc của Windows).
            </p>
          </section>
        </div>

        {/* Right: Backup & Remove current key */}
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Sao lưu thông tin bản quyền
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Lưu bản ghi trạng thái kích hoạt, kênh phân phối và thông tin phiên bản Windows ra file JSON tại <code className="font-mono">%APPDATA%\ITSupportTool\backups\license\</code>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={Boolean(busy) || !isTauriRuntime()}
                onClick={() => void handleBackup()}
                className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
              >
                {busy === 'backup' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Sao lưu
              </button>
              <button
                type="button"
                onClick={() => openBackupsDir().catch(() => {})}
                disabled={!isTauriRuntime()}
                className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5 text-sky-500" />
                Mở thư mục
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Gỡ Product Key hiện tại
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Dọn Product Key cũ khỏi Windows và xóa cache Registry (<code className="font-mono">slmgr /upk</code> & <code className="font-mono">/cpky</code>) trước khi chuyển máy hoặc nhập khóa bản quyền mới.
            </p>
            <div className="mt-3">
              <button
                type="button"
                disabled={Boolean(busy) || !isTauriRuntime()}
                onClick={() => void handleClearKey()}
                className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {busy === 'clear' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Gỡ key cũ
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Microsoft Office License Section */}
      <section className="rounded-2xl border border-slate-200/70 bg-white/80 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Bản quyền Microsoft Office
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Đọc phiên bản Click-to-Run &amp; trạng thái kích hoạt từ <code className="font-mono">ospp.vbs /dstatus</code>.
            </p>
          </div>
          {officeInfo?.version && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              v{officeInfo.version} {officeInfo.architecture ? `(${officeInfo.architecture})` : ''}
            </span>
          )}
        </div>

        {!isTauriRuntime() ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chạy trên Tauri Desktop (Windows) để kiểm tra bản quyền Office.
          </p>
        ) : officeError ? (
          <p className="text-xs text-rose-600 dark:text-rose-400">{officeError}</p>
        ) : !officeInfo ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Đang kiểm tra bản quyền Office...</p>
        ) : !officeInfo.installed ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Không phát hiện Microsoft Office được cài đặt trên máy này.
          </p>
        ) : officeInfo.entries.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Đã cài Office ({officeInfo.product_release_ids || 'ClickToRun'}), nhưng chưa tìm thấy bản ghi license từ <code className="font-mono">ospp.vbs</code> (có thể đang dùng Microsoft 365 đăng nhập tài khoản).
          </p>
        ) : (
          <div className="space-y-2.5">
            {officeInfo.entries.map((entry, idx) => {
              const badge =
                entry.status === 'licensed'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : entry.status === 'grace'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
              return (
                <div
                  key={`${entry.license_name}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 px-3.5 py-2.5 text-xs dark:border-slate-700/60 dark:bg-slate-900/40"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {entry.license_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {entry.license_description}
                      {entry.partial_key ? ` · Key cuối: ${entry.partial_key}` : ''}
                      {entry.remaining_grace ? ` · Còn lại: ${entry.remaining_grace}` : ''}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge}`}>
                    {entry.status_text}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Windows Home -> Pro Upgrade */}
      <section className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Nâng cấp Windows Home → Pro (chính hãng)
            </h2>
          </div>
          {info?.windows_edition && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Hiện tại: {info.windows_edition}
            </span>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400">
          Dùng lệnh chính thức <code className="font-mono">changepk.exe</code> của Microsoft để chuyển phiên bản Home lên Pro.
          Key chuyển phiên bản công khai (<code className="font-mono">VK7JG-NPHTM-C97JM-9MPGT-3V66T</code>) chỉ đổi Edition — sau khi khởi động lại, hãy kích hoạt bằng bản quyền Pro hợp lệ của bạn.
        </p>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={useGenericKey}
            onChange={(e) => setUseGenericKey(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Dùng key chuyển phiên bản công khai của Microsoft (khuyên dùng nếu kích hoạt bằng Digital License)
        </label>

        {!useGenericKey && (
          <input
            type="text"
            value={upgradeKey}
            onChange={(e) => setUpgradeKey(e.target.value.toUpperCase())}
            placeholder="Nhập Windows Pro Key: XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={upgradeBusy !== null || (!useGenericKey && !upgradeKey.trim())}
            onClick={async () => {
              if (
                !window.confirm(
                  'Hãy lưu toàn bộ công việc đang mở. Quá trình nâng cấp Windows Home → Pro sẽ cần khởi động lại máy. Tiếp tục?'
                )
              ) {
                return;
              }
              setUpgradeBusy('upgrade');
              setUpgradeResult(null);
              try {
                const res = await upgradeWindowsHomeToPro(
                  useGenericKey ? null : upgradeKey.trim(),
                  useGenericKey
                );
                setUpgradeResult(res);
                onLogUpdated?.();
              } catch (err) {
                setUpgradeResult({
                  ok: false,
                  action_name: 'upgrade_windows_home_to_pro',
                  message: err instanceof Error ? err.message : String(err),
                  steps: [],
                  duration_ms: 0,
                  backup_path: null,
                });
              } finally {
                setUpgradeBusy(null);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {upgradeBusy === 'upgrade' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowUpCircle className="h-3.5 w-3.5" />
            )}
            Chạy nâng cấp Home → Pro
          </button>

          <button
            type="button"
            disabled={upgradeBusy !== null}
            onClick={async () => {
              setUpgradeBusy('export');
              setUpgradeResult(null);
              try {
                const res = await exportHomeToProScript();
                setUpgradeResult(res);
                onLogUpdated?.();
              } catch (err) {
                setUpgradeResult({
                  ok: false,
                  action_name: 'export_home_to_pro_script',
                  message: err instanceof Error ? err.message : String(err),
                  steps: [],
                  duration_ms: 0,
                  backup_path: null,
                });
              } finally {
                setUpgradeBusy(null);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {upgradeBusy === 'export' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5" />
            )}
            Xuất file script .bat
          </button>
        </div>

        {upgradeResult && <ActionResultPanel result={upgradeResult} />}
      </section>
    </div>
  );
}
