import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Info,
  Loader2,
  RefreshCw,
  Sliders,
  Volume2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { sendRemoteLogBestEffort } from '../services/api';
import { buildAudioFixLogPayload } from '../services/logPayload';
import {
  getAudioServiceStatus,
  isTauriRuntime,
  openAudioUtility,
  restartAudioServices,
  runAudioTroubleshooter,
  scanAudioDevices,
} from '../services/tauri';
import type { ActionResult, AudioHealthResponse, StepStatus, SystemInfoResponse } from '../types';

interface AudioFixPageProps {
  clientVersion: string;
  systemInfo: SystemInfoResponse | null;
  onLogUpdated?: () => void;
}

type AudioActionKey =
  | 'restart_audio_services'
  | 'scan_audio_devices'
  | 'run_audio_troubleshooter'
  | 'open_settings'
  | 'open_control'
  | 'open_mixer'
  | 'open_devmgmt';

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

export function AudioFixPage({ clientVersion, systemInfo, onLogUpdated }: AudioFixPageProps) {
  const [health, setHealth] = useState<AudioHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<AudioActionKey | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setHealthLoading(true);
    try {
      const res = await getAudioServiceStatus();
      setHealth(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  const executeAction = async (key: AudioActionKey, runner: () => Promise<ActionResult>) => {
    setError(null);
    setRunningAction(key);
    try {
      const result = await runner();
      const payload = buildAudioFixLogPayload(result, clientVersion, systemInfo);
      void sendRemoteLogBestEffort(payload);
      setLastResult(result);
      onLogUpdated?.();
      if (key === 'restart_audio_services' || key === 'scan_audio_devices') {
        await loadHealth();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunningAction(null);
    }
  };

  const isBusy = runningAction !== null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sửa lỗi âm thanh (1-Click Audio Fix)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Khắc phục nhanh lỗi mất tiếng, treo dịch vụ Windows Audio hoặc không nhận tai nghe/loa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={healthLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
          Kiểm tra dịch vụ
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Service Health */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!health || health.services.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-500 sm:col-span-3 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            {isTauriRuntime()
              ? 'Đang kiểm tra trạng thái dịch vụ AudioEndpointBuilder & Audiosrv...'
              : 'Chạy trong ứng dụng Tauri Desktop trên Windows để kiểm tra trạng thái dịch vụ âm thanh.'}
          </div>
        ) : (
          health.services.map((svc) => {
            const running = svc.status.toLowerCase() === 'running';
            return (
              <div
                key={svc.name}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    {svc.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {svc.start_type}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    running
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/60'
                      : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/60'
                  }`}
                >
                  {svc.status}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Primary 1-Click Actions */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void executeAction('restart_audio_services', restartAudioServices)}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-blue-400 hover:shadow-sm disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
        >
          <div>
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              {runningAction === 'restart_audio_services' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Volume2 className="h-5 w-5" />
              )}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Restart dịch vụ âm thanh
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Đặt Automatic &amp; khởi động lại <code>AudioEndpointBuilder</code> rồi <code>Audiosrv</code>.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-blue-600 dark:text-blue-400">
            Chạy ngay →
          </span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void executeAction('scan_audio_devices', scanAudioDevices)}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-indigo-400 hover:shadow-sm disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
        >
          <div>
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              {runningAction === 'scan_audio_devices' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Headphones className="h-5 w-5" />
              )}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Quét lại thiết bị âm thanh
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Chạy <code>pnputil /scan-devices</code> để nhận lại loa/tai nghe USB sau sleep.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            Quét thiết bị →
          </span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void executeAction('run_audio_troubleshooter', runAudioTroubleshooter)}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 hover:shadow-sm disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-500"
        >
          <div>
            <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              {runningAction === 'run_audio_troubleshooter' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Wrench className="h-5 w-5" />
              )}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Audio Troubleshooter
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Khởi chạy trình chẩn đoán âm thanh mặc định của Windows.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Mở trình sửa →
          </span>
        </button>
      </div>

      {/* Quick Shortcuts */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          <Sliders className="h-3.5 w-3.5" />
          Tiện ích nhanh
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'open_settings', target: 'settings', label: 'Sound Settings' },
              { key: 'open_control', target: 'control', label: 'Sound Control Panel (mmsys.cpl)' },
              { key: 'open_mixer', target: 'mixer', label: 'Volume Mixer' },
              { key: 'open_devmgmt', target: 'devmgmt', label: 'Device Manager' },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={isBusy}
              onClick={() => void executeAction(item.key, () => openAudioUtility(item.target))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Execution Result */}
      {lastResult && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {lastResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-500" />
              )}
              <span>{lastResult.message}</span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {lastResult.duration_ms} ms
            </span>
          </div>
          <ul className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            {lastResult.steps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs">
                {stepIcon(step.status)}
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    {step.label}
                  </div>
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
