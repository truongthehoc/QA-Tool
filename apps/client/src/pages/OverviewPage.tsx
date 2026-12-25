import {
  Activity,
  ArrowUpCircle,
  ChevronRight,
  Cpu,
  Download,
  FileText,
  HardDrive,
  MemoryStick,
  Monitor,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { UpdateCheckResponse } from '@it-tool/shared';
import { GaugeRing } from '../components/GaugeRing';
import { API_BASE_URL } from '../services/logPayload';
import type { SystemInfoResponse } from '../types';

interface OverviewPageProps {
  data: SystemInfoResponse | null;
  loading: boolean;
  error: string | null;
  isAdmin: boolean;
  clientVersion: string;
  updateInfo: UpdateCheckResponse | null;
  onNavigate: (tab: 'software' | 'printer' | 'system' | 'settings') => void;
  onCheckUpdate: () => void;
}

interface ChangelogEntry {
  version: string;
  date: string;
  dotColor: string;
  title: string;
  items: string[];
}

const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 'v1.0.0',
    date: '2026-12-25',
    dotColor: 'bg-emerald-500',
    title: 'Chính thức',
    items: [
      'Cập nhật giao diện glassmorphic 3 vùng mới: Sidebar, Thông tin hiệu suất, Nhật ký thay đổi.',
      'Hoàn thiện cấu hình Docker Compose, Nginx Reverse Proxy và hardening bảo mật API.',
      'Kiểm soát CORS chặt chẽ, rate-limit /auth/login và hỗ trợ tài liệu triển khai VPS.',
    ],
  },
  {
    version: 'v0.8.0',
    date: '2026-12-25',
    dotColor: 'bg-sky-500',
    title: 'Auto-Update',
    items: [
      'Tích hợp tauri-plugin-updater hỗ trợ xác minh chữ ký số minisign.',
      'Hỗ trợ chế độ force_update bắt buộc nâng cấp và hiển thị tiến độ tải trực tiếp.',
      'Hoàn thiện luồng redirect ngắn hạn cho Private GitHub Releases (có cache 2 phút).',
    ],
  },
  {
    version: 'v0.5.0',
    date: '2026-12-25',
    dotColor: 'bg-violet-500',
    title: 'Silent Install',
    items: [
      'Hàng đợi cài đặt ngầm tuần tự (.exe, .msi, ClickOnce .application) tránh lỗi MSI 1618.',
      'Kiểm tra mã SHA-256 streaming, tự động xóa file cài tạm và bắn Windows Toast Notification.',
      'Hỗ trợ nút Hủy hàng đợi an toàn (không kill ngang tiến trình msiexec đang commit).',
    ],
  },
  {
    version: 'v0.3.0',
    date: '2026-12-25',
    dotColor: 'bg-slate-400',
    title: 'Client Core',
    items: [
      'Thu thập cấu hình máy (CPU, RAM, GPU, Ổ cứng, Card mạng) qua sysinfo và WMI ẩn.',
      'Công cụ sửa lỗi máy in 1-Click: Reset Spooler, sao lưu Registry và fix 0x0000011b / 0x00000709 / 0x0000007c.',
    ],
  },
];

function formatGb(val: number): string {
  return `${val.toFixed(val >= 100 ? 0 : 1)} GB`;
}

function diskBarColor(pct: number): string {
  if (pct >= 90) return 'bg-rose-500';
  if (pct >= 75) return 'bg-sky-500';
  return 'bg-sky-500';
}

