import { listen } from '@tauri-apps/api/event';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  cancelIsoDownload,
  downloadMicrosoftIso,
  fetchMsIsoLanguages,
  getIsoStorageInfo,
  isTauriRuntime,
  openFolderPath,
  openMicrosoftIsoPage,
} from '../services/tauri';
import type {
  IsoDownloadProgressEvent,
  IsoStorageInfo,
  MsIsoDownloadResult,
  MsIsoLanguageItem,
} from '../types';

interface MsIsoDownloadModalProps {
  open: boolean;
  onClose: () => void;
  onIsoDownloaded: (path: string) => void;
}

type MsProduct = 'win11_x64' | 'win10_22h2_x64';

const PRODUCTS: { id: MsProduct; title: string; subtitle: string }[] = [
  {
    id: 'win11_x64',
    title: 'Windows 11 (x64)',
    subtitle: 'Bản mới nhất từ Microsoft (Multi-edition)',
  },
  {
    id: 'win10_22h2_x64',
    title: 'Windows 10 22H2 (x64)',
    subtitle: 'Bản ổn định chính thức từ Microsoft',
  },
];

function formatBytesToGb(bytes: number): string {
  return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
}

function formatEta(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return 'Đang tính...';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m <= 0) return `~${s} giây`;
  return `~${m} phút ${s < 10 ? '0' : ''}${s} giây`;
}

