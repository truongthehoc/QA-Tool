import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  Network,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { API_BASE_URL } from '../services/logPayload';
import {
  checkNetworkConnectivity,
  flushDns,
  isTauriRuntime,
  openNetworkConnections,
  renewDhcp,
  resetWinsockTcpip,
} from '../services/tauri';
import type { ActionResult, StepStatus } from '../types';

interface NetworkFixPageProps {
  onLogUpdated?: () => void;
}

type NetActionKey = 'flush_dns' | 'renew_dhcp' | 'reset_winsock' | 'check_conn';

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

function getApiHostname(): string | null {
  try {
    if (!API_BASE_URL) return null;
    return new URL(API_BASE_URL).hostname;
  } catch {
    return null;
  }
}

export function NetworkFixPage({ onLogUpdated }: NetworkFixPageProps) {
  const [busy, setBusy] = useState<NetActionKey | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (key: NetActionKey, fn: () => Promise<ActionResult>) => {
    setError(null);
    setBusy(key);
    try {
      const res = await fn();
      setLastResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const handleResetWinsock = async () => {
    const confirmed = window.confirm(
      'Reset Winsock & TCP/IP sẽ đặt lại ngăn xếp mạng Windows và YÊU CẦU KHỞI ĐỘNG LẠI MÁY (reboot) để có hiệu lực.\nBạn có muốn tiếp tục?'
    );
    if (!confirmed) return;
    await runAction('reset_winsock', resetWinsockTcpip);
  };

  const isBusy = busy !== null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Sửa lỗi Mạng &amp; DNS cục bộ
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Flush DNS, gia hạn DHCP, reset Winsock/TCP-IP và kiểm tra kết nối LAN/Internet nhanh.
          </p>
        </div>
        <button
          type="button"
          disabled={!isTauriRuntime()}
          onClick={() => openNetworkConnections().catch(() => {})}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Network Connections (ncpa.cpl)
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('flush_dns', flushDns)}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-left transition hover:border-sky-400 disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/50"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
              {busy === 'flush_dns' ? <Loader2 className="h-5 w-5 animate-spin" /> : <RefreshCw className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Flush DNS</div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Xoá cache phân giải tên miền (<code>ipconfig /flushdns</code>) khi web nội bộ đổi IP hoặc lỗi DNS.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-sky-600 dark:text-sky-400">Chạy ngay →</span>
        </button>

        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('renew_dhcp', renewDhcp)}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-left transition hover:border-indigo-400 disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/50"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              {busy === 'renew_dhcp' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Network className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Renew DHCP</div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Chạy <code>ipconfig /release</code> rồi <code>/renew</code> để nhận lại địa chỉ IP mới.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400">Gia hạn IP →</span>
        </button>

        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('check_conn', () => checkNetworkConnectivity(getApiHostname()))}
          className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/90 p-4 text-left transition hover:border-emerald-400 disabled:opacity-60 dark:border-slate-700/60 dark:bg-slate-800/50"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              {busy === 'check_conn' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Activity className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Kiểm tra kết nối</div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ping Default Gateway, <code>8.8.8.8</code> và máy chủ API để xác định mất LAN hay mất Internet.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Kiểm tra →</span>
        </button>

        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void handleResetWinsock()}
          className="flex flex-col justify-between rounded-2xl border border-amber-200/90 bg-amber-50/60 p-4 text-left transition hover:border-amber-400 disabled:opacity-60 dark:border-amber-900/60 dark:bg-amber-950/30"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
              {busy === 'reset_winsock' ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCcw className="h-5 w-5" />}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <span>Reset Winsock / TCP-IP</span>
              <span className="rounded bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                Cần Reboot
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Chạy <code>netsh winsock reset</code> &amp; <code>netsh int ip reset</code>. Bắt buộc khởi động lại Windows sau khi hoàn tất.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-amber-700 dark:text-amber-300">Thực hiện (cần reboot) →</span>
        </button>
      </div>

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
                  <div className="whitespace-pre-line text-slate-500 dark:text-slate-400">{step.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
