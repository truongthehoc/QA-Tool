import { listen } from '@tauri-apps/api/event';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  Download,
  Globe,
  HardDrive,
  Layers,
  Loader2,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Trash2,
  WifiOff,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pagination } from '../components/Pagination';
import {
  fetchBundlesWithSource,
  fetchSoftwaresWithSource,
  type DataSource,
} from '../services/api';
import { API_BASE_URL } from '../services/logPayload';
import {
  cancelInstallQueue,
  getInstallQueueRunning,
  isTauriRuntime,
  openProgramsAndFeatures,
  startInstallQueue,
} from '../services/tauri';
import type {
  InstallBatchSummary,
  InstallItemStatus,
  InstallProgressEvent,
  OfflineSoftwareItemDTO,
  SoftwareBundlePublicDTO,
  SoftwarePublicDTO,
  SystemInfoResponse,
} from '../types';

interface SoftwarePageProps {
  clientVersion: string;
  systemInfo: SystemInfoResponse | null;
  installedIds: Set<number>;
  onMarkInstalled: (id: number) => void;
  onUnmarkInstalled: (ids: number[]) => void;
  onLogUpdated?: () => void;
}

interface ItemState {
  status: InstallItemStatus | 'installed';
  progress: number;
  downloadedBytes: number;
  totalBytes: number | null;
  exitCode: number | null;
  message: string | null;
  durationMs: number | null;
}

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function categoryStyle(category: string) {
  const c = category.toLowerCase();
  if (c.includes('browser')) {
    return { bg: 'bg-sky-50 text-sky-600 ring-sky-200/70 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-800/50', Icon: Globe };
  }
  if (c.includes('driver') || c.includes('printer')) {
    return { bg: 'bg-amber-50 text-amber-600 ring-amber-200/70 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-800/50', Icon: Printer };
  }
  if (c.includes('security')) {
    return { bg: 'bg-emerald-50 text-emerald-600 ring-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-800/50', Icon: ShieldCheck };
  }
  if (c.includes('office')) {
    return { bg: 'bg-indigo-50 text-indigo-600 ring-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-800/50', Icon: HardDrive };
  }
  if (c.includes('utility') || c.includes('tool')) {
    return { bg: 'bg-violet-50 text-violet-600 ring-violet-200/70 dark:bg-violet-950/60 dark:text-violet-400 dark:ring-violet-800/50', Icon: Wrench };
  }
  return { bg: 'bg-slate-100 text-slate-600 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700', Icon: Package };
}

