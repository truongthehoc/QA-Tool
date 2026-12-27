import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  cleanBrowserCache,
  getDigitalCertificates,
  isTauriRuntime,
  openCertManager,
  openInternetOptions,
  resetProxyAndTls,
} from '../services/tauri';
import type { ActionResult, CertificateItem, StepStatus } from '../types';

interface SigningPageProps {
  onLogUpdated?: () => void;
}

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

export function SigningPage({ onLogUpdated }: SigningPageProps) {
  const [certs, setCerts] = useState<CertificateItem[]>([]);
  const [certsLoading, setCertsLoading] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [browsers, setBrowsers] = useState<string[]>(['chrome', 'edge', 'firefox']);
  const [busy, setBusy] = useState<'cache' | 'proxy' | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);

  const loadCerts = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setCertsLoading(true);
    setCertError(null);
    try {
      const data = await getDigitalCertificates();
      setCerts(data);
    } catch (err) {
      setCertError(err instanceof Error ? err.message : String(err));
    } finally {
      setCertsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCerts();
  }, [loadCerts]);

  const toggleBrowser = (key: string) => {
    setBrowsers((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleCleanCache = async () => {
    if (busy || browsers.length === 0) return;
    setBusy('cache');
    try {
      const res = await cleanBrowserCache(browsers);
      setLastResult(res);
      onLogUpdated?.();
    } catch (err) {
      setCertError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleResetProxyTls = async () => {
    if (busy) return;
    setBusy('proxy');
    try {
      const res = await resetProxyAndTls();
      setLastResult(res);
      onLogUpdated?.();
    } catch (err) {
      setCertError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const expiringCount = certs.filter((c) => c.status === 'expiring_soon').length;
  const expiredCount = certs.filter((c) => c.status === 'expired').length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Môi trường Ký số &amp; Trình duyệt
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kiểm tra hạn chứng thư số, dọn cache trình duyệt (giữ mật khẩu/bookmark) và reset Proxy/TLS 1.2–1.3.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isTauriRuntime()}
            onClick={() => openCertManager().catch(() => {})}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            CertMgr
          </button>
          <button
            type="button"
            onClick={() => void loadCerts()}
            disabled={certsLoading || !isTauriRuntime()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${certsLoading ? 'animate-spin' : ''}`} />
            Quét chứng thư số
          </button>
        </div>
      </div>

      {certError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {certError}
        </div>
      )}

      {(expiringCount > 0 || expiredCount > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Phát hiện {expiredCount > 0 ? `${expiredCount} chứng thư đã hết hạn` : ''}
            {expiredCount > 0 && expiringCount > 0 ? ' và ' : ''}
            {expiringCount > 0 ? `${expiringCount} chứng thư sắp hết hạn (≤ 30 ngày)` : ''}.
          </span>
        </div>
      )}

      {/* Actions grid */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Trash2 className="h-4 w-4 text-sky-500" />
            Dọn cache trình duyệt (an toàn)
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Chỉ xoá Cache / Code Cache / GPUCache. Không đụng tới mật khẩu, cookie đăng nhập hay bookmark.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            {[
              { id: 'chrome', label: 'Google Chrome' },
              { id: 'edge', label: 'Microsoft Edge' },
              { id: 'firefox', label: 'Firefox' },
            ].map((b) => (
              <label key={b.id} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={browsers.includes(b.id)}
                  onChange={() => toggleBrowser(b.id)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                />
                {b.label}
              </label>
            ))}
          </div>
          <button
            type="button"
            disabled={Boolean(busy) || browsers.length === 0 || !isTauriRuntime()}
            onClick={() => void handleCleanCache()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {busy === 'cache' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Dọn cache đã chọn
          </button>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Globe className="h-4 w-4 text-indigo-500" />
            Reset Proxy &amp; chuẩn hoá TLS
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Reset WinHTTP Proxy, tắt proxy thủ công trong Internet Settings và bật TLS 1.2 / TLS 1.3 khi web nội bộ/cổng ký số báo lỗi kết nối.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busy) || !isTauriRuntime()}
              onClick={() => void handleResetProxyTls()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy === 'proxy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              Reset Proxy &amp; TLS
            </button>
            <button
              type="button"
              disabled={!isTauriRuntime()}
              onClick={() => openInternetOptions().catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Internet Options
            </button>
          </div>
        </section>
      </div>

      {/* Certificates Table */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
          Chứng thư số cá nhân (Cert:\CurrentUser\My) — {certs.length}
        </h2>
        {!isTauriRuntime() ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chạy trên ứng dụng Tauri Desktop (Windows) để quét chứng thư số.
          </p>
        ) : certs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {certsLoading ? 'Đang quét chứng thư số...' : 'Không tìm thấy chứng thư số cá nhân nào.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Chủ thể (CN)</th>
                  <th className="py-2 pr-3">Đơn vị cấp</th>
                  <th className="py-2 pr-3">Hết hạn</th>
                  <th className="py-2 pr-3">Còn lại</th>
                  <th className="py-2">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {certs.map((c) => {
                  const badge =
                    c.status === 'expired'
                      ? { label: 'Đã hết hạn', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' }
                      : c.status === 'expiring_soon'
                        ? { label: 'Sắp hết hạn', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' }
                        : { label: 'Còn hiệu lực', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' };
                  return (
                    <tr key={c.thumbprint}>
                      <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-100">
                        {c.subject_cn}
                      </td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{c.issuer_cn}</td>
                      <td className="py-2 pr-3 font-mono">{c.not_after}</td>
                      <td className="py-2 pr-3 font-mono">
                        {c.days_remaining < 0 ? `${Math.abs(c.days_remaining)} ngày trước` : `${c.days_remaining} ngày`}
                      </td>
                      <td className="py-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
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
