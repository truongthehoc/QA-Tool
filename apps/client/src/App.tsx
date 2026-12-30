import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  Activity,
  ArrowUpCircle,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Download,
  FileCheck2,
  FileWarning,
  Gauge,
  HardDrive,
  Headphones,
  Heart,
  Home,
  KeyRound,
  Layers,
  Loader2,
  Minus,
  Monitor,
  Network,
  RefreshCw,
  Rocket,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Usb,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OfflineSoftwareItemDTO, UpdateCheckResponse } from '@it-tool/shared';
import { AdminPromptModal } from './components/AdminPromptModal';
import type { CommandPaletteItem } from './components/CommandPalette';
import { HeaderSearch } from './components/HeaderSearch';
import { SeasonalBackdrop } from './components/SeasonalBackdrop';
import { SeasonalCornerOrnament } from './components/SeasonalCornerOrnament';
import { SimpleHomePage } from './components/SimpleHomePage';
import { SupportReportModal } from './components/SupportReportModal';
import { UpdateModal } from './components/UpdateModal';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AudioFixPage } from './pages/AudioFixPage';
import { BackupPage } from './pages/BackupPage';
import { DonatePage } from './pages/DonatePage';
import { DomainPage } from './pages/DomainPage';
import { DriverPage } from './pages/DriverPage';
import { HealthToolsPage } from './pages/HealthToolsPage';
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
import { UsbBootPage } from './pages/UsbBootPage';
import { UtilitiesPage } from './pages/UtilitiesPage';
import { WindowsFixesPage } from './pages/WindowsFixesPage';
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
  relaunchAsAdmin,
  startInstallQueue,
} from './services/tauri';
import { checkLatestRelease } from './services/updater';
import type { SystemInfoResponse } from './types';

type TabKey =
  | 'overview'
  | 'opt-windows'
  | 'opt-startup'
  | 'opt-cleanup'
  | 'tool-netfx'
  | 'tool-license'
  | 'tool-domain'
  | 'tool-drivers'
  | 'tool-backup'
  | 'tool-usb-boot'
  | 'software'
  | 'utilities'
  | 'win-fixes'
  | 'health'
  | 'printer'
  | 'audio'
  | 'network'
  | 'signing'
  | 'office'
  | 'system'
  | 'donate'
  | 'settings';

const ADMIN_REQUIRED_TABS = new Set<TabKey>([
  'software',
  'printer',
  'audio',
  'network',
  'signing',
  'office',
  'win-fixes',
  'health',
  'opt-windows',
  'opt-startup',
  'opt-cleanup',
  'tool-domain',
  'tool-drivers',
  'tool-backup',
  'tool-usb-boot',
  'tool-license',
  'tool-netfx',
]);

const OPTIMIZE_ITEMS: { key: TabKey; label: string; icon: typeof Monitor }[] = [
  { key: 'opt-windows', label: 'Windows', icon: Monitor },
  { key: 'opt-startup', label: 'Khởi chạy', icon: Rocket },
  { key: 'opt-cleanup', label: 'Dọn dẹp', icon: Trash2 },
];

const ADVANCED_ITEMS: { key: TabKey; label: string; icon: typeof Layers }[] = [
  { key: 'tool-domain', label: 'Tên PC & Domain', icon: Building2 },
  { key: 'tool-drivers', label: 'Cập nhật Driver', icon: Cpu },
  { key: 'tool-backup', label: 'Backup & Restore', icon: HardDrive },
  { key: 'tool-usb-boot', label: 'Tạo USB Boot', icon: Usb },
  { key: 'tool-license', label: 'Quản lý bản quyền', icon: KeyRound },
  { key: 'tool-netfx', label: '.NET Framework', icon: Layers },
];

const INSTALLED_STORAGE_KEY = 'it_tool_installed_software_ids';

const PRIMARY_ITEMS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: 'overview', label: 'Tổng quan', icon: Home },
  { key: 'software', label: 'Ứng dụng & Phần mềm', icon: Download },
  { key: 'utilities', label: 'Tiện ích hằng ngày', icon: SlidersHorizontal },
  { key: 'system', label: 'Phần cứng & Hệ thống', icon: Cpu },
];