export function OverviewPage({
  data,
  loading,
  error,
  isAdmin,
  clientVersion,
  updateInfo,
  onNavigate,
  onCheckUpdate,
}: OverviewPageProps) {
  const [gpuIdx, setGpuIdx] = useState(0);

  const gpus = data?.gpus ?? [];
  const activeGpu = gpus[gpuIdx] ?? gpus[0] ?? null;
  const hasUpdate = Boolean(updateInfo?.has_update && updateInfo?.latest);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* CENTER ZONE: Quick cards + Performance gauges + Storage bars */}
      <div className="min-w-0 space-y-4">
        {/* Top 3 Quick Action / Status Cards */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('printer')}
            className="glass-card group flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isAdmin
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
              }`}
            >
              {isAdmin ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                {isAdmin ? 'Administrator' : 'Quyền hạn chế'}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {isAdmin ? 'Sẵn sàng sửa máy in & cài ngầm' : 'Nên chạy Run as admin'}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('software')}
            className="glass-card group flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
              <Download className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                Kho phần mềm IT
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {API_BASE_URL ? API_BASE_URL.replace(/^https?:\/\//, '') : 'Chưa cấu hình API'}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </button>

          <button
            type="button"
            onClick={onCheckUpdate}
            className="glass-card group flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                hasUpdate
                  ? 'bg-violet-100 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400'
                  : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
              }`}
            >
              <ArrowUpCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                {hasUpdate ? `Bản mới v${updateInfo?.latest?.version}` : `Phiên bản v${clientVersion}`}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {hasUpdate ? 'Nhấn để tải & cập nhật' : 'Kiểm tra bản cập nhật mới'}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500" />
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-800 backdrop-blur-sm dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            {error}
          </div>
        )}

        {/* System Performance Card */}
        <section className="glass-card rounded-2xl p-5">
          <div className="mb-5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 transition hover:text-sky-600 dark:text-white dark:hover:text-sky-400"
            >
              <Activity className="h-4 w-4 text-sky-500" />
              Hiệu suất hệ thống
            </button>

            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 ring-1 ring-emerald-200/80 dark:bg-emerald-950/60 dark:ring-emerald-800/70">
                <span
                  className={`h-1.5 w-1.5 rounded-full bg-emerald-500 ${
                    loading ? 'animate-ping' : 'animate-pulse'
                  }`}
                />
                {loading ? 'Đang quét' : 'Real-time'}
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            <GaugeRing
              label="CPU"
              icon={<Cpu className="h-3.5 w-3.5 text-emerald-500" />}
              percent={data ? data.cpu_usage_percent : null}
              centerValue={data ? `${Math.round(data.cpu_usage_percent)}%` : '—'}
              centerSub={data ? `${data.cpu_cores}C / ${data.cpu_threads}T` : 'Đang chờ'}
              footerLabel={data?.cpu_name ?? 'Chưa có dữ liệu'}
              accentColor="#10b981"
            />

            <GaugeRing
              label="RAM"
              icon={<MemoryStick className="h-3.5 w-3.5 text-sky-500" />}
              percent={data ? data.ram_used_percent : null}
              centerValue={data ? `${Math.round(data.ram_used_percent)}%` : '—'}
              centerSub={
                data
                  ? `${data.ram_used_gb.toFixed(1)}/${data.ram_total_gb.toFixed(1)} GB`
                  : 'Đang chờ'
              }
              footerLabel={
                data ? `${data.hostname} · ${data.architecture}` : 'Bộ nhớ hệ thống'
              }
              accentColor="#0ea5e9"
            />

            <GaugeRing
              label="GPU"
              icon={<Monitor className="h-3.5 w-3.5 text-violet-500" />}
              percent={activeGpu?.adapter_ram_gb ? 100 : null}
              centerValue={
                activeGpu?.adapter_ram_gb
                  ? `${activeGpu.adapter_ram_gb.toFixed(1)}G`
                  : activeGpu
                    ? 'OK'
                    : '—'
              }
              centerSub={
                activeGpu?.driver_version
                  ? `Drv ${activeGpu.driver_version.split('.').slice(-2).join('.')}`
                  : activeGpu
                    ? 'WMI Active'
                    : 'Đang chờ'
              }
              footerLabel={activeGpu?.name ?? 'Không phát hiện GPU'}
              accentColor="#8b5cf6"
              rightSlot={
                gpus.length > 1 ? (
                  <select
                    value={gpuIdx}
                    onChange={(e) => setGpuIdx(Number(e.target.value))}
                    className="ml-1 rounded-full border border-slate-200 bg-white/90 px-2 py-0.5 text-[10px] font-medium text-slate-600 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {gpus.map((g, i) => (
                      <option key={`${g.name}-${i}`} value={i}>
                        GPU {i}
                      </option>
                    ))}
                  </select>
                ) : null
              }
            />
          </div>
        </section>

        {/* Storage & Disks Card */}
        <section className="glass-card rounded-2xl p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-white">
              <HardDrive className="h-4 w-4 text-sky-500" />
              Bộ nhớ & Ổ đĩa
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-sky-600 transition hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-400"
            >
              Chi tiết
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>

          {!data || data.disks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white/50 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
              {loading
                ? 'Đang đọc danh sách ổ đĩa...'
                : 'Chưa có dữ liệu ổ đĩa. Hãy chạy qua Tauri Desktop (`pnpm dev:client`).'}
            </div>
          ) : (
            <div className="space-y-3">
              {data.disks.map((disk) => (
                <div
                  key={disk.mount_point}
                  className="rounded-xl border border-slate-200/70 bg-white/75 px-3.5 py-3 dark:border-slate-700/60 dark:bg-slate-800/50"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-500 dark:bg-sky-950/60 dark:text-sky-400">
                      <HardDrive className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="truncate text-[13px] font-semibold text-slate-800 dark:text-white">
                          {disk.name ? `${disk.name} (${disk.mount_point})` : `Local Disk (${disk.mount_point})`}
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {Math.round(disk.used_percent)}%
                        </span>
                      </div>

                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${diskBarColor(disk.used_percent)}`}
                          style={{ width: `${Math.min(100, Math.max(2, disk.used_percent))}%` }}
                        />
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{disk.file_system || 'NTFS'} • Trống {formatGb(disk.available_gb)}</span>
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {formatGb(disk.used_gb)} / {formatGb(disk.total_gb)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT ZONE: Description / Changelog Card */}
      <aside className="glass-card flex flex-col rounded-2xl p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-white">
            <FileText className="h-4 w-4 text-slate-400" />
            Nhật ký thay đổi
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-sky-600 transition hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-400"
          >
            Xem log
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto pr-1">
          {CHANGELOG_ENTRIES.map((entry) => (
            <div key={entry.version} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${entry.dotColor}`} />
                  <span className="text-xs font-bold text-slate-800 dark:text-white">
                    {entry.version} {entry.title}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-400">{entry.date}</span>
              </div>
              <ul className="space-y-1.5 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {entry.items.map((text, idx) => (
                  <li key={idx} className="list-disc marker:text-sky-400">
                    {text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {data && (
          <div className="mt-4 border-t border-slate-200/70 pt-3 text-[11px] text-slate-500 dark:border-slate-700/60 dark:text-slate-400">
            <div className="truncate font-medium text-slate-700 dark:text-slate-200">
              {data.windows_version}
            </div>
            <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-400">
              <span>Build {data.windows_build}</span>
              <span>IP {data.primary_ipv4 ?? 'N/A'}</span>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
