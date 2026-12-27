import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  HardDrive,
  Loader2,
  MonitorUp,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  getDiskSmartStatus,
  getQuickHealthCheck,
  getRemoteSupportStatus,
  isTauriRuntime,
  launchRemoteTool,
  resetWindowsUpdate,
  runDismRestore,
  runSfcScan,
  setRdpEnabled,
  syncWindowsTime,
} from '../services/tauri';
import type { ActionResult, DiskSmartItem, HealthCheckItem, RemoteSupportStatus } from '../types';

interface HealthToolsPageProps {
  onNavigate: (tab: string) => void;
  onLogUpdated?: () => void;
}

export function HealthToolsPage({ onNavigate, onLogUpdated }: HealthToolsPageProps) {
  const [checks, setChecks] = useState<HealthCheckItem[]>([]);
  const [smart, setSmart] = useState<DiskSmartItem[]>([]);
  const [remote, setRemote] = useState<RemoteSupportStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    try {
      const [hRes, sRes, rRes] = await Promise.allSettled([
        getQuickHealthCheck(),
        getDiskSmartStatus(),
        getRemoteSupportStatus(),
      ]);
      if (hRes.status === 'fulfilled') setChecks(hRes.value);
      if (sRes.status === 'fulfilled') setSmart(sRes.value);
      if (rRes.status === 'fulfilled') setRemote(rRes.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runAction = async (key: string, fn: () => Promise<ActionResult>) => {
    setError(null);
    setBusy(key);
    try {
      const res = await fn();
      setLastResult(res);
      onLogUpdated?.();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Chẩn đoán tổng thể &amp; Tiện ích Helpdesk
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Health Check 1-Click, đồng bộ giờ Windows, SMART ổ cứng, Windows Update/SFC/DISM &amp; Remote Support.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || !isTauriRuntime()}
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Quét lại toàn bộ
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Health Check Grid */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Activity className="h-4 w-4 text-sky-500" />
          Chẩn đoán nhanh (1-Click Health Check)
        </div>
        {!isTauriRuntime() ? (
          <p className="text-xs text-slate-500">Chạy trong Tauri Desktop (Windows) để quét sức khỏe máy.</p>
        ) : checks.length === 0 ? (
          <p className="text-xs text-slate-500">{loading ? 'Đang quét hệ thống...' : 'Chưa có dữ liệu.'}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {checks.map((item) => {
              const Icon =
                item.status === 'ok'
                  ? CheckCircle2
                  : item.status === 'warning'
                    ? AlertTriangle
                    : XCircle;
              const iconCls =
                item.status === 'ok'
                  ? 'text-emerald-500'
                  : item.status === 'warning'
                    ? 'text-amber-500'
                    : 'text-rose-500';
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2.5 dark:border-slate-700/60 dark:bg-slate-900/40"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.detail}
                      </div>
                    </div>
                  </div>
                  {item.status !== 'ok' && item.fix_tab && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.fix_tab!)}
                      className="shrink-0 rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300"
                    >
                      {item.fix_label || 'Sửa ngay'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Time Sync & Windows Repair */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Clock className="h-4 w-4 text-indigo-500" />
            Đồng bộ giờ &amp; Windows Update
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sửa lỗi lệch giờ gây hỏng HTTPS/ký số/Office 365, hoặc reset cache Windows Update khi cập nhật kẹt.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(busy) || !isTauriRuntime()}
              onClick={() => void runAction('time', syncWindowsTime)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy === 'time' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
              Đồng bộ giờ (w32tm)
            </button>
            <button
              type="button"
              disabled={Boolean(busy) || !isTauriRuntime()}
              onClick={() => void runAction('wu', resetWindowsUpdate)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {busy === 'wu' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wrench className="h-3.5 w-3.5" />}
              Reset Windows Update
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Terminal className="h-4 w-4 text-emerald-500" />
            Sửa lỗi file hệ thống Windows
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Mở cửa sổ dòng lệnh riêng để theo dõi trực tiếp tiến trình sửa lỗi Windows (an toàn, không treo UI).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isTauriRuntime()}
              onClick={() => runSfcScan().catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Chạy SFC /scannow
            </button>
            <button
              type="button"
              disabled={!isTauriRuntime()}
              onClick={() => runDismRestore().catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Terminal className="h-3.5 w-3.5 text-sky-500" />
              Chạy DISM RestoreHealth
            </button>
          </div>
        </section>
      </div>

      {/* Remote Support */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <MonitorUp className="h-4 w-4 text-sky-500" />
            Hỗ trợ điều khiển từ xa (Remote Support)
          </div>
          {remote && (
            <button
              type="button"
              disabled={Boolean(busy) || !isTauriRuntime()}
              onClick={() => void runAction('rdp', () => setRdpEnabled(!remote.rdp_enabled))}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                remote.rdp_enabled
                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              RDP: {remote.rdp_enabled ? 'Đang bật (nhấn để tắt)' : 'Đang tắt (nhấn để bật)'}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {(remote?.tools ?? []).map((tool) => (
            <button
              key={tool.id}
              type="button"
              disabled={!tool.installed || !isTauriRuntime()}
              onClick={() => launchRemoteTool(tool.id).catch((err) => setError(String(err)))}
              title={tool.installed ? `Mở ${tool.name}` : `Chưa cài đặt ${tool.name}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {tool.name}
            </button>
          ))}
        </div>
      </section>

      {/* SMART Disk Status */}
      {smart.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <HardDrive className="h-4 w-4 text-slate-500" />
            Sức khỏe ổ cứng (SMART)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {smart.map((d, idx) => (
              <div
                key={`${d.friendly_name}-${idx}`}
                className="flex items-center justify-between rounded-xl border border-slate-200/70 bg-white/70 px-3 py-2 text-xs dark:border-slate-700/60 dark:bg-slate-900/40"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                    {d.friendly_name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {d.media_type} · {d.size_gb} GB
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    d.health_status === 'Healthy'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  }`}
                >
                  {d.health_status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {lastResult && <ActionResultPanel result={lastResult} />}
    </div>
  );
}