const QUICK_FIX_ITEMS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: 'health', label: 'Chẩn đoán 1-Click', icon: Activity },
  { key: 'win-fixes', label: 'Lỗi lặt vặt Windows', icon: Sparkles },
  { key: 'printer', label: 'Sửa lỗi máy in', icon: Wrench },
  { key: 'audio', label: 'Sửa lỗi âm thanh', icon: Volume2 },
  { key: 'network', label: 'Mạng & DNS', icon: Network },
  { key: 'signing', label: 'Ký số & Trình duyệt', icon: FileCheck2 },
  { key: 'office', label: 'Office & File lock', icon: FileWarning },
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
  const { config, setUiMode } = useTheme();
  const [tab, setTab] = useState<TabKey>('overview');
  const [optimizeOpen, setOptimizeOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Auto-collapse any sidebar dropdown group that does not contain the active tab
  useEffect(() => {
    setOptimizeOpen(tab.startsWith('opt-'));
    setAdvancedOpen(tab.startsWith('tool-'));
  }, [tab]);
  const [version, setVersion] = useState('0.3.12');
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
  const [versionMenuOpen, setVersionMenuOpen] = useState(false);
  const versionMenuRef = useRef<HTMLDivElement | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [copiedInfo, setCopiedInfo] = useState(false);
  const [pendingAdminTab, setPendingAdminTab] = useState<TabKey | null>(null);
  const [elevating, setElevating] = useState(false);
  const [elevateError, setElevateError] = useState<string | null>(null);
  const [dismissedAdminTabs, setDismissedAdminTabs] = useState<Set<TabKey>>(() => new Set());

  const navigateTab = useCallback(
    (nextTab: TabKey) => {
      if (
        isTauriRuntime() &&
        !isAdmin &&
        ADMIN_REQUIRED_TABS.has(nextTab) &&
        !dismissedAdminTabs.has(nextTab)
      ) {
        setElevateError(null);
        setPendingAdminTab(nextTab);
        return;
      }
      setTab(nextTab);
    },
    [isAdmin, dismissedAdminTabs]
  );

  const handleElevateToAdmin = useCallback(async () => {
    setElevating(true);
    setElevateError(null);
    try {
      await relaunchAsAdmin();
    } catch (err) {
      setElevateError(
        err instanceof Error ? err.message : String(err || 'Không thể cấp quyền Administrator.')
      );
      setElevating(false);
    }
  }, []);

  useEffect(() => {
    if (!versionMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (versionMenuRef.current && !versionMenuRef.current.contains(e.target as Node)) {
        setVersionMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVersionMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [versionMenuOpen]);

  const handleCopySystemSummary = useCallback(() => {
    if (!sysInfo) return;
    const primaryNet =
      sysInfo.networks.find((n) => n.ipv4 === sysInfo.primary_ipv4) ?? sysInfo.networks[0];
    const diskSummary = sysInfo.disks
      .map((d) => `${d.mount_point} ${d.available_gb.toFixed(1)}/${d.total_gb.toFixed(0)}GB trống`)
      .join(', ');
    const lines = [
      `Hostname: ${sysInfo.hostname}`,
      `Windows: ${sysInfo.windows_version} (Build ${sysInfo.windows_build}, ${sysInfo.architecture})`,
      `IPv4: ${sysInfo.primary_ipv4 ?? 'N/A'} | MAC: ${primaryNet?.mac_address ?? 'N/A'}`,
      `CPU: ${sysInfo.cpu_name} (${sysInfo.cpu_cores}C/${sysInfo.cpu_threads}T)`,
      `RAM: ${sysInfo.ram_used_gb.toFixed(1)} / ${sysInfo.ram_total_gb.toFixed(1)} GB (${sysInfo.ram_used_percent.toFixed(0)}%)`,
      `Ổ cứng: ${diskSummary || 'N/A'}`,
      `QA AIO Tool: v${version}`,
    ];
    void navigator.clipboard.writeText(lines.join('\n')).then(() => {
      setCopiedInfo(true);
      window.setTimeout(() => setCopiedInfo(false), 1800);
    });
  }, [sysInfo, version]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const paletteItems = useMemo<CommandPaletteItem[]>(
    () => [
      { id: 'overview', label: 'Tổng quan', description: 'Màn hình chính & thông số nhanh', group: 'Điều hướng', keywords: 'home dashboard', action: () => setTab('overview') },
      { id: 'software', label: 'Ứng dụng & Phần mềm', description: 'Cài đặt ngầm & gói cài nhanh (bundles)', group: 'Điều hướng', keywords: 'install bundle offline', action: () => setTab('software') },
      { id: 'utilities', label: 'Tiện ích hằng ngày', description: 'Xem mật khẩu Wi-Fi, tìm file nặng, gỡ app, Pin & Nguồn', group: 'Điều hướng', keywords: 'wifi password mat khau dung luong file nang uninstall go app pin hibernate', action: () => setTab('utilities') },
      { id: 'system', label: 'Phần cứng & Hệ thống', description: 'CPU, RAM, GPU, ổ cứng, IP/MAC', group: 'Điều hướng', keywords: 'hardware ip mac spec', action: () => setTab('system') },
      { id: 'health', label: 'Chẩn đoán 1-Click & Remote Support', description: 'Health Check, w32tm, SMART, SFC/DISM, AnyDesk/UltraViewer/RDP', group: 'Sửa lỗi', keywords: 'health smart sfc dism time w32tm anydesk ultraviewer rdp', action: () => setTab('health') },
      { id: 'win-fixes', label: 'Sửa lỗi lặt vặt Windows', description: 'Explorer/icon trắng, Bluetooth/Wi-Fi, Webcam/Mic, Microsoft Store', group: 'Sửa lỗi', keywords: 'explorer taskbar icon bluetooth wifi webcam camera mic store wsreset', action: () => setTab('win-fixes') },
      { id: 'printer', label: 'Sửa lỗi máy in', description: 'Reset Spooler, lỗi 0x0000011b / 0x00000709 / 0x0000007c', group: 'Sửa lỗi', keywords: 'printer spooler 11b 709 7c 6d9 3e3', action: () => setTab('printer') },
      { id: 'audio', label: 'Sửa lỗi âm thanh', description: 'Restart Audiosrv, quét thiết bị, Sound Control Panel', group: 'Sửa lỗi', keywords: 'audio sound loa tai nghe mic', action: () => setTab('audio') },
      { id: 'network', label: 'Sửa lỗi mạng & DNS', description: 'Flush DNS, renew DHCP, reset Winsock/TCP-IP', group: 'Sửa lỗi', keywords: 'network dns dhcp winsock ping wifi lan', action: () => setTab('network') },
      { id: 'signing', label: 'Ký số & Trình duyệt', description: 'Kiểm tra hạn chứng thư số, dọn cache trình duyệt, reset Proxy/TLS', group: 'Sửa lỗi', keywords: 'cert chu ky so token tls proxy cache chrome edge', action: () => setTab('signing') },
      { id: 'office', label: 'Office & File lock', description: 'Đóng tiến trình treo, xoá cache Office, kiểm tra quyền SMB', group: 'Sửa lỗi', keywords: 'word excel outlook cache lock smb', action: () => setTab('office') },
      { id: 'domain', label: 'Đổi tên PC & Join Domain', description: 'Xem trạng thái Workgroup/Domain, đổi tên NetBIOS và Join AD', group: 'Nâng cao', keywords: 'domain rename doi ten pc computer name ad workgroup ou', action: () => { setAdvancedOpen(true); setTab('tool-domain'); } },
      { id: 'drivers', label: 'Quét & Cập nhật Driver', description: 'Tự nhận diện hãng máy, tìm driver WHQL qua Windows Update', group: 'Nâng cao', keywords: 'driver dell lenovo hp asus acer cap nhat', action: () => { setAdvancedOpen(true); setTab('tool-drivers'); } },
      { id: 'backup', label: 'Backup Windows & Hướng dẫn Restore', description: 'Restore Point, sao lưu Driver/Wi-Fi/App, System Image (wbadmin)', group: 'Nâng cao', keywords: 'backup restore sao luu khoi phuc ghost wbadmin rstrui', action: () => { setAdvancedOpen(true); setTab('tool-backup'); } },
      { id: 'usb-boot', label: 'Tạo USB Boot Windows', description: 'UEFI/GPT (tự tách WIM), Legacy/MBR, Bypass Win 11', group: 'Nâng cao', keywords: 'usb boot iso uefi gpt mbr legacy rufus windows 11 bypass', action: () => { setAdvancedOpen(true); navigateTab('tool-usb-boot'); } },
      { id: 'license', label: 'Bản quyền Windows & Office / Home→Pro', description: 'Kiểm tra kích hoạt Win + Office & nâng cấp Home lên Pro', group: 'Nâng cao', keywords: 'license key kich hoat win office 365 home pro upgrade', action: () => { setAdvancedOpen(true); setTab('tool-license'); } },
      { id: 'opt-cleanup', label: 'Dọn dẹp hệ thống', description: 'Xoá file tạm & giải phóng ổ đĩa', group: 'Tối ưu', keywords: 'clean temp disk', action: () => { setOptimizeOpen(true); setTab('opt-cleanup'); } },
      { id: 'opt-startup', label: 'Quản lý khởi chạy', description: 'Bật/tắt ứng dụng khởi động cùng Windows', group: 'Tối ưu', keywords: 'startup boot', action: () => { setOptimizeOpen(true); setTab('opt-startup'); } },
      { id: 'opt-windows', label: 'Tối ưu Windows', description: 'Tinh chỉnh hiệu năng Windows', group: 'Tối ưu', keywords: 'windows tweak', action: () => { setOptimizeOpen(true); setTab('opt-windows'); } },
      { id: 'netfx', label: '.NET Framework', description: 'Kiểm tra & cài đặt .NET Framework', group: 'Nâng cao', keywords: 'dotnet netfx', action: () => { setAdvancedOpen(true); setTab('tool-netfx'); } },
      { id: 'donate', label: 'Donate / Ủng hộ tác giả', description: 'Thông điệp cảm ơn và mã QR ngân hàng', group: 'Tiện ích', keywords: 'donate ung ho qr bank cafe tac gia', action: () => setTab('donate') },
      { id: 'settings', label: 'Cài đặt ứng dụng', description: 'Giao diện, cỡ chữ, chế độ Đơn giản/IT, liên hệ IT', group: 'Hệ thống', keywords: 'settings theme log font scale', action: () => setTab('settings') },
      { id: 'support-report', label: 'Báo lỗi cho IT (1-Click)', description: 'Gom thông số máy + log gần nhất gửi Zalo / Teams', group: 'Tiện ích', keywords: 'report bao loi it zalo hotline', action: () => setReportOpen(true) },
      { id: 'toggle-ui-mode', label: config.ui_mode === 'simple' ? 'Chuyển sang Chế độ IT Pro' : 'Chuyển sang Chế độ Đơn giản', description: 'Đổi giao diện giữa người dùng phổ thông và kỹ thuật viên IT', group: 'Tiện ích', keywords: 'simple pro don gian che do', action: () => { void setUiMode(config.ui_mode === 'simple' ? 'pro' : 'simple'); setTab('overview'); } },
      ...(sysInfo
        ? [{ id: 'copy-info', label: 'Copy thông tin máy (Ticket/Zalo)', description: `${sysInfo.hostname} · ${sysInfo.primary_ipv4 ?? 'N/A'}`, group: 'Tiện ích', keywords: 'copy info ticket zalo', action: handleCopySystemSummary }]
        : []),
    ],
    [sysInfo, handleCopySystemSummary, config.ui_mode, setUiMode]
  );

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
        className="relative z-40 flex h-14 shrink-0 select-none items-center justify-between pl-5 pr-3"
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

        <div className="flex items-center gap-1.5">
          <HeaderSearch
            items={paletteItems}
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
          />

          {sysInfo && (
            <button
              type="button"
              onClick={handleCopySystemSummary}
              title="Copy thông tin máy nhanh để gửi Zalo / Ticket"
              aria-label="Copy thông tin máy"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-slate-600 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white dark:bg-slate-900/75 dark:text-slate-300 dark:ring-slate-700/80 dark:hover:bg-slate-800"
            >
              {copiedInfo ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4 text-slate-500 dark:text-slate-300" />
              )}
            </button>
          )}

          <button
            type="button"
            disabled={sysLoading}
            onClick={loadSystemInfo}
            title="Làm mới thông số hệ thống"
            aria-label="Làm mới thông số hệ thống"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white disabled:opacity-60 dark:bg-slate-900/75 dark:text-slate-200 dark:ring-slate-700/80 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-4 w-4 shrink-0 text-sky-500 ${sysLoading ? 'animate-spin' : ''}`} />
          </button>

          <div ref={versionMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setVersionMenuOpen((open) => !open)}
              aria-label="Thông tin phiên bản & kiểm tra cập nhật"
              aria-expanded={versionMenuOpen}
              title={
                hasUpdate && updateInfo?.latest
                  ? `Có phiên bản mới: v${updateInfo.latest.version}`
                  : `Phiên bản v${version}`
              }
              className="relative flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-slate-700 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white dark:bg-slate-900/75 dark:text-slate-200 dark:ring-slate-700/80 dark:hover:bg-slate-800"
            >
              {checkingUpdate ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500" />
              ) : (
                <ArrowUpCircle
                  className={`h-4 w-4 shrink-0 ${
                    hasUpdate ? 'text-rose-500' : 'text-sky-500'
                  }`}
                />
              )}
              {hasUpdate && (
                <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900" />
                </span>
              )}
            </button>

            {versionMenuOpen && (
              <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Phiên bản hiện tại
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                    v{version}
                  </span>
                </div>

                {hasUpdate && updateInfo?.latest && (
                  <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                    Đã có bản mới: <strong className="font-mono">v{updateInfo.latest.version}</strong>
                  </p>
                )}

                {!hasUpdate && versionNotice && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                    {versionNotice}
                  </p>
                )}

                <div className="mt-2.5 flex flex-col gap-1.5">
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={() => void handleCheckUpdate(undefined, false)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
                  >
                    {checkingUpdate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {checkingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Utility Icons: Báo lỗi / Donate / Cài đặt */}
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            title="Báo lỗi cho IT"
            aria-label="Báo lỗi cho IT"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/80 text-sky-600 shadow-xs ring-1 ring-white/90 backdrop-blur-md transition hover:bg-white dark:bg-slate-900/75 dark:text-sky-400 dark:ring-slate-700/80 dark:hover:bg-slate-800"
          >
            <Headphones className="h-4 w-4 shrink-0" />
          </button>

          <button
            type="button"
            disabled={isForceUpdate}
            onClick={() => setTab('donate')}
            title="Donate / Ủng hộ tác giả"
            aria-label="Donate"
            className={`flex h-8 w-8 items-center justify-center rounded-full shadow-xs ring-1 backdrop-blur-md transition disabled:opacity-50 ${
              tab === 'donate'
                ? 'bg-rose-50 text-rose-600 ring-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-700'
                : 'bg-white/80 text-rose-500 ring-white/90 hover:bg-rose-50/90 dark:bg-slate-900/75 dark:text-rose-400 dark:ring-slate-700/80 dark:hover:bg-rose-950/40'
            }`}
          >
            <Heart className="h-4 w-4 shrink-0" />
          </button>

          <button
            type="button"
            disabled={isForceUpdate}
            onClick={() => setTab('settings')}
            title="Cài đặt"
            aria-label="Cài đặt"
            className={`flex h-8 w-8 items-center justify-center rounded-full shadow-xs ring-1 backdrop-blur-md transition disabled:opacity-50 ${
              tab === 'settings'
                ? 'bg-sky-50 text-sky-600 ring-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:ring-sky-700'
                : 'bg-white/80 text-slate-600 ring-white/90 hover:bg-white dark:bg-slate-900/75 dark:text-slate-300 dark:ring-slate-700/80 dark:hover:bg-slate-800'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
          </button>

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

          <nav className="flex-1 space-y-3 overflow-y-auto pr-0.5">
            {/* Group 1: Primary */}
            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Tổng quan &amp; Cài đặt
              </div>
              {PRIMARY_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isForceUpdate}
                    onClick={() => navigateTab(item.key)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
                      active
                        ? 'bg-sky-50 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/60'
                        : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-sky-500' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Group 2: Quick Fixes */}
            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Sửa lỗi nhanh
              </div>
              {QUICK_FIX_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isForceUpdate}
                    onClick={() => navigateTab(item.key)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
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
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Group 3: Expandable Tối ưu & Nâng cao */}
            <div className="space-y-1 border-t border-slate-200/60 pt-2 dark:border-slate-700/50">
              <div className="px-2.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Tối ưu &amp; Nâng cao
              </div>

              <button
                type="button"
                disabled={isForceUpdate}
                onClick={() => setOptimizeOpen((v) => !v)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
                  tab.startsWith('opt-')
                    ? 'bg-white/75 text-slate-900 shadow-xs ring-1 ring-white/90 dark:bg-slate-800/70 dark:text-white dark:ring-slate-700/60'
                    : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                }`}
              >
                <Gauge className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span className="flex-1 truncate">Tối ưu hóa</span>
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
                        onClick={() => navigateTab(sub.key)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[13px] font-medium transition disabled:opacity-50 ${
                          active
                            ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                            : 'text-slate-600 hover:bg-white/55 dark:text-slate-400 dark:hover:bg-slate-800/45'
                        }`}
                      >
                        <SubIcon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-sky-500' : 'text-slate-400'}`} />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                disabled={isForceUpdate}
                onClick={() => setAdvancedOpen((v) => !v)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-semibold transition disabled:opacity-50 ${
                  tab.startsWith('tool-')
                    ? 'bg-white/75 text-slate-900 shadow-xs ring-1 ring-white/90 dark:bg-slate-800/70 dark:text-white dark:ring-slate-700/60'
                    : 'text-slate-700 hover:bg-white/55 dark:text-slate-300 dark:hover:bg-slate-800/45'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span className="flex-1 truncate">Công cụ nâng cao</span>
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
                        onClick={() => navigateTab(sub.key)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-1.5 text-left text-[13px] font-medium transition disabled:opacity-50 ${
                          active
                            ? 'bg-white/90 text-sky-600 shadow-xs ring-1 ring-sky-200/80 dark:bg-slate-800/80 dark:text-sky-300 dark:ring-sky-800/50'
                            : 'text-slate-600 hover:bg-white/55 dark:text-slate-400 dark:hover:bg-slate-800/45'
                        }`}
                      >
                        <SubIcon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-sky-500' : 'text-slate-400'}`} />
                        {sub.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          <div className="mt-auto border-t border-slate-200/70 pt-2.5 dark:border-slate-700/60">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-800/70">
              <button
                type="button"
                onClick={() => {
                  void setUiMode('simple');
                  setTab('overview');
                }}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                  config.ui_mode === 'simple'
                    ? 'bg-white text-emerald-700 shadow-xs dark:bg-slate-900 dark:text-emerald-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                Đơn giản
              </button>
              <button
                type="button"
                onClick={() => {
                  void setUiMode('pro');
                  setTab('overview');
                }}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                  config.ui_mode !== 'simple'
                    ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                IT Pro
              </button>
            </div>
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

          {isTauriRuntime() && !isAdmin && (
            <div className="glass-card mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-amber-300/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
              <span className="inline-flex items-center gap-2 font-medium">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                Đang chạy quyền thường · Cấp quyền Admin 1 lần để mở khóa đầy đủ công cụ sửa lỗi &amp; cài đặt.
              </span>
              <button
                type="button"
                disabled={elevating}
                onClick={() => void handleElevateToAdmin()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-amber-600 px-3 py-1 font-semibold text-white shadow-xs transition hover:bg-amber-700 disabled:opacity-60"
              >
                {elevating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {elevating ? 'Đang mở UAC...' : 'Cấp quyền Admin'}
              </button>
            </div>
          )}

          {tab === 'overview' && config.ui_mode === 'simple' && (
            <SimpleHomePage
              onOpenSoftware={() => navigateTab('software')}
              onOpenReport={() => setReportOpen(true)}
              onNavigate={(nextTab) => navigateTab(nextTab as TabKey)}
              onSwitchToPro={() => void setUiMode('pro')}
              onLogUpdated={() => setLogTick((n) => n + 1)}
            />
          )}

          {tab === 'overview' && config.ui_mode !== 'simple' && (
            <OverviewPage
              data={sysInfo}
              loading={sysLoading}
              error={sysError}
              isAdmin={isAdmin}
              clientVersion={version}
              updateInfo={updateInfo}
              onNavigate={(nextTab) => navigateTab(nextTab)}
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
              {tab === 'tool-domain' && (
                <DomainPage
                  onLogUpdated={() => setLogTick((n) => n + 1)}
                  onIdentityChanged={() => void loadSystemInfo()}
                />
              )}
              {tab === 'tool-drivers' && (
                <DriverPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'tool-backup' && (
                <BackupPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'tool-usb-boot' && (
                <UsbBootPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'tool-license' && (
                <LicensePage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'utilities' && (
                <UtilitiesPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'win-fixes' && (
                <WindowsFixesPage onLogUpdated={() => setLogTick((n) => n + 1)} />
              )}
              {tab === 'health' && (
                <HealthToolsPage
                  onNavigate={(nextTab) => setTab(nextTab as TabKey)}
                  onLogUpdated={() => setLogTick((n) => n + 1)}
                />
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
              {tab === 'donate' && <DonatePage />}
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

      <SupportReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        clientVersion={version}
        systemInfo={sysInfo}
      />

      <AdminPromptModal
        open={pendingAdminTab !== null}
        loading={elevating}
        error={elevateError}
        onElevate={() => void handleElevateToAdmin()}
        onContinueWithoutAdmin={() => {
          if (pendingAdminTab) {
            const next = pendingAdminTab;
            setDismissedAdminTabs((prev) => new Set(prev).add(next));
            setPendingAdminTab(null);
            setTab(next);
          }
        }}
        onClose={() => {
          setPendingAdminTab(null);
          setElevateError(null);
        }}
      />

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
