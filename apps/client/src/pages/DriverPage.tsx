import { getCurrentWebview } from '@tauri-apps/api/webview';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Ghost,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  backupActiveDrivers,
  checkDriverUpdates,
  cleanupOldDrivers,
  getDriverBackupInfo,
  installDriverUpdates,
  isTauriRuntime,
  openDriverUtility,
  removeGhostDevices,
  restartPnpDevice,
  restoreDriversFromFolder,
  scanCleanupCandidates,
  scanSystemDrivers,
  setDriverUpdatePolicy,
  updateDriverViaCatalog,
} from '../services/tauri';
import type {
  ActionResult,
  AvailableDriverUpdate,
  DriverBackupInfo,
  DriverCleanupOverview,
  DriverRecommendation,
  DriverScanResult,
} from '../types';

interface DriverPageProps {
  onLogUpdated?: () => void;
}

type DriverTab = 'scan' | 'backup' | 'offline' | 'cleanup';
type UpdateFilter = 'all' | 'required' | 'recommended';

function recommendationBadge(rec: DriverRecommendation): { label: string; cls: string } {
  switch (rec) {
    case 'required':
      return {
        label: 'Bắt buộc cài',
        cls: 'bg-rose-100 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/60',
      };
    case 'recommended':
      return {
        label: 'Nên cập nhật',
        cls: 'bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60',
      };
    case 'stable':
      return {
        label: 'Đang ổn định',
        cls: 'bg-emerald-100 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/60',
      };
    default:
      return {
        label: 'Tùy chọn',
        cls: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
      };
  }
}