function SoftwareAvatar({ sw }: { sw: SoftwarePublicDTO }) {
  const [imgFailed, setImgFailed] = useState(false);
  const { bg, Icon } = categoryStyle(sw.category);

  if (sw.icon_url && !imgFailed) {
    return (
      <img
        src={sw.icon_url}
        alt={sw.name}
        onError={() => setImgFailed(true)}
        className="h-9 w-9 shrink-0 rounded-xl border border-slate-200/80 bg-white object-contain p-1 shadow-xs dark:border-slate-700 dark:bg-slate-800"
      />
    );
  }

  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${bg}`}
      title={sw.category}
    >
      <Icon className="h-4.5 w-4.5" />
    </div>
  );
}

function statusBadge(status: InstallItemStatus | 'installed') {
  switch (status) {
    case 'installed':
      return {
        label: 'Đã cài đặt',
        cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60',
        icon: CheckCircle2,
      };
    case 'queued':
      return {
        label: 'Chờ cài',
        cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
        icon: Clock,
      };
    case 'downloading':
      return {
        label: 'Đang tải',
        cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
        icon: Download,
      };
    case 'verifying':
      return {
        label: 'Kiểm tra SHA-256',
        cls: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
        icon: ShieldCheck,
      };
    case 'installing':
      return {
        label: 'Đang cài',
        cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
        icon: Loader2,
      };
    case 'success':
      return {
        label: 'Thành công',
        cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60',
        icon: CheckCircle2,
      };
    case 'reboot_required':
      return {
        label: 'Cần reboot',
        cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
        icon: AlertTriangle,
      };
    case 'failed':
      return {
        label: 'Thất bại',
        cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800/60',
        icon: XCircle,
      };
    case 'skipped':
      return {
        label: 'Đã bỏ qua',
        cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
        icon: Square,
      };
    default:
      return null;
  }
}

export function SoftwarePage({
  clientVersion,
  systemInfo,
  installedIds,
  onMarkInstalled,
  onUnmarkInstalled,
  onLogUpdated,
}: SoftwarePageProps) {
  const [softwares, setSoftwares] = useState<SoftwarePublicDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bundles, setBundles] = useState<SoftwareBundlePublicDTO[]>([]);
  const [dataSource, setDataSource] = useState<DataSource>('online');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [itemStates, setItemStates] = useState<Record<number, ItemState>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [batchSummary, setBatchSummary] = useState<InstallBatchSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const summaryTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3000);
  };

  const loadSoftwares = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [swRes, bundleRes] = await Promise.all([
        fetchSoftwaresWithSource(),
        fetchBundlesWithSource(),
      ]);
      setSoftwares(swRes.items);
      setDataSource(swRes.source);
      setBundles(bundleRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSelectBundle = (bundle: SoftwareBundlePublicDTO) => {
    if (isRunning) return;
    const bundleIds = bundle.softwares.map((s) => s.id);
    if (bundleIds.length === 0) return;

    setSelectedIds((prev) => {
      const allSelected = bundleIds.every((id) => prev.has(id));
      const next = new Set(prev);
      if (allSelected) {
        for (const id of bundleIds) next.delete(id);
      } else {
        for (const id of bundleIds) next.add(id);
      }
      return next;
    });
    showTempNotice(`Đã chọn gói "${bundle.name}" (${bundleIds.length} phần mềm).`);
  };

  useEffect(() => {
    loadSoftwares();
    if (isTauriRuntime()) {
      getInstallQueueRunning().then(setIsRunning).catch(() => {});
    }
    return () => {
      if (summaryTimerRef.current !== null) {
        window.clearTimeout(summaryTimerRef.current);
      }
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [loadSoftwares]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    const unlistenProgress = listen<InstallProgressEvent>('install-progress', (event) => {
      const p = event.payload;
      setItemStates((prev) => ({
        ...prev,
        [p.software_id]: {
          status: p.status,
          progress: p.progress,
          downloadedBytes: p.downloaded_bytes,
          totalBytes: p.total_bytes,
          exitCode: p.exit_code,
          message: p.message,
          durationMs: p.duration_ms,
        },
      }));
      if (p.status === 'success' || p.status === 'reboot_required') {
        onMarkInstalled(p.software_id);
      }
    });

    const unlistenComplete = listen<InstallBatchSummary>('install-batch-complete', (event) => {
      setBatchSummary(event.payload);
      setIsRunning(false);
      setIsCancelling(false);
      onLogUpdated?.();

      if (summaryTimerRef.current !== null) {
        window.clearTimeout(summaryTimerRef.current);
      }
      summaryTimerRef.current = window.setTimeout(() => {
        setBatchSummary(null);
        summaryTimerRef.current = null;
      }, 3000);
    });

    return () => {
      unlistenProgress.then((fn) => fn());
      unlistenComplete.then((fn) => fn());
    };
  }, [onLogUpdated, onMarkInstalled]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const s of softwares) {
      if (s.category) set.add(s.category);
    }
    return Array.from(set).sort();
  }, [softwares]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return softwares.filter((s) => {
      if (category && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [softwares, search, category]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [search, category]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((s) => selectedIds.has(s.id));

  const toggleSelectAll = () => {
    if (isRunning) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const s of filtered) next.delete(s.id);
      } else {
        for (const s of filtered) next.add(s.id);
      }
      return next;
    });
  };

  const toggleSelect = (id: number) => {
    if (isRunning) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    if (isRunning) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of filtered) next.add(s.id);
      return next;
    });
  };

  const handleDeselectAll = () => {
    if (isRunning) return;
    setSelectedIds(new Set());
  };

  const handleUninstall = async () => {
    if (isRunning) return;
    setError(null);
    const chosenIds = Array.from(selectedIds);
    if (chosenIds.length > 0) {
      onUnmarkInstalled(chosenIds);
      setItemStates((prev) => {
        const next = { ...prev };
        for (const id of chosenIds) delete next[id];
        return next;
      });
    }
    if (!isTauriRuntime()) {
      showTempNotice('Cần chạy trên Tauri Desktop để mở trình gỡ cài đặt Windows.');
      return;
    }
    try {
      await openProgramsAndFeatures();
      showTempNotice(
        chosenIds.length > 0
          ? 'Đã mở Programs & Features và gỡ đánh dấu trạng thái cho mục đã chọn.'
          : 'Đã mở Programs & Features để gỡ cài đặt phần mềm.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStartInstall = async () => {
    const chosen = softwares.filter((s) => selectedIds.has(s.id));
    if (chosen.length === 0) return;

    setError(null);
    setBatchSummary(null);
    if (summaryTimerRef.current !== null) {
      window.clearTimeout(summaryTimerRef.current);
      summaryTimerRef.current = null;
    }
    setIsCancelling(false);

    const initialStates: Record<number, ItemState> = {};
    for (const item of chosen) {
      initialStates[item.id] = {
        status: 'queued',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: null,
        exitCode: null,
        message: null,
        durationMs: null,
      };
    }
    setItemStates((prev) => ({ ...prev, ...initialStates }));

    try {
      setIsRunning(true);
      await startInstallQueue({
        items: chosen.map((s) => ({
          id: s.id,
          slug: s.slug,
          name: s.name,
          version: s.version,
          installer_type: s.installer_type,
          download_url: s.download_url,
          is_private_repo: s.is_private_repo,
          silent_args: s.silent_args,
          sha256: s.sha256,
          timeout_seconds: s.timeout_seconds,
          local_filename: (s as Partial<OfflineSoftwareItemDTO>).local_filename ?? null,
          action_type: 'install',
        })),
        api_base_url: API_BASE_URL || null,
        client_version: clientVersion,
        hostname: systemInfo?.hostname ?? 'UNKNOWN',
        os_version: systemInfo
          ? `${systemInfo.windows_version} (${systemInfo.windows_build})`
          : null,
        ipv4: systemInfo?.primary_ipv4 ?? null,
      });
    } catch (err) {
      setIsRunning(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      const requested = await cancelInstallQueue();
      if (!requested) {
        setIsRunning(false);
        setIsCancelling(false);
      }
    } catch (err) {
      setIsCancelling(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Ứng dụng & Phần mềm
          </h1>
          {dataSource !== 'online' && (
            <span
              title={
                dataSource === 'offline_manifest'
                  ? 'Đang đọc danh sách từ offline_packages/manifest.json'
                  : 'Đang đọc danh sách từ cache cục bộ'
              }
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/60"
            >
              <WifiOff className="h-3 w-3" />
              {dataSource === 'offline_manifest' ? 'Offline Pack' : 'Offline Cache'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={loadSoftwares}
            disabled={loading || isRunning}
            className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>

          <button
            type="button"
            onClick={handleSelectAllVisible}
            disabled={isRunning || filtered.length === 0 || allVisibleSelected}
            className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <CheckSquare className="h-3.5 w-3.5 shrink-0" />
            Chọn tất cả
          </button>

          <button
            type="button"
            onClick={handleDeselectAll}
            disabled={isRunning || selectedIds.size === 0}
            className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Square className="h-3.5 w-3.5 shrink-0" />
            Bỏ chọn
          </button>

          {isRunning ? (
            <button
              type="button"
              onClick={handleCancel}
              disabled={isCancelling}
              className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-600 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isCancelling ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Square className="h-3.5 w-3.5 shrink-0" />
              )}
              {isCancelling ? 'Đang dừng...' : 'Hủy'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartInstall}
              disabled={selectedIds.size === 0 || !isTauriRuntime()}
              className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              Cài đặt{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
            </button>
          )}

          <button
            type="button"
            onClick={handleUninstall}
            disabled={isRunning}
            className="inline-flex w-[124px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-200/80 bg-rose-50/90 px-3 py-2 text-xs font-medium text-rose-700 shadow-xs transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/60"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            Gỡ cài đặt
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-800 shadow-sm dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
          {notice}
        </div>
      )}

      {/* Auto-dismiss Toast Banner (3s) */}
      {batchSummary && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs shadow-sm transition-all ${
            batchSummary.failed > 0
              ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
          }`}
        >
          <span className="font-semibold">
            {batchSummary.cancelled ? 'Đã dừng hàng đợi cài đặt.' : 'Hoàn tất cài đặt!'}
          </span>
          <span className="flex flex-wrap gap-3 font-medium">
            <span>Thành công: {batchSummary.success}</span>
            {batchSummary.reboot_required > 0 && (
              <span>Cần reboot: {batchSummary.reboot_required}</span>
            )}
            {batchSummary.failed > 0 && (
              <span className="text-rose-700 dark:text-rose-300">Lỗi: {batchSummary.failed}</span>
            )}
            {batchSummary.skipped > 0 && <span>Bỏ qua: {batchSummary.skipped}</span>}
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Software Bundles (Quick-select packages) */}
      {bundles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Layers className="h-3.5 w-3.5 text-sky-500" />
            Gói cài nhanh:
          </span>
          {bundles.map((bundle) => {
            const ids = bundle.softwares.map((s) => s.id);
            const allSelected = ids.length > 0 && ids.every((id) => selectedIds.has(id));
            return (
              <button
                key={bundle.id}
                type="button"
                disabled={isRunning || ids.length === 0}
                onClick={() => handleSelectBundle(bundle)}
                title={bundle.description || `Chọn ${ids.length} phần mềm trong gói`}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  allSelected
                    ? 'bg-sky-600 text-white shadow-xs hover:bg-sky-700'
                    : 'border border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-600'
                }`}
              >
                <span>{bundle.name}</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                    allSelected
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {ids.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Category */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm phần mềm..."
            className="w-full rounded-xl border border-slate-200/80 bg-white/90 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-slate-200/80 bg-white/90 px-3 py-2 text-xs text-slate-700 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Compact 2-Line Software List */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-700/70 dark:bg-slate-900/60">
        <div className="grid shrink-0 grid-cols-[minmax(220px,1.2fr)_minmax(0,1.4fr)_140px] items-center gap-4 border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAll}
              disabled={isRunning || filtered.length === 0}
              className="h-4 w-4 rounded border-slate-300 text-sky-500 focus:ring-sky-500"
            />
            <span>Phần mềm ({filtered.length})</span>
          </div>
          <span className="hidden md:block">Mô tả</span>
          <span className="text-right">Trạng thái</span>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/80">
          {loading && softwares.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Đang tải danh sách phần mềm...
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              <Package className="mx-auto mb-1.5 h-6 w-6 text-slate-300 dark:text-slate-600" />
              Không có phần mềm phù hợp.
            </div>
          ) : (
            paginated.map((sw) => {
              const liveState = itemStates[sw.id];
              // If no live state in this mount and this app was previously installed -> "Đã cài đặt"
              const effectiveStatus: InstallItemStatus | 'installed' | null = liveState
                ? liveState.status
                : installedIds.has(sw.id)
                  ? 'installed'
                  : null;
              const badge = effectiveStatus ? statusBadge(effectiveStatus) : null;
              const BadgeIcon = badge?.icon;
              const checked = selectedIds.has(sw.id);

              const metaParts = [
                sw.category,
                `v${sw.version}`,
                sw.installer_type.toUpperCase(),
              ];
              if (sw.file_size_mb !== null) {
                metaParts.push(`${sw.file_size_mb.toFixed(1)} MB`);
              }

              return (
                <div
                  key={sw.id}
                  onClick={() => toggleSelect(sw.id)}
                  className={`grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-2.5 transition hover:bg-sky-50/40 md:grid-cols-[minmax(220px,1.2fr)_minmax(0,1.4fr)_140px] dark:hover:bg-slate-800/50 ${
                    checked ? 'bg-sky-50/60 dark:bg-sky-950/25' : ''
                  }`}
                >
                  {/* Left: Checkbox + Avatar + 2-line info */}
                  <div className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(sw.id);
                      }}
                      disabled={isRunning}
                      className="h-4 w-4 shrink-0 rounded border-slate-300 text-sky-500 focus:ring-sky-500"
                    />
                    <SoftwareAvatar sw={sw} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold leading-tight text-slate-900 dark:text-white">
                        {sw.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                        <span className="truncate">{metaParts.join(' • ')}</span>
                        {sw.sha256 && (
                          <span
                            title={`SHA-256: ${sw.sha256}`}
                            className="inline-flex shrink-0 items-center gap-0.5 text-emerald-600 dark:text-emerald-400"
                          >
                            <ShieldCheck className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Middle: Description (max 2 lines) */}
                  <div
                    className="hidden min-w-0 md:block"
                    title={sw.description ?? undefined}
                  >
                    <p className="line-clamp-2 text-xs leading-snug text-slate-500 dark:text-slate-400">
                      {sw.description?.trim() || '—'}
                    </p>
                  </div>

                  {/* Right: Compact status */}
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {badge ? (
                      <span
                        title={liveState?.message ?? undefined}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.cls}`}
                      >
                        {BadgeIcon && (
                          <BadgeIcon
                            className={`h-3 w-3 ${
                              effectiveStatus === 'installing' || effectiveStatus === 'verifying'
                                ? 'animate-spin'
                                : ''
                            }`}
                          />
                        )}
                        {badge.label}
                        {liveState?.status === 'downloading' && liveState.totalBytes
                          ? ` ${liveState.progress}%`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Chưa cài</span>
                    )}

                    {liveState?.status === 'downloading' && (
                      <div className="h-1 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all duration-150"
                          style={{ width: `${Math.max(4, liveState.progress)}%` }}
                        />
                      </div>
                    )}

                    {liveState?.status === 'downloading' && liveState.totalBytes && (
                      <span className="font-mono text-[10px] leading-none text-slate-400">
                        {formatBytesMb(liveState.downloadedBytes)} / {formatBytesMb(liveState.totalBytes)}
                      </span>
                    )}

                    {liveState?.status === 'failed' && liveState.message && (
                      <span
                        title={liveState.message}
                        className="max-w-[200px] truncate text-[10px] leading-none text-rose-500 dark:text-rose-400"
                      >
                        {liveState.message}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <Pagination
          page={safePage}
          pageSize={pageSize}
          total={filtered.length}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
}
