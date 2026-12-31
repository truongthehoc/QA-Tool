import {
  Activity,
  ExternalLink,
  Gauge,
  Globe,
  Loader2,
  Network,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import { API_BASE_URL } from '../services/logPayload';
import {
  checkNetworkConnectivity,
  flushDns,
  getActiveNetworkDetails,
  isTauriRuntime,
  openNetworkConnections,
  optimizeNetwork,
  pingHost,
  renewDhcp,
  resetWinsockTcpip,
  setAdapterDns,
} from '../services/tauri';
import type { ActionResult, ActiveNetworkAdapter, PingResult } from '../types';

interface NetworkFixPageProps {
  onLogUpdated?: () => void;
}

type NetActionKey =
  | 'flush_dns'
  | 'renew_dhcp'
  | 'reset_winsock'
  | 'check_conn'
  | 'optimize'
  | 'dns';

const DNS_PRESETS: { id: string; label: string; primary: string; secondary: string }[] = [
  { id: 'cloudflare', label: 'Cloudflare', primary: '1.1.1.1', secondary: '1.0.0.1' },
  { id: 'google', label: 'Google', primary: '8.8.8.8', secondary: '8.8.4.4' },
  { id: 'quad9', label: 'Quad9', primary: '9.9.9.9', secondary: '149.112.112.112' },
];

function getApiHostname(): string | null {
  try {
    if (!API_BASE_URL) return null;
    return new URL(API_BASE_URL).hostname;
  } catch {
    return null;
  }
}

export function NetworkFixPage({ onLogUpdated }: NetworkFixPageProps) {
  const [adapters, setAdapters] = useState<ActiveNetworkAdapter[]>([]);
  const [selectedIfIndex, setSelectedIfIndex] = useState<number | null>(null);
  const [loadingAdapters, setLoadingAdapters] = useState(false);

  const [dnsPrimary, setDnsPrimary] = useState('1.1.1.1');
  const [dnsSecondary, setDnsSecondary] = useState('1.0.0.1');

  const [pingTarget, setPingTarget] = useState('8.8.8.8');
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);

  const [busy, setBusy] = useState<NetActionKey | null>(null);
  const [lastResult, setLastResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdapters = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoadingAdapters(true);
    try {
      const list = await getActiveNetworkDetails();
      setAdapters(list);
      setSelectedIfIndex((prev) =>
        prev !== null && list.some((a) => a.interface_index === prev)
          ? prev
          : list[0]?.interface_index ?? null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingAdapters(false);
    }
  }, []);

  // Automatically load active network info when clicking into Mạng & DNS
  useEffect(() => {
    void loadAdapters();
  }, [loadAdapters]);

  const activeAdapter =
    adapters.find((a) => a.interface_index === selectedIfIndex) ?? adapters[0] ?? null;

  const runAction = async (
    key: NetActionKey,
    fn: () => Promise<ActionResult>,
    refreshAfter = false
  ) => {
    setError(null);
    setBusy(key);
    try {
      const res = await fn();
      setLastResult(res);
      onLogUpdated?.();
      if (refreshAfter && res.ok) {
        await loadAdapters();
      }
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
    await runAction('reset_winsock', resetWinsockTcpip, true);
  };

  const handleSetDns = async (mode: 'dhcp' | 'static', primary?: string, secondary?: string) => {
    if (!activeAdapter) {
      setError('Không tìm thấy card mạng đang hoạt động.');
      return;
    }
    const p = primary ?? dnsPrimary;
    const s = secondary ?? dnsSecondary;
    if (mode === 'static' && !p.trim()) {
      setError('Vui lòng nhập địa chỉ DNS chính.');
      return;
    }
    if (mode === 'static') {
      setDnsPrimary(p);
      setDnsSecondary(s);
    }
    await runAction(
      'dns',
      () =>
        setAdapterDns({
          interfaceIndex: activeAdapter.interface_index,
          mode,
          primary: mode === 'static' ? p.trim() : null,
          secondary: mode === 'static' && s.trim() ? s.trim() : null,
        }),
      true
    );
  };

  const handlePing = async (targetOverride?: string) => {
    const target = (targetOverride ?? pingTarget).trim();
    if (!target || pinging) return;
    if (targetOverride) setPingTarget(targetOverride);
    setError(null);
    setPinging(true);
    try {
      const res = await pingHost(target, 4);
      setPingResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPinging(false);
    }
  };

  const isBusy = busy !== null;
  const pingBadge =
    pingResult && pingResult.avg_ms !== null
      ? pingResult.avg_ms < 50
        ? { label: 'Rất tốt', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' }
        : pingResult.avg_ms < 120
          ? { label: 'Trung bình', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' }
          : { label: 'Độ trễ cao', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300' }
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Mạng &amp; DNS
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Xem chi tiết mạng đang dùng, Ping kiểm tra độ trễ, đổi DNS nhanh, tối ưu hóa và sửa lỗi mạng cục bộ.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingAdapters || !isTauriRuntime()}
            onClick={() => void loadAdapters()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAdapters ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            disabled={!isTauriRuntime()}
            onClick={() => openNetworkConnections().catch(() => {})}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            ncpa.cpl
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 1. Active Network Details */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Wifi className="h-4 w-4 text-sky-500" />
            Thông tin mạng đang sử dụng
          </div>
          {adapters.length > 1 && (
            <select
              value={activeAdapter?.interface_index ?? ''}
              onChange={(e) => setSelectedIfIndex(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {adapters.map((a) => (
                <option key={a.interface_index} value={a.interface_index}>
                  {a.name} ({a.ipv4 ?? 'Chưa có IP'})
                </option>
              ))}
            </select>
          )}
        </div>

        {loadingAdapters && !activeAdapter ? (
          <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
            Đang tải chi tiết card mạng đang kết nối...
          </div>
        ) : !activeAdapter ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-slate-700">
            Chưa phát hiện card mạng nào đang kết nối (Up). Hãy kiểm tra cáp LAN hoặc Wi-Fi.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/90 px-3.5 py-2.5 text-xs dark:bg-slate-900/50">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {activeAdapter.name}
                  </span>
                  {activeAdapter.connection_profile && (
                    <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                      {activeAdapter.connection_profile}
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {activeAdapter.dhcp_enabled ? 'DHCP' : 'IP tĩnh'}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {activeAdapter.interface_description}
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                {activeAdapter.link_speed}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs lg:grid-cols-4">
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Địa chỉ IPv4</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                  {activeAdapter.ipv4
                    ? `${activeAdapter.ipv4}${activeAdapter.subnet_prefix ? `/${activeAdapter.subnet_prefix}` : ''}`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Default Gateway</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                  {activeAdapter.gateway ?? '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">DNS hiện tại</div>
                <div className="mt-0.5 truncate font-mono font-semibold text-slate-900 dark:text-white">
                  {activeAdapter.dns_servers.length > 0
                    ? activeAdapter.dns_servers.join(', ')
                    : 'Tự động'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 dark:border-slate-700/60 dark:bg-slate-900/40">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Địa chỉ MAC</div>
                <div className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                  {activeAdapter.mac_address}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Ping Latency Checker + DNS Switcher */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Ping Latency */}
        <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Gauge className="h-4 w-4 text-emerald-500" />
            Ping kiểm tra độ trễ mạng
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              '8.8.8.8',
              '1.1.1.1',
              'google.com',
              ...(activeAdapter?.gateway ? [activeAdapter.gateway] : []),
            ].map((host) => (
              <button
                key={host}
                type="button"
                disabled={pinging || !isTauriRuntime()}
                onClick={() => void handlePing(host)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300"
              >
                {host === activeAdapter?.gateway ? `GW (${host})` : host}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={pingTarget}
              disabled={pinging}
              onChange={(e) => setPingTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handlePing();
              }}
              placeholder="IP hoặc tên miền (VD: 8.8.8.8)"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={pinging || !isTauriRuntime() || !pingTarget.trim()}
              onClick={() => void handlePing()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {pinging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
              Ping
            </button>
          </div>

          {pingResult && (
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {pingResult.target}
                </span>
                <div className="flex items-center gap-1.5">
                  {pingBadge && (
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${pingBadge.cls}`}>
                      {pingBadge.label}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      pingResult.loss_percent === 0
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}
                  >
                    Mất gói: {pingResult.loss_percent}%
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white px-2 py-1.5 dark:bg-slate-800/70">
                  <div className="text-[10px] text-slate-500">Min</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">
                    {pingResult.min_ms !== null ? `${pingResult.min_ms} ms` : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-white px-2 py-1.5 dark:bg-slate-800/70">
                  <div className="text-[10px] text-slate-500">Trung bình</div>
                  <div className="font-mono font-bold text-sky-600 dark:text-sky-400">
                    {pingResult.avg_ms !== null ? `${pingResult.avg_ms} ms` : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-white px-2 py-1.5 dark:bg-slate-800/70">
                  <div className="text-[10px] text-slate-500">Max</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white">
                    {pingResult.max_ms !== null ? `${pingResult.max_ms} ms` : '—'}
                  </div>
                </div>
              </div>

              {pingResult.samples_ms.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {pingResult.samples_ms.map((ms, i) => (
                    <span
                      key={i}
                      className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"
                    >
                      #{i + 1}: {ms}ms
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* DNS Switcher */}
        <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Globe className="h-4 w-4 text-indigo-500" />
            Đổi DNS nhanh
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={isBusy || !activeAdapter}
              onClick={() => void handleSetDns('dhcp')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:bg-indigo-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-200"
            >
              Tự động (DHCP)
            </button>
            {DNS_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isBusy || !activeAdapter}
                onClick={() => void handleSetDns('static', preset.primary, preset.secondary)}
                className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                {preset.label} ({preset.primary})
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                DNS chính
              </label>
              <input
                type="text"
                value={dnsPrimary}
                disabled={isBusy}
                onChange={(e) => setDnsPrimary(e.target.value)}
                placeholder="1.1.1.1"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                DNS phụ (tùy chọn)
              </label>
              <input
                type="text"
                value={dnsSecondary}
                disabled={isBusy}
                onChange={(e) => setDnsSecondary(e.target.value)}
                placeholder="1.0.0.1"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isBusy || !activeAdapter || !dnsPrimary.trim()}
              onClick={() => void handleSetDns('static')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy === 'dns' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
              Áp dụng DNS cho {activeAdapter?.name ?? 'card mạng'}
            </button>
          </div>
        </section>
      </div>

      {/* 3. Optimize & Repair Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        <button
          type="button"
          disabled={isBusy || !isTauriRuntime()}
          onClick={() => void runAction('optimize', optimizeNetwork, true)}
          className="flex flex-col justify-between rounded-2xl border border-violet-200/90 bg-violet-50/60 p-4 text-left transition hover:border-violet-400 disabled:opacity-60 dark:border-violet-900/60 dark:bg-violet-950/30"
        >
          <div>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300">
              {busy === 'optimize' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Tối ưu hóa mạng</div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Bật TCP Auto-Tuning &amp; RSS, xoá ARP/DNS cache và tắt chế độ ngủ tiết kiệm pin cho card mạng.
            </p>
          </div>
          <span className="mt-3 text-xs font-semibold text-violet-700 dark:text-violet-300">Tối ưu ngay →</span>
        </button>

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
          onClick={() => void runAction('renew_dhcp', renewDhcp, true)}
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
          className="flex flex-col justify-between rounded-2xl border border-amber-200/90 bg-amber-50/60 p-4 text-left transition hover:border-amber-400 disabled:opacity-60 dark:border-amber-900/60 dark:bg-amber-950/30 md:col-span-2 lg:col-span-2"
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

      {lastResult && <ActionResultPanel result={lastResult} />}
    </div>
  );
}
