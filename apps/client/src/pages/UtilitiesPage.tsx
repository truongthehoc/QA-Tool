import {
  BatteryCharging,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  Loader2,
  PackageMinus,
  Search,
  Trash2,
  Wifi,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  getInstalledApps,
  getPowerStatus,
  getSavedWifiProfiles,
  isTauriRuntime,
  openFolderPath,
  scanDiskUsage,
  setFastStartupEnabled,
  setHibernateEnabled,
  setPowerPlan,
  uninstallApp,
} from '../services/tauri';
import type {
  ActionResult,
  DiskUsageReport,
  InstalledAppItem,
  PowerStatus,
  SavedWifiProfile,
} from '../types';

interface UtilitiesPageProps {
  onLogUpdated?: () => void;
}

type UtilityTab = 'wifi' | 'disk' | 'apps' | 'power';

export function UtilitiesPage({ onLogUpdated }: UtilitiesPageProps) {
  const [subTab, setSubTab] = useState<UtilityTab>('wifi');
  const [result, setResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Wi-Fi
  const [wifis, setWifis] = useState<SavedWifiProfile[]>([]);
  const [wifiLoading, setWifiLoading] = useState(false);
  const [wifiQuery, setWifiQuery] = useState('');
  const [revealedWifi, setRevealedWifi] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Disk usage
  const [diskReport, setDiskReport] = useState<DiskUsageReport | null>(null);
  const [diskLoading, setDiskLoading] = useState(false);

  // Installed apps
  const [apps, setApps] = useState<InstalledAppItem[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appQuery, setAppQuery] = useState('');

  // Power
  const [power, setPower] = useState<PowerStatus | null>(null);
  const [powerLoading, setPowerLoading] = useState(false);
  const [powerBusy, setPowerBusy] = useState(false);

  // Track initial load per tab to prevent infinite re-fetch loops on empty list / error
  const wifiLoadedRef = useRef(false);
  const appsLoadedRef = useRef(false);
  const powerLoadedRef = useRef(false);

  const loadWifis = useCallback(async () => {
    if (!isTauriRuntime()) return;
    wifiLoadedRef.current = true;
    setWifiLoading(true);
    setError(null);
    try {
      setWifis(await getSavedWifiProfiles());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWifiLoading(false);
    }
  }, []);

  const loadDisk = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setDiskLoading(true);
    setError(null);
    try {
      setDiskReport(await scanDiskUsage());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDiskLoading(false);
    }
  }, []);

  const loadApps = useCallback(async () => {
    if (!isTauriRuntime()) return;
    appsLoadedRef.current = true;
    setAppsLoading(true);
    setError(null);
    try {
      setApps(await getInstalledApps());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAppsLoading(false);
    }
  }, []);

  const loadPower = useCallback(async () => {
    if (!isTauriRuntime()) return;
    powerLoadedRef.current = true;
    setPowerLoading(true);
    setError(null);
    try {
      setPower(await getPowerStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPowerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'wifi' && !wifiLoadedRef.current) void loadWifis();
    if (subTab === 'apps' && !appsLoadedRef.current) void loadApps();
    if (subTab === 'power' && !powerLoadedRef.current) void loadPower();
  }, [subTab, loadWifis, loadApps, loadPower]);

  const filteredWifis = useMemo(() => {
    const q = wifiQuery.trim().toLowerCase();
    if (!q) return wifis;
    return wifis.filter((w) => w.ssid.toLowerCase().includes(q));
  }, [wifis, wifiQuery]);

  const filteredApps = useMemo(() => {
    const q = appQuery.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.display_name.toLowerCase().includes(q) || a.publisher.toLowerCase().includes(q)
    );
  }, [apps, appQuery]);

  const toggleReveal = (ssid: string) => {
    setRevealedWifi((prev) => {
      const next = new Set(prev);
      if (next.has(ssid)) next.delete(ssid);
      else next.add(ssid);
      return next;
    });
  };

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    });
  };

  const runPowerAction = async (fn: () => Promise<ActionResult>) => {
    setPowerBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fn();
      setResult(res);
      onLogUpdated?.();
      await loadPower();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPowerBusy(false);
    }
  };

  const tabs: { id: UtilityTab; label: string; icon: typeof Wifi }[] = [
    { id: 'wifi', label: 'Mật khẩu Wi-Fi', icon: Wifi },
    { id: 'disk', label: 'Tìm file nặng', icon: HardDrive },
    { id: 'apps', label: 'Gỡ ứng dụng', icon: PackageMinus },
    { id: 'power', label: 'Pin & Nguồn điện', icon: BatteryCharging },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <h1 className="text-base font-bold text-slate-900 dark:text-white">
          Tiện ích Windows hằng ngày
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Xem lại mật khẩu Wi-Fi đã lưu, tìm thư mục chiếm đầy ổ C:, gỡ app nhanh và tối ưu pin/nguồn điện.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
                setResult(null);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                subTab === id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      {/* Tab: Wi-Fi Passwords */}
      {subTab === 'wifi' && (
        <div className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={wifiQuery}
                onChange={(e) => setWifiQuery(e.target.value)}
                placeholder="Tìm tên mạng Wi-Fi..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadWifis()}
              disabled={wifiLoading}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {wifiLoading ? 'Đang đọc...' : 'Tải lại'}
            </button>
          </div>

          {wifiLoading ? (
            <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              Đang đọc danh sách mạng Wi-Fi đã lưu...
            </div>
          ) : filteredWifis.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">
              {wifiQuery.trim()
                ? 'Không tìm thấy mạng Wi-Fi khớp từ khóa tìm kiếm.'
                : 'Không tìm thấy mạng Wi-Fi nào đã lưu trên máy này (có thể máy dùng mạng LAN hoặc chưa từng kết nối Wi-Fi).'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/60 rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
              {filteredWifis.map((w) => {
                const shown = revealedWifi.has(w.ssid);
                return (
                  <div
                    key={w.ssid}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{w.ssid}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {w.security}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                        {w.password ? (shown ? w.password : '••••••••') : 'Không có mật khẩu'}
                      </code>
                      {w.password && (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleReveal(w.ssid)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          >
                            {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyText(w.ssid, w.password)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Copy mật khẩu"
                          >
                            {copiedKey === w.ssid ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab: Disk Usage */}
      {subTab === 'disk' && (
        <div className="glass-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Quét thư mục cá nhân &amp; file nặng (&gt; 50 MB)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {diskReport ? diskReport.summary : 'Bấm quét để biết thứ gì đang chiếm nhiều dung lượng ổ C:.'}
              </p>
            </div>
            <button
              type="button"
              disabled={diskLoading}
              onClick={() => void loadDisk()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {diskLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {diskLoading ? 'Đang quét...' : diskReport ? 'Quét lại' : 'Quét ngay'}
            </button>
          </div>

          {diskReport && (
            <>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {diskReport.folders.map((f) => (
                  <div
                    key={f.path}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 px-3.5 py-2.5 text-xs dark:border-slate-700/60 dark:bg-slate-900/40"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-900 dark:text-white">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{f.size_label}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void openFolderPath(f.path)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <FolderOpen className="h-3 w-3" />
                      Mở
                    </button>
                  </div>
                ))}
              </div>

              {diskReport.large_files.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Top file lớn nhất ({diskReport.large_files.length})
                  </div>
                  <div className="max-h-60 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
                    {diskReport.large_files.map((lf) => (
                      <div
                        key={lf.path}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900 dark:text-white">
                            {lf.name}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {lf.modified} · {lf.path}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                          {lf.size_mb >= 1024 ? `${(lf.size_mb / 1024).toFixed(2)} GB` : `${lf.size_mb} MB`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab: Installed Apps */}
      {subTab === 'apps' && (
        <div className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={appQuery}
                onChange={(e) => setAppQuery(e.target.value)}
                placeholder="Tìm phần mềm cần gỡ..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadApps()}
              disabled={appsLoading}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {appsLoading ? 'Đang tải...' : 'Làm mới'}
            </button>
          </div>

          {appsLoading ? (
            <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
              Đang tải danh sách ứng dụng...
            </div>
          ) : filteredApps.length === 0 ? (
            <p className="py-4 text-xs text-slate-500">
              {appQuery.trim()
                ? 'Không tìm thấy ứng dụng khớp từ khóa tìm kiếm.'
                : 'Chưa đọc được danh sách ứng dụng nào. Hãy bấm Làm mới để thử lại.'}
            </p>
          ) : (
            <div className="max-h-96 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
              {filteredApps.map((app, idx) => (
                <div
                  key={`${app.display_name}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-slate-900 dark:text-white">
                      {app.display_name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {app.publisher || 'Không rõ hãng'}
                      {app.version ? ` · v${app.version}` : ''}
                      {app.size_mb > 0 ? ` · ${app.size_mb} MB` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!window.confirm(`Mở trình gỡ cài đặt cho "${app.display_name}"?`)) return;
                      void uninstallApp(app.uninstall_string).catch((err) =>
                        setError(err instanceof Error ? err.message : String(err))
                      );
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    Gỡ
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Power & Battery */}
      {subTab === 'power' && (
        <div className="glass-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Chế độ pin &amp; hiệu năng
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hiện tại:{' '}
                <strong>
                  {powerLoading
                    ? 'Đang tải...'
                    : power?.active_plan_name || 'Chưa đọc được dữ liệu'}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadPower()}
              disabled={powerLoading || powerBusy}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {powerLoading ? 'Đang tải...' : 'Làm mới'}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { id: 'saver' as const, label: 'Tiết kiệm pin', desc: 'Phù hợp laptop rút sạc' },
              { id: 'balanced' as const, label: 'Cân bằng', desc: 'Khuyến nghị mặc định' },
              { id: 'high' as const, label: 'Hiệu năng cao', desc: 'Tối đa tốc độ khi cắm sạc' },
            ].map((p) => {
              const active = power?.active_plan === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={powerBusy}
                  onClick={() => void runPowerAction(() => setPowerPlan(p.id))}
                  className={`rounded-xl border p-3.5 text-left text-xs transition disabled:opacity-60 ${
                    active
                      ? 'border-sky-500 bg-sky-50/80 dark:bg-sky-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                    <Zap className={`h-3.5 w-3.5 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                    {p.label}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{p.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2.5 border-t border-slate-200/70 pt-3 dark:border-slate-700/60">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Chế độ Ngủ đông (Hibernate)
                </div>
                <div className="text-[11px] text-slate-500">
                  {power?.hibernate_enabled
                    ? `Đang bật — file hiberfil.sys chiếm khoảng ${power.hiberfil_gb} GB ổ C:.`
                    : 'Đang tắt — đã giải phóng dung lượng ổ C:.'}
                </div>
              </div>
              <button
                type="button"
                disabled={powerBusy || !power}
                onClick={() =>
                  void runPowerAction(() => setHibernateEnabled(!power!.hibernate_enabled))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {power?.hibernate_enabled ? 'Tắt Hibernate' : 'Bật Hibernate'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  Khởi động nhanh (Fast Startup)
                </div>
                <div className="text-[11px] text-slate-500">
                  {power?.fast_startup_enabled
                    ? 'Đang bật (tắt nếu hay gặp lỗi kẹt driver / Windows Update).'
                    : 'Đang tắt (máy tắt sạch hoàn toàn mỗi lần Shutdown).'}
                </div>
              </div>
              <button
                type="button"
                disabled={powerBusy || !power}
                onClick={() =>
                  void runPowerAction(() => setFastStartupEnabled(!power!.fast_startup_enabled))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {power?.fast_startup_enabled ? 'Tắt Fast Startup' : 'Bật Fast Startup'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
