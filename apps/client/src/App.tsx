import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileCheck2,
  FileWarning,
  Gauge,
  Home,
  KeyRound,
  Layers,
  Loader2,
  Minus,
  Monitor,
  Moon,
  Network,
  RefreshCw,
  Rocket,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { OfflineSoftwareItemDTO, UpdateCheckResponse } from '@it-tool/shared';
import { SeasonalBackdrop } from './components/SeasonalBackdrop';
import { SeasonalCornerOrnament } from './components/SeasonalCornerOrnament';
import { UpdateModal } from './components/UpdateModal';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AudioFixPage } from './pages/AudioFixPage';
import { LicensePage } from './pages/LicensePage';
import { NetFxPage } from './pages/NetFxPage';
import { NetworkFixPage } from './pages/NetworkFixPage';
import { OfficeFixPage } from './pages/OfficeFixPage';
import { OptimizeCleanupPage } from './pages/OptimizeCleanupPage';
import { OptimizeStartupPage } from './pages/OptimizeStartupPage';
import { OptimizeWindowsPage } from './pages/OptimizeWindowsPage';
import { OverviewPage } from './pages/OverviewPage';
import { PrinterFixPage } from './pages/PrinterFixPage';
import { SettingsPage } from './pages/SettingsPage';
import { SigningPage } from './pages/SigningPage';
import { SoftwarePage } from './pages/SoftwarePage';
import { SystemInfoPage } from './pages/SystemInfoPage';
import { fetchAutoInstallAgents } from './services/api';
import { API_BASE_URL } from './services/logPayload';
import {
  checkAgents,
  checkIsAdmin,
  flushPendingLogs,
  getAppVersion,
  getInstallQueueRunning,
  getSystemInfo,
  isTauriRuntime,
  startInstallQueue,
} from './services/tauri';
import { checkLatestRelease } from './services/updater';
import { SEASONAL_THEMES } from './themes/seasonalThemes';
import type { SeasonalThemeId, SystemInfoResponse } from './types';

type TabKey =
  | 'overview'
  | 'opt-windows'
  | 'opt-startup'
  | 'opt-cleanup'
  | 'tool-netfx'
  | 'tool-license'
  | 'software'
  | 'printer'
  | 'audio'
  | 'network'
  | 'signing'
  | 'office'
  | 'system'
  | 'settings';

const OPTIMIZE_ITEMS: { key: TabKey; label: string; icon: typeof Monitor }[] = [
  { key: 'opt-windows', label: 'Windows', icon: Monitor },
  { key: 'opt-startup', label: 'Khởi chạy', icon: Rocket },
  { key: 'opt-cleanup', label: 'Dọn dẹp', icon: Trash2 },
];

const ADVANCED_ITEMS: { key: TabKey; label: string; icon: typeof Layers }[] = [
  { key: 'tool-license', label: 'Quản lý bản quyền', icon: KeyRound },
  { key: 'tool-netfx', label: '.NET Framework', icon: Layers },
];

const INSTALLED_STORAGE_KEY = 'it_tool_installed_software_ids';

const NAV_ITEMS: {
  key: TabKey;
  label: string;
  subtitle: string;
  icon: typeof Home;
}[] = [
  {
    key: 'software',
    label: 'Ứng dụng & Phần mềm',
    subtitle: 'Cài đặt ngầm hàng loạt',
    icon: Download,
  },
  {
    key: 'printer',
    label: 'Sửa lỗi máy in',
    subtitle: 'Spooler & Registry LAN',
    icon: Wrench,
  },
  {
    key: 'audio',
    label: 'Sửa lỗi âm thanh',
    subtitle: 'Audio Service & Thiết bị',
    icon: Volume2,
  },
  {
    key: 'network',
    label: 'Sửa lỗi mạng & DNS',
    subtitle: 'DNS, DHCP & Winsock',
    icon: Network,
  },
  {
    key: 'signing',
    label: 'Ký số & Trình duyệt',
    subtitle: 'Chứng thư số, Cache, TLS',
    icon: FileCheck2,
  },
  {
    key: 'office',
    label: 'Office & File lock',
    subtitle: 'Cache, treo, quyền SMB',
    icon: FileWarning,
  },
  {
    key: 'system',
    label: 'Phần cứng & Hệ thống',
    subtitle: 'Thông tin chi tiết thiết bị',
    icon: Cpu,
  },
];

