import {
  ChevronRight,
  Download,
  HardDrive,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Star,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  isTauriRuntime,
  removeBloatwareApps,
  restartComputer,
  scanBloatwareApps,
} from '../services/tauri';
import type { ActionResult, BloatwareAppItem } from '../types';

interface DebloatPageProps {
  onLogUpdated?: () => void;
}

type PresetKey = 'safe' | 'recommended' | 'aggressive';

function formatSize(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function DebloatPage({ onLogUpdated }: DebloatPageProps) {
  const [apps, setApps] = useState<BloatwareAppItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [expertMode, setExpertMode] = useState(false);
  const [activePreset, setActivePreset] = useState<PresetKey | null>('recommended');
  const [search, setSearch] = useState('');
  const [selectedPkgs, setSelectedPkgs] = useState<Set<string>>(new Set());
  const [inspectedPkg, setInspectedPkg] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const loadApps = useCallback(async (includeSystem: boolean, applyPreset?: PresetKey | null) => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    try {
      const list = await scanBloatwareApps(includeSystem);
      setApps(list);
      setInspectedPkg((prev) =>
        prev && list.some((a) => a.package_name === prev) ? prev : list[0]?.package_name ?? null
      );
      if (applyPreset) {
        const next = new Set<string>();
        for (const a of list) {
          if (applyPreset === 'safe' && a.preset === 'safe') next.add(a.package_name);
          if (applyPreset === 'recommended' && (a.preset === 'safe' || a.preset === 'recommended')) {
            next.add(a.package_name);
          }
          if (
            applyPreset === 'aggressive' &&
            (a.preset === 'safe' || a.preset === 'recommended' || a.preset === 'aggressive')
          ) {
            next.add(a.package_name);
          }
        }
        setSelectedPkgs(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApps(expertMode, activePreset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expertMode]);

  const applyPresetSelection = (preset: PresetKey) => {
    setActivePreset(preset);
    const next = new Set<string>();
    for (const a of apps) {
      if (preset === 'safe' && a.preset === 'safe') next.add(a.package_name);
      if (preset === 'recommended' && (a.preset === 'safe' || a.preset === 'recommended')) {
        next.add(a.package_name);
      }
      if (
        preset === 'aggressive' &&
        (a.preset === 'safe' || a.preset === 'recommended' || a.preset === 'aggressive')
      ) {
        next.add(a.package_name);
      }
    }
    setSelectedPkgs(next);
  };

  const counts = useMemo(() => {
    let safe = 0;
    let recommended = 0;
    let aggressive = 0;
    for (const a of apps) {
      if (a.preset === 'safe') {
        safe++;
        recommended++;
        aggressive++;
      } else if (a.preset === 'recommended') {
        recommended++;
        aggressive++;
      } else if (a.preset === 'aggressive') {
        aggressive++;
      }
    }
    return { safe, recommended, aggressive };
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.package_name.toLowerCase().includes(q) ||
        a.publisher.toLowerCase().includes(q)
    );
  }, [apps, search]);

  const selectedSizeMb = useMemo(() => {
    let total = 0;
    for (const a of apps) {
      if (selectedPkgs.has(a.package_name)) total += a.size_mb;
    }
    return total;
  }, [apps, selectedPkgs]);

  const totalPotentialMb = useMemo(
    () => apps.reduce((sum, a) => sum + a.size_mb, 0),
    [apps]
  );

  const inspectedApp =
    apps.find((a) => a.package_name === inspectedPkg) ?? filteredApps[0] ?? null;

  const togglePkg = (pkgName: string) => {
    setActivePreset(null);
    setSelectedPkgs((prev) => {
      const next = new Set(prev);
      if (next.has(pkgName)) next.delete(pkgName);
      else next.add(pkgName);
      return next;
    });
  };

  const allFilteredSelected =
    filteredApps.length > 0 && filteredApps.every((a) => selectedPkgs.has(a.package_name));

  const toggleSelectAllFiltered = () => {
    setActivePreset(null);
    setSelectedPkgs((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const a of filteredApps) next.delete(a.package_name);
      } else {
        for (const a of filteredApps) next.add(a.package_name);
      }
      return next;
    });
  };

  const handleUninstall = async (targets: string[]) => {
    if (targets.length === 0 || removing) return;
    const ok = window.confirm(
      `Bạn có chắc muốn gỡ bỏ ${targets.length} ứng dụng Windows đã chọn? (Sẽ gỡ cả gói cài sẵn cho tài khoản mới)`
    );
    if (!ok) return;
    setError(null);
    setResult(null);
    setRemoving(true);
    try {
      const res = await removeBloatwareApps(targets);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        setSelectedPkgs((prev) => {
          const next = new Set(prev);
          for (const t of targets) next.delete(t);
          return next;
        });
        await loadApps(expertMode, null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRemoving(false);
    }
  };

  const handleExportList = () => {
    const payload = JSON.stringify(Array.from(selectedPkgs), null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qa-debloat-list-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportList = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]')) as unknown;
        if (!Array.isArray(parsed)) throw new Error('File JSON không hợp lệ.');
        const validSet = new Set(apps.map((a) => a.package_name));
        const next = new Set<string>();
        for (const item of parsed) {
          if (typeof item === 'string' && validSet.has(item)) next.add(item);
        }
        setActivePreset(null);
        setSelectedPkgs(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể đọc danh sách nhập vào.');
      }
    };
    reader.readAsText(file);
  };

  const handleRestart = async () => {
    if (!window.confirm('Khởi động lại máy ngay để hoàn tất việc gỡ bỏ ứng dụng?')) return;
    try {
      await restartComputer();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3.5 overflow-hidden">
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Gỡ bỏ Bloatware (Ứng dụng cài sẵn)
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Gỡ bỏ các ứng dụng Microsoft cài sẵn và phần mềm rác không cần thiết để giải phóng dung lượng, cải thiện quyền riêng tư và tăng hiệu suất hệ thống.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/80 px-3 py-1.5 text-xs dark:border-sky-800/60 dark:bg-sky-950/40">
            <HardDrive className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <div>
              <div className="text-[10px] font-medium text-sky-700 dark:text-sky-300">
                Tổng có thể gỡ
              </div>
              <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                ~{formatSize(totalPotentialMb)}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !isTauriRuntime()}
            onClick={() => void loadApps(expertMode, activePreset)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Quét lại
          </button>

          <button
            type="button"
            disabled={!isTauriRuntime()}
            onClick={() => void handleRestart()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Khởi động lại
          </button>
        </div>
      </div>

      {/* 3 Preset Cards */}
      <div className="grid shrink-0 grid-cols-1 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => applyPresetSelection('safe')}
          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
            activePreset === 'safe'
              ? 'border-emerald-500 bg-emerald-50/70 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-800/60'
              : 'border-slate-200/80 bg-white/85 hover:border-emerald-300 dark:border-slate-700/70 dark:bg-slate-800/50'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">An toàn</span>
              <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                {counts.safe} app
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Gỡ ứng dụng rác &amp; quảng cáo không cần thiết, giữ nguyên mọi tính năng cốt lõi Windows.
            </p>
          </div>
          <div className="mt-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Khuyên dùng cho người mới
          </div>
        </button>

        <button
          type="button"
          onClick={() => applyPresetSelection('recommended')}
          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
            activePreset === 'recommended'
              ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-200 dark:bg-sky-950/30 dark:ring-sky-800/60'
              : 'border-slate-200/80 bg-white/85 hover:border-sky-300 dark:border-slate-700/70 dark:bg-slate-800/50'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">Đề xuất</span>
              <span className="ml-auto rounded-full bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                {counts.recommended} app
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Gỡ hầu hết phần mềm thừa (Xbox, Phone Link, Maps, Mail...) cân bằng hiệu suất &amp; ổn định.
            </p>
          </div>
          <div className="mt-2 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
            Cân bằng tốt nhất
          </div>
        </button>

        <button
          type="button"
          onClick={() => applyPresetSelection('aggressive')}
          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
            activePreset === 'aggressive'
              ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-200 dark:bg-rose-950/30 dark:ring-rose-800/60'
              : 'border-slate-200/80 bg-white/85 hover:border-rose-300 dark:border-slate-700/70 dark:bg-slate-800/50'
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">Mạnh mẽ</span>
              <span className="ml-auto rounded-full bg-rose-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                {counts.aggressive} app
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Gỡ thêm cả Paint, Calculator, Camera, Notepad, Snipping Tool để tối đa hóa hiệu năng.
            </p>
          </div>
          <div className="mt-2 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
            Hiệu năng tối đa
          </div>
        </button>
      </div>

      {/* Expert Mode + Search bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={expertMode}
            onChange={(e) => setExpertMode(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            Chế độ chuyên gia (Mở khóa ứng dụng hệ thống)
          </span>
          <span className="hidden text-[11px] text-rose-600 dark:text-rose-400 sm:inline">
            (Cần cẩn trọng)
          </span>
        </label>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm ứng dụng..."
            className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="shrink-0">
          <ActionResultPanel result={result} />
        </div>
      )}

      {/* Main Split View: App List + Detail Inspector */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left List */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/85 dark:border-slate-700/70 dark:bg-slate-900/50 lg:col-span-8">
          <div className="grid shrink-0 grid-cols-[auto_1fr_80px_76px] items-center gap-3 border-b border-slate-200/80 bg-slate-50/90 px-3.5 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-700/70 dark:bg-slate-800/70 dark:text-slate-400">
            <input
              type="checkbox"
              checked={allFilteredSelected}
              onChange={toggleSelectAllFiltered}
              aria-label="Chọn tất cả"
              className="h-4 w-4 rounded border-slate-300 text-sky-600"
            />
            <span>Tên ứng dụng</span>
            <span className="text-right">Dung lượng</span>
            <span className="text-center">Loại</span>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                Đang quét ứng dụng Microsoft cài sẵn...
              </div>
            ) : filteredApps.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                {isTauriRuntime()
                  ? 'Không tìm thấy ứng dụng phù hợp.'
                  : 'Hãy chạy trên ứng dụng Desktop (Windows) để quét và gỡ Bloatware.'}
              </div>
            ) : (
              filteredApps.map((app) => {
                const checked = selectedPkgs.has(app.package_name);
                const active = inspectedApp?.package_name === app.package_name;
                return (
                  <div
                    key={app.package_name}
                    onClick={() => setInspectedPkg(app.package_name)}
                    className={`grid cursor-pointer grid-cols-[auto_1fr_80px_76px] items-center gap-3 px-3.5 py-2.5 text-xs transition ${
                      active
                        ? 'bg-sky-50/80 dark:bg-sky-950/35'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => togglePkg(app.package_name)}
                      className="h-4 w-4 rounded border-slate-300 text-sky-600"
                    />
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Package className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-white">
                          {app.name}
                        </div>
                        <div className="truncate font-mono text-[10px] text-slate-400">
                          {app.package_name}
                        </div>
                      </div>
                    </div>
                    <span className="text-right font-mono text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {formatSize(app.size_mb)}
                    </span>
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          app.app_type === 'system'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                        }`}
                      >
                        {app.app_type === 'system' ? 'Hệ thống' : 'Tùy chọn'}
                      </span>
                      <ChevronRight className="hidden h-3 w-3 text-slate-300 sm:block" />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Inspector */}
        <div className="hidden flex-col justify-between rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-slate-700/70 dark:bg-slate-900/50 lg:col-span-4 lg:flex">
          {inspectedApp ? (
            <>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                    <Package className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {inspectedApp.name}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          inspectedApp.app_type === 'system'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-teal-100 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300'
                        }`}
                      >
                        {inspectedApp.app_type === 'system' ? 'Hệ thống' : 'Tùy chọn'}
                      </span>
                    </div>
                    <p className="truncate font-mono text-[10px] text-slate-400">
                      {inspectedApp.package_name}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Dung lượng</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatSize(inspectedApp.size_mb)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Phiên bản</span>
                    <span className="truncate font-mono text-slate-800 dark:text-slate-200">
                      {inspectedApp.version || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Nhà phát hành</span>
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {inspectedApp.publisher}
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="mb-1 text-[11px] font-semibold text-slate-500">Mô tả</div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {inspectedApp.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={removing}
                onClick={() => void handleUninstall([inspectedApp.package_name])}
                className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-50"
              >
                {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Gỡ bỏ ứng dụng này
              </button>
            </>
          ) : (
            <div className="m-auto text-center text-xs text-slate-400">
              Chọn 1 ứng dụng để xem chi tiết
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-2.5 text-xs dark:border-slate-700/70 dark:bg-slate-800/70">
        <div className="font-semibold text-slate-700 dark:text-slate-200">
          Đã chọn <strong>{selectedPkgs.size}</strong> ứng dụng ·{' '}
          <span className="font-mono text-sky-600 dark:text-sky-400">
            {formatSize(selectedSizeMb)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportList}
            className="hidden"
          />
          <button
            type="button"
            disabled={selectedPkgs.size === 0}
            onClick={handleExportList}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Upload className="h-3.5 w-3.5" />
            Xuất danh sách
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Nhập danh sách
          </button>
          <button
            type="button"
            disabled={removing || selectedPkgs.size === 0 || !isTauriRuntime()}
            onClick={() => void handleUninstall(Array.from(selectedPkgs))}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
          >
            {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            {removing ? 'Đang gỡ bỏ...' : 'Gỡ bỏ mục đã chọn'}
          </button>
        </div>
      </div>
    </div>
  );
}