export function DriverPage({ onLogUpdated }: DriverPageProps) {
  const [activeTab, setActiveTab] = useState<DriverTab>('scan');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  // Tab 1: Scan & Updates
  const [scan, setScan] = useState<DriverScanResult | null>(null);
  const [updates, setUpdates] = useState<AvailableDriverUpdate[]>([]);
  const [updateNote, setUpdateNote] = useState<string>('');
  const [updateHasError, setUpdateHasError] = useState(false);
  const [catalogUrl, setCatalogUrl] = useState<string>('');
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<Set<string>>(new Set());
  const [updateFilter, setUpdateFilter] = useState<UpdateFilter>('all');
  const [scanning, setScanning] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingUpdates, setInstallingUpdates] = useState(false);
  const [deviceActionKey, setDeviceActionKey] = useState<string | null>(null);
  const [checkedOnce, setCheckedOnce] = useState(false);

  // Tab 2: Backup & Restore
  const [backupInfo, setBackupInfo] = useState<DriverBackupInfo | null>(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [selectedDrive, setSelectedDrive] = useState<string>('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoringPath, setRestoringPath] = useState<string | null>(null);
  const backupLoadedRef = useRef(false);

  // Tab 3: Offline LAN / Wi-Fi
  const [offlineFolder, setOfflineFolder] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [offlineBusy, setOfflineBusy] = useState(false);

  // Tab 4: Cleanup & Protection
  const [cleanupData, setCleanupData] = useState<DriverCleanupOverview | null>(null);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [selectedOldDrivers, setSelectedOldDrivers] = useState<Set<string>>(new Set());
  const [selectedGhosts, setSelectedGhosts] = useState<Set<string>>(new Set());
  const [blockVga, setBlockVga] = useState(false);
  const [blockAll, setBlockAll] = useState(false);
  const cleanupLoadedRef = useRef(false);

  // Listen for native Tauri drag & drop folder events on Tab 3
  useEffect(() => {
    if (!isTauriRuntime() || activeTab !== 'offline') return;
    let unlisten: (() => void) | undefined;
    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'enter' || event.payload.type === 'over') {
          setIsDragging(true);
        } else if (event.payload.type === 'drop') {
          setIsDragging(false);
          const dropped = event.payload.paths?.[0];
          if (dropped) {
            setOfflineFolder(dropped);
          }
        } else {
          setIsDragging(false);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, [activeTab]);

  const handleScanAll = async () => {
    if (!isTauriRuntime()) {
      setError('Vui lòng chạy trên ứng dụng Desktop (Windows) để quét phần cứng và driver.');
      return;
    }
    setError(null);
    setResult(null);
    setUpdateHasError(false);
    setScanning(true);
    setCheckingUpdates(true);
    setCheckedOnce(false);
    try {
      const scanRes = await scanSystemDrivers();
      setScan(scanRes);
      setCatalogUrl(scanRes.vendor.catalog_url);
      setScanning(false);

      const updRes = await checkDriverUpdates();
      setUpdates(updRes.updates);
      setUpdateNote(updRes.note);
      setUpdateHasError(Boolean(updRes.has_error));
      if (updRes.catalog_url) setCatalogUrl(updRes.catalog_url);
      // Safely auto-select only required & recommended updates
      setSelectedUpdateIds(
        new Set(
          updRes.updates
            .filter((u) => u.recommendation === 'required' || u.recommendation === 'recommended')
            .map((u) => u.update_id)
        )
      );
      setCheckedOnce(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
      setCheckingUpdates(false);
    }
  };

  const loadBackupInfo = useCallback(async () => {
    if (!isTauriRuntime()) return;
    backupLoadedRef.current = true;
    setBackupLoading(true);
    setError(null);
    try {
      const info = await getDriverBackupInfo();
      setBackupInfo(info);
      setSelectedDrive((prev) => prev || info.recommended_root);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupLoading(false);
    }
  }, []);

  const loadCleanupOverview = useCallback(async () => {
    if (!isTauriRuntime()) return;
    cleanupLoadedRef.current = true;
    setCleanupLoading(true);
    setError(null);
    try {
      const data = await scanCleanupCandidates();
      setCleanupData(data);
      setBlockVga(data.policy.block_vga_wu_drivers);
      setBlockAll(data.policy.block_all_wu_drivers);
      setSelectedOldDrivers(new Set(data.old_drivers.map((d) => d.published_name)));
      setSelectedGhosts(new Set(data.ghost_devices.map((g) => g.instance_id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCleanupLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'backup' && !backupLoadedRef.current) void loadBackupInfo();
    if (activeTab === 'cleanup' && !cleanupLoadedRef.current) void loadCleanupOverview();
  }, [activeTab, loadBackupInfo, loadCleanupOverview]);

  const filteredUpdates = useMemo(() => {
    if (updateFilter === 'all') return updates;
    return updates.filter((u) => u.recommendation === updateFilter);
  }, [updates, updateFilter]);

  const requiredCount = useMemo(
    () => updates.filter((u) => u.recommendation === 'required').length,
    [updates]
  );
  const recommendedCount = useMemo(
    () => updates.filter((u) => u.recommendation === 'recommended').length,
    [updates]
  );

  const toggleUpdateId = (id: string) => {
    setSelectedUpdateIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleInstallSelected = async () => {
    if (selectedUpdateIds.size === 0 || installingUpdates) return;
    setError(null);
    setResult(null);
    setInstallingUpdates(true);
    try {
      const res = await installDriverUpdates(Array.from(selectedUpdateIds));
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        const updRes = await checkDriverUpdates().catch(() => null);
        if (updRes) {
          setUpdates(updRes.updates);
          setSelectedUpdateIds(
            new Set(
              updRes.updates
                .filter(
                  (u) => u.recommendation === 'required' || u.recommendation === 'recommended'
                )
                .map((u) => u.update_id)
            )
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingUpdates(false);
    }
  };

  const handleRestartDevice = async (deviceName: string, instanceId: string) => {
    setError(null);
    setResult(null);
    setDeviceActionKey(`restart:${instanceId}`);
    try {
      const res = await restartPnpDevice(instanceId);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        const scanRes = await scanSystemDrivers().catch(() => null);
        if (scanRes) setScan(scanRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `${deviceName}: ${String(err)}`);
    } finally {
      setDeviceActionKey(null);
    }
  };

  const handleDirectUpdate = async (deviceName: string, hardwareId: string) => {
    setError(null);
    setResult(null);
    setDeviceActionKey(`upd:${hardwareId}`);
    try {
      const res = await updateDriverViaCatalog(deviceName, hardwareId);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        const scanRes = await scanSystemDrivers().catch(() => null);
        if (scanRes) setScan(scanRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeviceActionKey(null);
    }
  };

  const handleBackupDrivers = async () => {
    setError(null);
    setResult(null);
    setBackupBusy(true);
    try {
      const res = await backupActiveDrivers(selectedDrive || null);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) await loadBackupInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFolder = async (folderPath: string) => {
    if (!folderPath.trim()) return;
    setError(null);
    setResult(null);
    setRestoringPath(folderPath);
    try {
      const res = await restoreDriversFromFolder(folderPath);
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRestoringPath(null);
    }
  };

  const handleInstallOffline = async () => {
    if (!offlineFolder.trim()) {
      setError('Vui lòng kéo thả hoặc nhập đường dẫn thư mục chứa driver (.inf).');
      return;
    }
    setError(null);
    setResult(null);
    setOfflineBusy(true);
    try {
      const res = await restoreDriversFromFolder(offlineFolder.trim());
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        const scanRes = await scanSystemDrivers().catch(() => null);
        if (scanRes) setScan(scanRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOfflineBusy(false);
    }
  };

  const handleSavePolicy = async () => {
    setError(null);
    setResult(null);
    setCleanupBusy(true);
    try {
      const res = await setDriverUpdatePolicy(blockVga, blockAll);
      setResult(res);
      onLogUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleCleanOldDrivers = async () => {
    if (selectedOldDrivers.size === 0) return;
    if (
      !window.confirm(
        `Xóa an toàn ${selectedOldDrivers.size} gói driver cũ không còn sử dụng khỏi Driver Store?`
      )
    ) {
      return;
    }
    setError(null);
    setResult(null);
    setCleanupBusy(true);
    try {
      const res = await cleanupOldDrivers(Array.from(selectedOldDrivers));
      setResult(res);
      onLogUpdated?.();
      await loadCleanupOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleRemoveGhosts = async () => {
    if (selectedGhosts.size === 0) return;
    if (
      !window.confirm(
        `Gỡ bỏ ${selectedGhosts.size} thiết bị ẩn (đã ngắt kết nối) khỏi hệ thống?`
      )
    ) {
      return;
    }
    setError(null);
    setResult(null);
    setCleanupBusy(true);
    try {
      const res = await removeGhostDevices(Array.from(selectedGhosts));
      setResult(res);
      onLogUpdated?.();
      await loadCleanupOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCleanupBusy(false);
    }
  };

  const tabs: { id: DriverTab; label: string; icon: typeof Cpu }[] = [
    { id: 'scan', label: 'Quét & Cập nhật 1-Click', icon: Sparkles },
    { id: 'backup', label: 'Sao lưu & Khôi phục', icon: Archive },
    { id: 'offline', label: 'LAN / Wi-Fi Offline', icon: Wifi },
    { id: 'cleanup', label: 'Dọn dẹp & Bảo vệ', icon: Shield },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header + Tabs */}
      <div className="glass-card shrink-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                Trung tâm Driver thông minh
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Quét &amp; cài WHQL 1-Click, đánh giá thông minh, sao lưu theo mã Mainboard, cài LAN/Wi-Fi Offline và dọn dẹp an toàn.
              </p>
            </div>
          </div>

          {activeTab === 'scan' && (
            <button
              type="button"
              disabled={scanning || checkingUpdates}
              onClick={() => void handleScanAll()}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
            >
              {scanning || checkingUpdates ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              {scanning
                ? 'Đang quét máy...'
                : checkingUpdates
                  ? 'Đang tìm WHQL...'
                  : scan
                    ? 'Quét lại'
                    : 'Quét máy & Tìm Driver'}
            </button>
          )}
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                activeTab === id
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
        <div className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="shrink-0">
          <ActionResultPanel result={result} />
        </div>
      )}

      {/* TAB 1: SCAN & 1-CLICK UPDATES */}
      {activeTab === 'scan' && (
        <div className="space-y-4 pb-2">
          {scan && (
            <div className="glass-card rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Phần cứng đã nhận diện ({scan.scanned_at})
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    {scan.vendor.manufacturer} — {scan.vendor.model}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      Serial: <strong className="font-mono">{scan.vendor.serial_number || 'N/A'}</strong>
                    </span>
                    {scan.vendor.motherboard && (
                      <span>
                        Mainboard: <strong>{scan.vendor.motherboard}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openDriverUtility(scan.vendor.support_url)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {scan.vendor.vendor_label}
                  </button>
                  {catalogUrl && (
                    <button
                      type="button"
                      onClick={() => void openDriverUtility(catalogUrl)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-sky-500" />
                      Microsoft Catalog
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void openDriverUtility('devmgmt')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Device Manager
                  </button>
                </div>
              </div>
            </div>
          )}

          {(checkedOnce || checkingUpdates) && (
            <div className="glass-card space-y-3 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Bản cập nhật Driver WHQL chính chủ
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {updateNote || 'Tự động kích hoạt tạm thời Windows Update nếu máy đang tắt.'}
                  </p>
                </div>
                {updates.length > 0 && (
                  <button
                    type="button"
                    disabled={installingUpdates || selectedUpdateIds.size === 0}
                    onClick={() => void handleInstallSelected()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {installingUpdates ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    {installingUpdates
                      ? 'Đang tải & cài...'
                      : `Cài đặt (${selectedUpdateIds.size}) driver`}
                  </button>
                )}
              </div>

              {updates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setUpdateFilter('all')}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      updateFilter === 'all'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Tất cả ({updates.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpdateFilter('required')}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      updateFilter === 'required'
                        ? 'bg-rose-600 text-white'
                        : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    Bắt buộc ({requiredCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUpdateFilter('recommended')}
                    className={`rounded-full px-3 py-1 font-medium transition ${
                      updateFilter === 'recommended'
                        ? 'bg-amber-600 text-white'
                        : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    Nên cập nhật ({recommendedCount})
                  </button>
                </div>
              )}

              {checkingUpdates ? (
                <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                  Đang quét Windows Update &amp; đánh giá từng driver (10–30 giây)...
                </div>
              ) : updateHasError && filteredUpdates.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{updateNote || 'Không thể kết nối Windows Update để quét driver.'}</span>
                  </div>
                  {catalogUrl && (
                    <button
                      type="button"
                      onClick={() => void openDriverUtility(catalogUrl)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Mở Microsoft Catalog
                    </button>
                  )}
                </div>
              ) : filteredUpdates.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Không có bản driver mới nào cần cài trong nhóm này. Hệ thống đang ổn định!
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-200/60 rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
                  {filteredUpdates.map((upd) => {
                    const badge = recommendationBadge(upd.recommendation);
                    return (
                      <label
                        key={upd.update_id}
                        className="flex cursor-pointer items-start justify-between gap-3 px-3.5 py-3 text-xs transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={selectedUpdateIds.has(upd.update_id)}
                            onChange={() => toggleUpdateId(upd.update_id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {upd.title}
                              </span>
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {upd.driver_class}
                              {upd.manufacturer ? ` · ${upd.manufacturer}` : ''}
                              {upd.version_date ? ` · ${upd.version_date}` : ''}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500/90 dark:text-slate-400">
                              {upd.recommendation_reason}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {upd.size_mb > 0 ? `${upd.size_mb} MB` : 'Nhỏ'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {scan && scan.problem_devices.length > 0 && (
            <div className="glass-card space-y-2.5 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
                Thiết bị đang thiếu driver / báo lỗi — Bắt buộc cài ({scan.problem_devices.length})
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {scan.problem_devices.map((dev, idx) => {
                  const isRestarting = deviceActionKey === `restart:${dev.instance_id}`;
                  const isUpdating = deviceActionKey === `upd:${dev.hardware_id}`;
                  return (
                    <div
                      key={`${dev.device_name}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-xs dark:border-rose-900/50 dark:bg-rose-950/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-rose-900 dark:text-rose-200">
                            {dev.device_name}
                          </span>
                          <span className="shrink-0 rounded bg-rose-200/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-900">
                            {dev.status}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-rose-700 dark:text-rose-400">
                          {dev.device_class} {dev.manufacturer ? `· ${dev.manufacturer}` : ''}
                          {dev.hardware_id ? ` · ${dev.hardware_id}` : ''}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {dev.instance_id && (
                          <button
                            type="button"
                            disabled={deviceActionKey !== null}
                            onClick={() => void handleRestartDevice(dev.device_name, dev.instance_id!)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {isRestarting ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Khởi động lại
                          </button>
                        )}
                        {dev.hardware_id && (
                          <>
                            <button
                              type="button"
                              disabled={deviceActionKey !== null}
                              onClick={() => void handleDirectUpdate(dev.device_name, dev.hardware_id!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                            >
                              {isUpdating ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              Cập nhật trực tiếp
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void openDriverUtility(
                                  `https://www.catalog.update.microsoft.com/Search.aspx?q=${encodeURIComponent(dev.hardware_id!)}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Catalog
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {scan && scan.key_drivers.length > 0 && (
            <div className="glass-card space-y-3 rounded-2xl p-4 sm:p-5">
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Đánh giá Driver chính đang cài ({scan.key_drivers.length})
              </div>
              <div className="max-h-96 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
                {scan.key_drivers.map((drv, idx) => {
                  const badge = recommendationBadge(drv.recommendation);
                  const needsAction =
                    drv.recommendation === 'recommended' || drv.recommendation === 'required';
                  const isUpdating = deviceActionKey === `upd:${drv.hardware_id}`;
                  return (
                    <div
                      key={`${drv.device_class}-${drv.device_name}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {drv.device_name}
                          </span>
                          <span
                            title={drv.recommendation_reason}
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {drv.device_class}
                          {drv.manufacturer ? ` · ${drv.manufacturer}` : ''}
                          {drv.inf_name ? ` · ${drv.inf_name}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {drv.driver_version || '—'}
                        </span>
                        {drv.driver_date && (
                          <span className="text-[11px] text-slate-400">{drv.driver_date}</span>
                        )}
                        {drv.is_signed && (
                          <span title="Driver đã ký số WHQL">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                          </span>
                        )}
                        {needsAction && drv.hardware_id && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deviceActionKey !== null}
                              onClick={() => void handleDirectUpdate(drv.device_name, drv.hardware_id!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                            >
                              {isUpdating ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              Cập nhật
                            </button>
                            <button
                              type="button"
                              title="Mở Microsoft Update Catalog theo Hardware ID"
                              onClick={() =>
                                void openDriverUtility(
                                  `https://www.catalog.update.microsoft.com/Search.aspx?q=${encodeURIComponent(drv.hardware_id!)}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!scan && !scanning && (
            <div className="glass-card flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
              <Cpu className="mb-3 h-10 w-10 text-sky-500/80" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Sẵn sàng kiểm tra &amp; đánh giá Driver
              </div>
              <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Bấm <strong>Quét máy &amp; Tìm Driver</strong> để phân loại rõ driver nào Bắt buộc cài, Nên cập nhật hoặc Đang ổn định.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BACKUP & RESTORE */}
      {activeTab === 'backup' && (
        <div className="space-y-4 pb-2">
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Sao lưu Driver đang dùng (tự đặt tên theo mã Mainboard)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chỉ xuất đúng driver bên thứ 3 đang chạy, ưu tiên lưu ngoài ổ C: và tạo sẵn script <code>restore_drivers.bat</code>.
                </p>
              </div>
              <button
                type="button"
                disabled={backupLoading}
                onClick={() => void loadBackupInfo()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${backupLoading ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            </div>

            {backupLoading && !backupInfo ? (
              <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Đang đọc danh sách ổ đĩa &amp; bản sao lưu hiện có...
              </div>
            ) : backupInfo ? (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Chọn ổ đĩa lưu bản sao lưu (khuyên dùng ổ ngoài ổ C:)
                    </label>
                    <select
                      value={selectedDrive}
                      onChange={(e) => setSelectedDrive(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {backupInfo.drives.map((d) => (
                        <option key={d.letter} value={d.letter}>
                          {d.letter} ({d.label}) — Trống {d.free_gb} / {d.total_gb} GB
                          {d.is_system ? ' [Ổ hệ thống]' : ' [Khuyên dùng]'}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                      Thư mục sẽ tạo:{' '}
                      <strong className="text-slate-700 dark:text-slate-200">
                        {selectedDrive}
                        {backupInfo.suggested_folder_name}
                      </strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={() => void handleBackupDrivers()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {backupBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Archive className="h-4 w-4" />
                    )}
                    {backupBusy ? 'Đang sao lưu...' : 'Sao lưu Driver ngay'}
                  </button>
                </div>

                {/* Existing Backups */}
                <div className="border-t border-slate-200/70 pt-4 dark:border-slate-700/60">
                  <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                    Bản sao lưu đã tìm thấy ({backupInfo.existing_backups.length})
                  </div>
                  {backupInfo.existing_backups.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Chưa thấy thư mục <code>DriverBackup_*</code> nào trên các ổ đĩa.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {backupInfo.existing_backups.map((b) => (
                        <div
                          key={b.path}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900 dark:text-white">
                              {b.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {b.path} · {b.driver_count} driver · {b.created_at}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openDriverUtility(b.path)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Mở
                            </button>
                            <button
                              type="button"
                              disabled={restoringPath === b.path}
                              onClick={() => void handleRestoreFolder(b.path)}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                            >
                              {restoringPath === b.path ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              Khôi phục 1-Click
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB 3: OFFLINE LAN / WI-FI */}
      {activeTab === 'offline' && (
        <div className="space-y-4 pb-2">
          <div className="glass-card space-y-4 rounded-2xl p-5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Cài Driver LAN / Wi-Fi Offline (Kéo thả thư mục)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dành cho máy mới cài Windows chưa có mạng — kéo thả thư mục chứa driver giải nén (<code>.inf</code>) vào ô bên dưới để tự quét và cài đặt.
              </p>
            </div>

            <div
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                isDragging
                  ? 'border-sky-500 bg-sky-50/90 dark:bg-sky-950/50'
                  : 'border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/40'
              }`}
            >
              <Upload
                className={`mb-2.5 h-8 w-8 ${isDragging ? 'text-sky-600' : 'text-slate-400'}`}
              />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {isDragging
                  ? 'Thả thư mục driver vào đây!'
                  : 'Kéo thả thư mục driver (.inf) vào khung này'}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Hoặc dán trực tiếp đường dẫn thư mục (VD: <code>D:\Drivers\WiFi_Intel</code>) bên dưới
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={offlineFolder}
                onChange={(e) => setOfflineFolder(e.target.value)}
                placeholder="VD: D:\DriverBackup_ASUS_B660_20261230 hoặc E:\Drivers_LAN"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={offlineBusy || !offlineFolder.trim()}
                onClick={() => void handleInstallOffline()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {offlineBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {offlineBusy ? 'Đang cài...' : 'Cài Driver từ thư mục'}
              </button>
            </div>

            {scan && scan.net_drivers.length > 0 && (
              <div className="border-t border-slate-200/70 pt-3 dark:border-slate-700/60">
                <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  Card mạng LAN / Wi-Fi trên máy ({scan.net_drivers.length})
                </div>
                <div className="space-y-1.5">
                  {scan.net_drivers.map((nd, idx) => {
                    const ok = nd.status === 'OK';
                    return (
                      <div
                        key={`${nd.device_name}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/70 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/50"
                      >
                        <div className="min-w-0 truncate font-medium text-slate-900 dark:text-slate-100">
                          {nd.device_name}
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            ok
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {ok ? 'Hoạt động' : nd.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CLEANUP & PROTECTION */}
      {activeTab === 'cleanup' && (
        <div className="space-y-4 pb-2">
          {/* VGA Overwrite Protection */}
          <div className="glass-card space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Chặn Windows Update tự ghi đè Driver
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tránh lỗi màn hình đen, mất Control Panel NVIDIA/AMD khi Windows Update tự đè driver VGA cũ.
                </p>
              </div>
              <button
                type="button"
                disabled={cleanupBusy || cleanupLoading}
                onClick={() => void handleSavePolicy()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                <Shield className="h-3.5 w-3.5" />
                Lưu chính sách
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
                <input
                  type="checkbox"
                  checked={blockVga}
                  onChange={(e) => setBlockVga(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Chặn ghi đè riêng Driver VGA / GPU
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Khuyên dùng cho máy dùng card NVIDIA / AMD / Intel Arc.
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/50">
                <input
                  type="checkbox"
                  checked={blockAll}
                  onChange={(e) => setBlockAll(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    Chặn WU cập nhật tất cả Driver
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    Chỉ cập nhật bảo mật Windows, giữ nguyên mọi driver hiện tại.
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* Old Drivers Cleanup */}
          <div className="glass-card space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Driver cũ tồn đọng trong Driver Store (
                  {cleanupData?.old_drivers.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chỉ liệt kê các gói <code>oemXX.inf</code> không còn gắn với thiết bị đang hoạt động ({cleanupData?.active_inf_count ?? 0} gói đang chạy được bảo vệ).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={cleanupLoading}
                  onClick={() => void loadCleanupOverview()}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {cleanupLoading ? 'Đang quét...' : 'Quét lại'}
                </button>
                {cleanupData && cleanupData.old_drivers.length > 0 && (
                  <button
                    type="button"
                    disabled={cleanupBusy || selectedOldDrivers.size === 0}
                    onClick={() => void handleCleanOldDrivers()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Dọn ({selectedOldDrivers.size})
                  </button>
                )}
              </div>
            </div>

            {cleanupLoading ? (
              <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Đang phân tích Driver Store &amp; thiết bị ẩn...
              </div>
            ) : !cleanupData || cleanupData.old_drivers.length === 0 ? (
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                Driver Store đang sạch sẽ — không có gói driver cũ tồn đọng.
              </div>
            ) : (
              <div className="max-h-56 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
                {cleanupData.old_drivers.map((d) => (
                  <label
                    key={d.published_name}
                    className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedOldDrivers.has(d.published_name)}
                        onChange={() =>
                          setSelectedOldDrivers((prev) => {
                            const next = new Set(prev);
                            if (next.has(d.published_name)) next.delete(d.published_name);
                            else next.add(d.published_name);
                            return next;
                          })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-rose-600"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {d.published_name}{' '}
                          <span className="font-normal text-slate-500">({d.original_name})</span>
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {d.class_name} · {d.provider}
                          {d.version_date ? ` · ${d.version_date}` : ''}
                        </div>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Ghost Devices */}
          <div className="glass-card space-y-3 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ghost className="h-4 w-4 text-slate-500" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Thiết bị ẩn đã ngắt kết nối ({cleanupData?.ghost_devices.length ?? 0})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    USB, màn hình, tai nghe cũ đã rút nhưng Windows vẫn giữ cấu hình.
                  </p>
                </div>
              </div>
              {cleanupData && cleanupData.ghost_devices.length > 0 && (
                <button
                  type="button"
                  disabled={cleanupBusy || selectedGhosts.size === 0}
                  onClick={() => void handleRemoveGhosts()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Gỡ ({selectedGhosts.size})
                </button>
              )}
            </div>

            {cleanupData && cleanupData.ghost_devices.length > 0 ? (
              <div className="max-h-56 divide-y divide-slate-200/60 overflow-y-auto rounded-xl border border-slate-200/70 dark:divide-slate-700/60 dark:border-slate-700/60">
                {cleanupData.ghost_devices.map((g) => (
                  <label
                    key={g.instance_id}
                    className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <input
                      type="checkbox"
                      checked={selectedGhosts.has(g.instance_id)}
                      onChange={() =>
                        setSelectedGhosts((prev) => {
                          const next = new Set(prev);
                          if (next.has(g.instance_id)) next.delete(g.instance_id);
                          else next.add(g.instance_id);
                          return next;
                        })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-amber-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900 dark:text-white">
                        {g.friendly_name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {g.class_name} {g.manufacturer ? `· ${g.manufacturer}` : ''}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            ) : !cleanupLoading ? (
              <p className="text-xs text-slate-500">Không phát hiện thiết bị ẩn thừa nào.</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