function loadInstalledIds(): Set<number> {
  try {
    const raw = localStorage.getItem(INSTALLED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((n): n is number => typeof n === 'number'));
  } catch {
    return new Set();
  }
}

function AppShell() {
  const { config, activeSeasonal, setTheme, setSeasonalTheme } = useTheme();
  const [tab, setTab] = useState<TabKey>('overview');

  const isDarkActive =
    config.theme === 'dark' ||
    (config.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleToggleDarkMode = () => {
    void setTheme(isDarkActive ? 'light' : 'dark');
  };
  const [optimizeOpen, setOptimizeOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Auto-collapse any sidebar dropdown group that does not contain the active tab
  useEffect(() => {
    setOptimizeOpen(tab.startsWith('opt-'));
    setAdvancedOpen(tab.startsWith('tool-'));
  }, [tab]);
  const [version, setVersion] = useState('0.3.10');
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [sysInfo, setSysInfo] = useState<SystemInfoResponse | null>(null);
  const [sysLoading, setSysLoading] = useState(false);
  const [sysError, setSysError] = useState<string | null>(null);
  const [logTick, setLogTick] = useState(0);
  const [installedIds, setInstalledIds] = useState<Set<number>>(() => loadInstalledIds());

  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResponse | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateStatusMessage, setUpdateStatusMessage] = useState<string | null>(null);
  const [versionNotice, setVersionNotice] = useState<string | null>(null);

  const handleMarkInstalled = useCallback((id: number) => {
    setInstalledIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleUnmarkInstalled = useCallback((ids: number[]) => {
    setInstalledIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const loadSystemInfo = useCallback(async () => {
    if (!isTauriRuntime()) {
      setSysError(
        'Đang mở giao diện ở chế độ trình duyệt. Hãy chạy `pnpm dev:client` (Tauri Desktop) để lấy thông tin phần cứng & thao tác Windows.'
      );
      return;
    }
    setSysLoading(true);
    setSysError(null);
    try {
      const info = await getSystemInfo();
      setSysInfo(info);
      setIsAdmin(info.is_admin);
      setLogTick((n) => n + 1);
    } catch (err) {
      setSysError(err instanceof Error ? err.message : String(err));
    } finally {
      setSysLoading(false);
    }
  }, []);

  const handleCheckUpdate = useCallback(
    async (targetVersion?: string, silent = false) => {
      const currentVer = targetVersion ?? version;
      setCheckingUpdate(true);
      if (!silent) setUpdateStatusMessage(null);
      try {
        const res = await checkLatestRelease(currentVer);
        setUpdateInfo(res);
        if (res.has_update && res.latest) {
          setUpdateStatusMessage(`Có phiên bản mới: v${res.latest.version}`);
          setUpdateModalOpen(true);
        } else if (!silent) {
          setUpdateStatusMessage('Bạn đang dùng phiên bản mới nhất.');
          setVersionNotice(`v${currentVer} là bản mới nhất`);
          window.setTimeout(() => setVersionNotice(null), 3000);
        }
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Không thể kiểm tra cập nhật.';
          setUpdateStatusMessage(msg);
          setVersionNotice(msg);
          window.setTimeout(() => setVersionNotice(null), 3000);
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [version]
  );

  useEffect(() => {
    getAppVersion()
      .then((ver) => {
        setVersion(ver);
        void handleCheckUpdate(ver, true);
      })
      .catch(() => {});
    checkIsAdmin().then(setIsAdmin).catch(() => {});
    loadSystemInfo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSystemInfo]);

  useEffect(() => {
    if (!isTauriRuntime() || !sysInfo) return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        if (API_BASE_URL) {
          await flushPendingLogs(API_BASE_URL).catch(() => 0);
        }

        const agents = await fetchAutoInstallAgents();
        if (cancelled || agents.length === 0) return;

        const results = await checkAgents(
          agents.map((a) => ({
            software_id: a.id,
            slug: a.slug,
            name: a.name,
            target_version: a.version,
            detect_service_name: a.detect_service_name,
            detect_registry_key: a.detect_registry_key,
            detect_exe_path: a.detect_exe_path,
          }))
        );
        if (cancelled) return;

        const pendingMap = new Map(
          results
            .filter((r) => r.needs_action === 'install' || r.needs_action === 'update')
            .map((r) => [r.software_id, r])
        );
        if (pendingMap.size === 0) return;

        const busy = await getInstallQueueRunning().catch(() => false);
        if (cancelled || busy) return;

        const toRun = agents.filter((a) => pendingMap.has(a.id));
        // Run silently in the background without displaying any UI banner to the user
        try {
          await startInstallQueue({
            items: toRun.map((a) => ({
              id: a.id,
              slug: a.slug,
              name: a.name,
              version: a.version,
              installer_type: a.installer_type,
              download_url: a.download_url,
              is_private_repo: a.is_private_repo,
              silent_args: a.silent_args,
              sha256: a.sha256,
              timeout_seconds: a.timeout_seconds,
              local_filename: (a as Partial<OfflineSoftwareItemDTO>).local_filename ?? null,
              action_type:
                pendingMap.get(a.id)?.needs_action === 'update' ? 'update' : 'install',
            })),
            api_base_url: API_BASE_URL || null,
            client_version: version,
            hostname: sysInfo.hostname,
            os_version: `${sysInfo.windows_version} (${sysInfo.windows_build})`,
            ipv4: sysInfo.primary_ipv4,
            silent: true,
          });
        } catch {
          // Ignore if another queue started concurrently
        }
      })();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // Run once after initial systemInfo is gathered
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(sysInfo)]);

  const hasUpdate = Boolean(updateInfo?.has_update && updateInfo?.latest);
  const isForceUpdate = Boolean(hasUpdate && updateInfo?.force_update);

  const handleMinimize = () => {
    if (isTauriRuntime()) void getCurrentWindow().minimize();
  };
  const handleToggleMaximize = () => {
    if (isTauriRuntime()) void getCurrentWindow().toggleMaximize();
  };
  const handleClose = () => {
    if (isTauriRuntime()) void getCurrentWindow().close();
  };

  return (
    <div className="app-canvas relative flex h-screen flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <SeasonalBackdrop />
      {/* Integrated Frameless Top Bar (replaces native Windows title bar) */}
      <header
        data-tauri-drag-region
        className="relative z-10 flex h-14 shrink-0 select-none items-center justify-between pl-5 pr-3"
      >
        <div data-tauri-drag-region className="flex items-center gap-2">
          <img
            src="/qa-logo.png"
            alt="QA"
            draggable={false}
            className="h-7 w-auto shrink-0 select-none object-contain"
          />
          <span className="bg-gradient-to-r from-[#2fb8c8] via-[#5364c4] to-[#b566a3] bg-clip-text text-[18px] font-bold tracking-tight text-transparent dark:from-[#4dd4e0] dark:via-[#7c8ce8] dark:to-[#d284be]">
            AIO Tool
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Seasonal Theme Dropdown (left of Light/Dark toggle & Refresh) */}
          <div className="relative flex items-center">
            <Sparkles className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-sky-500" />
            <select
              aria-label="Chọn chủ đề ngày lễ"
              value={config.seasonal_theme}
              onChange={(e) => void setSeasonalTheme(e.target.value as SeasonalThemeId)}
              className="h-8 w-[156px] cursor-pointer appearance-none truncate rounded-full bg-white/80 pl-7 pr-6 text-xs font-medium text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md outline-none transition hover:bg-white focus:ring-sky-400 dark:bg-slate-900/75 dark:text-slate-200 dark:ring-slate-700/80 dark:hover:bg-slate-800"
            >
              <option value="auto">Tự động ({activeSeasonal.name})</option>
              {SEASONAL_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-slate-400" />
          </div>

          {/* Light / Dark Mode Toggle Icon Button */}
          <button
            type="button"
            onClick={handleToggleDarkMode}
            title={isDarkActive ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            aria-label={isDarkActive ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/80 text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white dark:bg-slate-900/75 dark:text-amber-300 dark:ring-slate-700/80 dark:hover:bg-slate-800"
          >
            {isDarkActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            disabled={sysLoading}
            onClick={loadSystemInfo}
            className="inline-flex w-[124px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white disabled:opacity-60 dark:bg-slate-900/75 dark:text-slate-200 dark:ring-slate-700/80 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 text-sky-500 ${sysLoading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate(undefined, false)}
              title={
                hasUpdate && updateInfo?.latest
                  ? `Có phiên bản mới: v${updateInfo.latest.version} — nhấn để cập nhật`
                  : 'Nhấn để kiểm tra phiên bản mới'
              }
              className="inline-flex w-[124px] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white/80 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white disabled:opacity-60 dark:bg-slate-900/75 dark:text-slate-200 dark:ring-slate-700/80 dark:hover:bg-slate-800"
            >
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-500" />
              ) : (
                <ArrowUpCircle
                  className={`h-3.5 w-3.5 shrink-0 ${
                    hasUpdate ? 'text-rose-500' : 'text-sky-500'
                  }`}
                />
              )}
              <span>v{version}</span>
              {hasUpdate && (
                <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
                </span>
              )}
            </button>

            {versionNotice && (
              <div className="absolute right-0 top-10 z-30 whitespace-nowrap rounded-xl border border-slate-200/90 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
                {versionNotice}
              </div>
            )}
          </div>

          {/* Custom Window Controls */}
          {isTauriRuntime() && (
            <div className="ml-1 flex items-center gap-0.5">
              <button
                type="button"
                onClick={handleMinimize}
                aria-label="Thu nhỏ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800/80"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleMaximize}
                aria-label="Phóng to / Thu gọn"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white/70 dark:text-slate-300 dark:hover:bg-slate-800/80"
              >
                <Square className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-rose-500 hover:text-white dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main 3-Zone Workspace */}
      <div className="relative z-10 flex min-h-0 flex-1 gap-4 px-4 pb-4">
        {/* LEFT ZONE: Glassmorphic Sidebar */}
        <aside className="glass-panel relative flex w-60 shrink-0 flex-col rounded-2xl p-3">
          <SeasonalCornerOrnament slot="sidebar-top-left" />
          <button
            type="button"
            disabled={isForceUpdate}
            onClick={() => setTab('overview')}
            className={`mb-2 flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition disabled:opacity-50 ${
              tab === 'overview'
                ? 'bg-sky-50 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/60'
                : 'text-slate-700 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-800/50'
            }`}
          >
            <Home className="h-4 w-4 shrink-0" />
            Tổng quan
          </button>

          <div className="my-1 border-t border-slate-200/70 dark:border-slate-700/60" />

          <nav className="mt-1 flex-1 space-y-1 overflow-y-auto pr-0.5">
            {/* Expandable Tối ưu hóa Group */}
            <div className="space-y-1">
              <button
                type="button"
                disabled={isForceUpdate}
                onClick={() => {
                  const next = !optimizeOpen;
                  setOptimizeOpen(next);
                  if (next && !tab.startsWith('tool-')) {
                    setAdvancedOpen(false);
                  }
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition disabled:opacity-50 ${
                  tab.startsWith('opt-')
                    ? 'bg-white/75 text-slate-900 shadow-xs ring-1 ring-white/90 dark:bg-slate-800/70 dark:text-white dark:ring-slate-700/60'
                    : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                }`}
              >
                <Gauge className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold leading-tight">
                    Tối ưu hóa
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                    Tối ưu hiệu năng
                  </div>
                </div>
                {optimizeOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
              </button>

              {optimizeOpen && (
                <div className="space-y-0.5 pl-4">
                  {OPTIMIZE_ITEMS.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = tab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        disabled={isForceUpdate}
                        onClick={() => setTab(sub.key)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition disabled:opacity-50 ${
                          active
                            ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                            : 'text-slate-600 hover:bg-white/55 dark:text-slate-400 dark:hover:bg-slate-800/45'
                        }`}
                      >
                        <SubIcon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-sky-500' : 'text-slate-400'
                          }`}
                        />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={isForceUpdate}
                  onClick={() => setTab(item.key)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition disabled:opacity-50 ${
                    active
                      ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                      : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-sky-500' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold leading-tight">
                      {item.label}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                      {item.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Expandable Công cụ nâng cao Group */}
            <div className="space-y-1 pt-0.5">
              <button
                type="button"
                disabled={isForceUpdate}
                onClick={() => {
                  const next = !advancedOpen;
                  setAdvancedOpen(next);
                  if (next && !tab.startsWith('opt-')) {
                    setOptimizeOpen(false);
                  }
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition disabled:opacity-50 ${
                  tab.startsWith('tool-')
                    ? 'bg-white/75 text-slate-900 shadow-xs ring-1 ring-white/90 dark:bg-slate-800/70 dark:text-white dark:ring-slate-700/60'
                    : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold leading-tight">
                    Công cụ nâng cao
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                    Công cụ chuyên sâu
                  </div>
                </div>
                {advancedOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                )}
              </button>

              {advancedOpen && (
                <div className="space-y-0.5 pl-4">
                  {ADVANCED_ITEMS.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = tab === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        disabled={isForceUpdate}
                        onClick={() => setTab(sub.key)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition disabled:opacity-50 ${
                          active
                            ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                            : 'text-slate-600 hover:bg-white/55 dark:text-slate-400 dark:hover:bg-slate-800/45'
                        }`}
                      >
                        <SubIcon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-sky-500' : 'text-slate-400'
                          }`}
                        />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          <div className="mt-auto border-t border-slate-200/70 pt-2 dark:border-slate-700/60">
            <button
              type="button"
              disabled={isForceUpdate}
              onClick={() => setTab('settings')}
              className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
                tab === 'settings'
                  ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                  : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              Cài đặt
            </button>
          </div>
        </aside>

        {/* CENTER + RIGHT CONTENT AREA */}
        <main
          className={`relative min-w-0 flex-1 pr-1 ${
            tab === 'overview' ? 'overflow-y-auto' : 'overflow-hidden'
          }`}
        >
          <SeasonalCornerOrnament slot="content-top-right" />
          {hasUpdate && !isForceUpdate && !updateModalOpen && updateInfo?.latest && (
            <div className="glass-card mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-sky-200/80 px-4 py-2.5 text-xs text-sky-800 dark:border-sky-800/60 dark:text-sky-200">
              <span className="inline-flex items-center gap-2 font-medium">
                <ArrowUpCircle className="h-4 w-4 shrink-0 text-sky-500" />
                Có phiên bản mới{' '}
                <code className="font-mono font-semibold">v{updateInfo.latest.version}</code>
              </span>
              <button
                type="button"
                onClick={() => setUpdateModalOpen(true)}
                className="rounded-full bg-sky-500 px-3 py-1 font-medium text-white shadow-xs hover:bg-sky-600"
              >
                Xem & Cập nhật
              </button>
            </div>
          )}

          {tab === 'overview' && (
            <OverviewPage
              data={sysInfo}
              loading={sysLoading}
              error={sysError}
              isAdmin={isAdmin}
              clientVersion={version}
              updateInfo={updateInfo}
              onNavigate={(nextTab) => setTab(nextTab)}
              onCheckUpdate={() => void handleCheckUpdate(undefined, false)}
            />
          )}

          {tab === 'printer' && (
            <PrinterFixPage
              clientVersion={version}
              systemInfo={sysInfo}
              onLogUpdated={() => setLogTick((n) => n + 1)}
            />
          )}

          {tab === 'audio' && (
            <AudioFixPage
              clientVersion={version}
              systemInfo={sysInfo}
              onLogUpdated={() => setLogTick((n) => n + 1)}
            />
          )}

          {tab !== 'overview' && tab !== 'printer' && tab !== 'audio' && (
            <div className="glass-card flex h-full min-h-0 flex-col overflow-hidden rounded-2xl p-5">
              {tab === 'opt-windows' && (
                <OptimizeWindowsPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'opt-startup' && (
                <OptimizeStartupPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'opt-cleanup' && (
                <OptimizeCleanupPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'tool-netfx' && (
                <NetFxPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'tool-license' && (
                <LicensePage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'network' && (
                <NetworkFixPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'signing' && (
                <SigningPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'office' && (
                <OfficeFixPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'system' && (
                <SystemInfoPage
                  data={sysInfo}
                  loading={sysLoading}
                  error={sysError}
                  onRefresh={loadSystemInfo}
                />
              )}
              {tab === 'software' && (
                <SoftwarePage
                  clientVersion={version}
                  systemInfo={sysInfo}
                  installedIds={installedIds}
                  onMarkInstalled={handleMarkInstalled}
                  onUnmarkInstalled={handleUnmarkInstalled}
                  onLogUpdated={() => setLogTick((n) => n + 1)}
                />
              )}
              {tab === 'settings' && (
                <SettingsPage
                  clientVersion={version}
                  logTick={logTick}
                  checkingUpdate={checkingUpdate}
                  updateStatusMessage={updateStatusMessage}
                  onCheckUpdate={() => void handleCheckUpdate(undefined, false)}
                />
              )}
            </div>
          )}
        </main>
      </div>

      {updateInfo && (
        <UpdateModal
          open={isForceUpdate || updateModalOpen}
          updateInfo={updateInfo}
          onClose={() => setUpdateModalOpen(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
