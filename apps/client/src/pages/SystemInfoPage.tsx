import {
  Check,
  Copy,
  Cpu,
  HardDrive,
  MemoryStick,
  Monitor,
  Network,
  RefreshCw,
  Server,
} from 'lucide-react';
import { useState } from 'react';
import type { SystemInfoResponse } from '../types';

interface SystemInfoPageProps {
  data: SystemInfoResponse | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function formatUptime(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ngày`);
  if (hours > 0) parts.push(`${hours} giờ`);
  parts.push(`${minutes} phút`);
  return parts.join(' ');
}

function formatGb(val: number): string {
  return `${val.toFixed(val >= 100 ? 0 : 1)} GB`;
}

function usageBarColor(pct: number): string {
  if (pct >= 90) return 'bg-rose-500';
  if (pct >= 75) return 'bg-amber-500';
  return 'bg-indigo-600 dark:bg-indigo-500';
}

export function SystemInfoPage({ data, loading, error, onRefresh }: SystemInfoPageProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!data) return;
    const summary = [
      `Hostname: ${data.hostname}`,
      `Windows: ${data.windows_version} (Build ${data.windows_build}, ${data.architecture})`,
      `CPU: ${data.cpu_name} (${data.cpu_cores}C/${data.cpu_threads}T)`,
      `RAM: ${formatGb(data.ram_used_gb)} / ${formatGb(data.ram_total_gb)} (${data.ram_used_percent}%)`,
      `GPU: ${data.gpus.map((g) => g.name).join(', ') || 'N/A'}`,
      `IPv4: ${data.primary_ipv4 ?? 'N/A'}`,
      `Disks: ${data.disks
        .map((d) => `${d.mount_point} ${formatGb(d.used_gb)}/${formatGb(d.total_gb)} (${d.used_percent}%)`)
        .join(' | ')}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="h-full min-h-0 space-y-5 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Thông tin hệ thống
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Thu thập qua <code className="text-xs font-mono">sysinfo</code> và WMI/PowerShell chạy ẩn.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={!data}
            className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
            {copied ? 'Đã sao chép' : 'Sao chép tóm tắt'}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex w-[144px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-sky-500 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Đang quét...' : 'Làm mới'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {!data && loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Summary cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Server className="h-4 w-4 text-indigo-500" />
                Hostname
              </div>
              <div className="mt-2 truncate text-lg font-semibold text-slate-900 dark:text-white">
                {data.hostname}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                IP chính: <span className="font-mono">{data.primary_ipv4 ?? 'N/A'}</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Monitor className="h-4 w-4 text-indigo-500" />
                Hệ điều hành
              </div>
              <div className="mt-2 line-clamp-1 text-sm font-semibold text-slate-900 dark:text-white">
                {data.windows_version}
              </div>
              <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Build <span className="font-mono">{data.windows_build || 'N/A'}</span> · {data.architecture}
              </div>
              <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                Uptime: {formatUptime(data.uptime_seconds)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                <Cpu className="h-4 w-4 text-indigo-500" />
                Bộ vi xử lý (CPU)
              </div>
              <div className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
                {data.cpu_name}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {data.cpu_cores} nhân / {data.cpu_threads} luồng · Tải {data.cpu_usage_percent.toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-2">
                  <MemoryStick className="h-4 w-4 text-indigo-500" />
                  Bộ nhớ (RAM)
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {data.ram_used_percent.toFixed(1)}%
                </span>
              </div>
              <div className="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                {formatGb(data.ram_used_gb)}{' '}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                  / {formatGb(data.ram_total_gb)}
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${usageBarColor(data.ram_used_percent)}`}
                  style={{ width: `${Math.min(100, Math.max(2, data.ram_used_percent))}%` }}
                />
              </div>
            </div>
          </div>

          {/* GPU + Disks */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Monitor className="h-4 w-4 text-indigo-500" />
                Card đồ họa (GPU)
              </h2>
              {data.gpus.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                  Không phát hiện GPU từ WMI.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {data.gpus.map((gpu, idx) => (
                    <div key={`${gpu.name}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {gpu.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {gpu.adapter_ram_gb !== null && <span>VRAM: {formatGb(gpu.adapter_ram_gb)}</span>}
                        {gpu.driver_version && (
                          <span>
                            Driver: <span className="font-mono">{gpu.driver_version}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <HardDrive className="h-4 w-4 text-indigo-500" />
                Ổ cứng
              </h2>
              {data.disks.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                  Không có dữ liệu phân vùng ổ cứng.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {data.disks.map((disk) => (
                    <div key={disk.mount_point}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {disk.mount_point}
                          {disk.name ? ` (${disk.name})` : ''}{' '}
                          <span className="font-normal text-slate-400">{disk.file_system}</span>
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {formatGb(disk.used_gb)} / {formatGb(disk.total_gb)} ({disk.used_percent}%)
                        </span>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${usageBarColor(disk.used_percent)}`}
                          style={{ width: `${Math.min(100, Math.max(2, disk.used_percent))}%` }}
                        />
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                        Trống: {formatGb(disk.available_gb)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Network Adapters */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Network className="h-4 w-4 text-indigo-500" />
                Card mạng
              </h2>
              <span className="text-xs text-slate-400">
                {data.networks.length} thiết bị
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">Tên card</th>
                    <th className="px-4 py-2.5">Địa chỉ IPv4</th>
                    <th className="px-4 py-2.5">Địa chỉ MAC</th>
                    <th className="px-4 py-2.5">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.networks.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-4 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Không tìm thấy card mạng khả dụng.
                      </td>
                    </tr>
                  ) : (
                    data.networks.map((net, idx) => {
                      const isUp = net.status.toLowerCase() === 'up';
                      return (
                        <tr key={`${net.name}-${net.mac_address}-${idx}`}>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {net.name}
                            </div>
                            {net.description && net.description !== net.name && (
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {net.description}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-700 dark:text-slate-200">
                            {net.ipv4 ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                            {net.mac_address}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                                isUp
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {net.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="text-right text-[11px] text-slate-400 dark:text-slate-500">
            Cập nhật lần cuối: {new Date(data.collected_at).toLocaleString('vi-VN')}
          </div>
        </>
      ) : null}
    </div>
  );
}