export function MsIsoDownloadModal({ open, onClose, onIsoDownloaded }: MsIsoDownloadModalProps) {
  const [product, setProduct] = useState<MsProduct>('win11_x64');
  const [languages, setLanguages] = useState<MsIsoLanguageItem[]>([]);
  const [selectedSku, setSelectedSku] = useState<string>('');
  const [loadingLangs, setLoadingLangs] = useState(false);
  const [langError, setLangError] = useState<string | null>(null);

  const [storageInfo, setStorageInfo] = useState<IsoStorageInfo | null>(null);
  const [saveDir, setSaveDir] = useState('');

  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<IsoDownloadProgressEvent | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [result, setResult] = useState<MsIsoDownloadResult | null>(null);

  const loadStorage = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const info = await getIsoStorageInfo();
      setStorageInfo(info);
      setSaveDir((prev) => prev || info.default_dir);
    } catch {
      // ignore
    }
  }, []);

  const loadLanguages = useCallback(async (targetProduct: MsProduct) => {
    if (!isTauriRuntime()) return;
    setLoadingLangs(true);
    setLangError(null);
    setLanguages([]);
    setSelectedSku('');
    try {
      const list = await fetchMsIsoLanguages(targetProduct);
      setLanguages(list);
      const preferred =
        list.find((l) => l.language.toLowerCase() === 'english') ??
        list.find((l) => l.localized_language.toLowerCase().includes('united states')) ??
        list.find((l) => l.language.toLowerCase().includes('english')) ??
        list[0];
      if (preferred) setSelectedSku(preferred.sku_id);
    } catch (err) {
      setLangError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingLangs(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setDownloadError(null);
    setResult(null);
    setProgress(null);
    void loadStorage();
    void loadLanguages(product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    void listen<IsoDownloadProgressEvent>('iso-download-progress', (event) => {
      setProgress(event.payload);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [open]);

  if (!open) return null;

  const selectedDrive = storageInfo?.drives.find(
    (d) => saveDir.toUpperCase().startsWith(`${d.letter}:`)
  );
  const lowDiskSpace = selectedDrive ? selectedDrive.free_gb < 8 : false;

  const handleProductChange = (next: MsProduct) => {
    if (downloading || next === product) return;
    setProduct(next);
    setDownloadError(null);
    setResult(null);
    void loadLanguages(next);
  };

  const handleStartDownload = async () => {
    const langItem = languages.find((l) => l.sku_id === selectedSku);
    if (!langItem) {
      setDownloadError('Vui lòng chọn ngôn ngữ bộ cài Windows.');
      return;
    }
    if (!saveDir.trim()) {
      setDownloadError('Vui lòng chọn thư mục lưu file ISO.');
      return;
    }

    setDownloading(true);
    setDownloadError(null);
    setResult(null);
    setProgress({
      stage: 'resolving',
      file_name: '',
      save_path: saveDir.trim(),
      downloaded_bytes: 0,
      total_bytes: 0,
      percent: 0,
      speed_mbps: 0,
      eta_seconds: 0,
      message: 'Đang lấy link tải chính thức từ Microsoft...',
    });

    try {
      const res = await downloadMicrosoftIso({
        product,
        skuId: langItem.sku_id,
        sessionId: langItem.session_id,
        saveDir: saveDir.trim(),
      });
      setResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('Đã hủy tải')) {
        setDownloadError(msg);
      }
      setProgress(null);
    } finally {
      setDownloading(false);
    }
  };

  const handleCancelDownload = async () => {
    try {
      await cancelIsoDownload();
    } catch {
      // ignore
    }
  };

  const handleClose = () => {
    if (downloading) return;
    onClose();
  };

  const handleOpenMsPage = () => {
    void openMicrosoftIsoPage(product);
  };

  const handleOpenSaveFolder = () => {
    const target = result ? result.path.replace(/\\[^\\]+$/, '') : saveDir.trim();
    if (target) {
      void openFolderPath(target);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ms-iso-modal-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-white/80 bg-white/95 p-5 shadow-2xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-950/70 dark:text-sky-400">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="ms-iso-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Tải ISO Windows chính chủ Microsoft
              </h2>
              <p className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                Tải trực tiếp từ máy chủ Microsoft (không qua trung gian)
              </p>
            </div>
          </div>

          {!downloading && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Success View */}
        {result ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-6 text-center dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/20 ring-8 ring-emerald-100 dark:ring-emerald-950/60">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h3 className="mt-4 text-base font-bold text-emerald-700 dark:text-emerald-400">
                Tải file ISO hoàn tất!
              </h3>
              <p className="mt-1 font-mono text-xs font-semibold text-slate-800 dark:text-slate-100">
                {result.file_name} ({result.size_gb.toFixed(2)} GB)
              </p>
              <p className="mt-1 break-all text-[11px] text-slate-500 dark:text-slate-400">
                {result.path}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleOpenSaveFolder}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Mở thư mục
              </button>
              <button
                type="button"
                onClick={() => {
                  onIsoDownloaded(result.path);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Dùng ngay để tạo USB Boot
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Product selector */}
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Chọn phiên bản Windows
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PRODUCTS.map((p) => {
                  const active = product === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={downloading}
                      onClick={() => handleProductChange(p.id)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition disabled:opacity-60 ${
                        active
                          ? 'border-sky-500 bg-sky-50/80 ring-2 ring-sky-100 dark:border-sky-600 dark:bg-sky-950/50 dark:ring-sky-900/40'
                          : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{p.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {p.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language selector */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  2. Chọn ngôn ngữ{' '}
                  <span className="font-normal text-slate-400">(mặc định: Tiếng Anh)</span>
                </span>
                {!downloading && (
                  <button
                    type="button"
                    disabled={loadingLangs}
                    onClick={() => void loadLanguages(product)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline disabled:opacity-50 dark:text-sky-400"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingLangs ? 'animate-spin' : ''}`} />
                    Tải lại danh sách
                  </button>
                )}
              </div>

              {loadingLangs ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                  Đang kết nối Microsoft lấy danh sách ngôn ngữ (ưu tiên Tiếng Anh)...
                </div>
              ) : langError ? (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <p className="leading-relaxed">{langError}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenMsPage}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở trang tải chính thức Microsoft
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <select
                    disabled={downloading || languages.length === 0}
                    value={selectedSku}
                    onChange={(e) => setSelectedSku(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {languages.map((lang) => (
                      <option key={lang.sku_id} value={lang.sku_id}>
                        {lang.localized_language}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    const current = languages.find((l) => l.sku_id === selectedSku);
                    return current?.product_display_name ? (
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        Bản quét được: {current.product_display_name}
                      </p>
                    ) : null;
                  })()}
                </div>
              )}
            </div>

            {/* Save folder selector */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                3. Thư mục lưu file ISO (ưu tiên ổ ngoài ổ C)
              </span>

              {storageInfo && storageInfo.drives.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {storageInfo.drives.map((d) => {
                    const active = saveDir.toUpperCase() === d.recommended_dir.toUpperCase();
                    const isRecommended = !d.is_system && d.free_gb >= 10;
                    return (
                      <button
                        key={d.letter}
                        type="button"
                        disabled={downloading}
                        onClick={() => setSaveDir(d.recommended_dir)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition disabled:opacity-60 ${
                          active
                            ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/60 dark:text-sky-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                        }`}
                      >
                        <HardDrive className="h-3 w-3" />
                        <span className="font-mono font-bold">{d.letter}:</span>
                        <span className="text-slate-400">Trống {d.free_gb} GB</span>
                        {isRecommended && (
                          <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300">
                            Khuyên dùng
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <input
                type="text"
                disabled={downloading}
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="VD: D:\QA-AIO-Tool\ISOs"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />

              {lowDiskSpace && (
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Ổ đĩa đang chọn còn trống dưới 8 GB — có thể không đủ chứa file ISO Windows.
                </p>
              )}
            </div>

            {/* Download progress panel */}
            {progress && (
              <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 dark:border-sky-800/60 dark:bg-sky-950/30">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="inline-flex min-w-0 items-center gap-2 text-slate-800 dark:text-white">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500" />
                    <span className="truncate">{progress.file_name || progress.message}</span>
                  </span>
                  <span className="shrink-0 font-mono text-sky-600 dark:text-sky-400">
                    {progress.percent}%
                  </span>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(progress.stage === 'resolving' ? 5 : 1, progress.percent))}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-mono tabular-nums">
                    {progress.total_bytes > 0
                      ? `${formatBytesToGb(progress.downloaded_bytes)} / ${formatBytesToGb(progress.total_bytes)}`
                      : progress.message}
                  </span>
                  {progress.stage === 'downloading' && (
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {progress.speed_mbps.toFixed(1)} MB/s · Còn {formatEta(progress.eta_seconds)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {downloadError && (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <p>{downloadError}</p>
                <button
                  type="button"
                  onClick={handleOpenMsPage}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  Mở trang tải chính thức Microsoft
                </button>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={handleOpenMsPage}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-sky-600 dark:text-slate-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở web Microsoft
              </button>

              <div className="flex items-center gap-2">
                {downloading ? (
                  <button
                    type="button"
                    onClick={() => void handleCancelDownload()}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
                  >
                    Hủy tải
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Đóng
                    </button>
                    <button
                      type="button"
                      disabled={loadingLangs || !selectedSku || !saveDir.trim()}
                      onClick={() => void handleStartDownload()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Bắt đầu tải ISO
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
