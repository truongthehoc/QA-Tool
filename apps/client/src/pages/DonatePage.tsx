import { useCallback, useEffect, useState } from 'react';
import type { DonateConfigDTO, DonateQrItem } from '@it-tool/shared';
import {
  Check,
  Coffee,
  Copy,
  Heart,
  QrCode,
  RefreshCw,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import { fetchDonateConfig } from '../services/api';

const DEFAULT_MESSAGE =
  'Nếu QA AIO Tool giúp công việc của bạn nhanh hơn và thuận tiện hơn, bạn có thể mời tác giả một ly cà phê để tiếp thêm động lực duy trì và phát triển thêm nhiều tính năng miễn phí mới. Cảm ơn bạn rất nhiều!';

export function DonatePage() {
  const [config, setConfig] = useState<DonateConfigDTO>({
    title: 'Mời tác giả một ly cà phê',
    message: DEFAULT_MESSAGE,
    items: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [zoomItem, setZoomItem] = useState<DonateQrItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDonateConfig();
      if (data) {
        setConfig(data);
      } else {
        setError('Chưa kết nối được máy chủ để tải thông tin Donate.');
      }
    } catch {
      setError('Không thể tải thông tin Donate. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!zoomItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomItem]);

  const handleCopy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto pr-1">
      {/* Warm, friendly hero banner */}
      <div className="relative shrink-0 overflow-hidden rounded-3xl border border-rose-200/70 bg-gradient-to-br from-rose-50 via-orange-50/50 to-amber-50/80 px-6 py-7 text-center shadow-xs dark:border-rose-900/40 dark:from-rose-950/40 dark:via-slate-900/80 dark:to-amber-950/30">
        <div className="pointer-events-none absolute -left-16 -top-16 h-44 w-44 rounded-full bg-rose-300/25 blur-3xl dark:bg-rose-500/10" />
        <div className="pointer-events-none absolute -bottom-16 -right-16 h-44 w-44 rounded-full bg-amber-300/30 blur-3xl dark:bg-amber-500/10" />

        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          title="Tải lại thông tin"
          className="absolute right-4 top-4 inline-flex items-center gap-1 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[11px] font-semibold text-slate-600 shadow-xs backdrop-blur-sm transition hover:bg-white hover:text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>

        <div className="relative mx-auto flex max-w-2xl flex-col items-center">
          <div className="relative mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 via-pink-500 to-amber-400 text-white shadow-lg shadow-rose-500/25">
            <Coffee className="h-7 w-7" />
            <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white text-rose-500 shadow-sm dark:bg-slate-900">
              <Heart className="h-3.5 w-3.5 fill-rose-500" />
            </span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-3 py-0.5 text-[11px] font-semibold text-rose-600 ring-1 ring-rose-200/70 dark:bg-rose-950/60 dark:text-rose-200 dark:ring-rose-800/50">
            <Sparkles className="h-3 w-3" />
            Cảm ơn bạn đã đồng hành cùng QA AIO Tool
          </span>

          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            {config.title || 'Mời tác giả một ly cà phê'}
          </h1>

          <p className="mt-2.5 max-w-xl whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {config.message || DEFAULT_MESSAGE}
          </p>
        </div>
      </div>

      {error && (
        <div className="shrink-0 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {/* QR Cards */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center rounded-3xl border border-slate-200/70 bg-white/60 p-10 text-sm text-slate-500 dark:border-slate-700/60 dark:bg-slate-800/40 dark:text-slate-400">
          Đang tải mã QR ngân hàng...
        </div>
      ) : config.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-rose-200 bg-white/60 p-10 text-center dark:border-slate-700 dark:bg-slate-800/30">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-400 dark:bg-rose-950/50">
            <QrCode className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Chưa có mã QR ngân hàng nào được thêm
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Admin có thể thêm 1 hoặc nhiều mã QR trong trang quản trị{' '}
            <strong>Hình ảnh Web → Donate &amp; QR Ngân hàng</strong>.
          </p>
        </div>
      ) : (
        <div
          className={`mx-auto grid w-full gap-4 pb-1 ${
            config.items.length === 1
              ? 'max-w-sm grid-cols-1'
              : config.items.length === 2
                ? 'max-w-2xl grid-cols-1 sm:grid-cols-2'
                : 'max-w-5xl grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {config.items.map((item) => {
            const accCopyKey = `acc-${item.id}`;
            const noteCopyKey = `note-${item.id}`;
            const accCopied = copiedId === accCopyKey;
            const noteCopied = copiedId === noteCopyKey;
            return (
              <div
                key={item.id}
                className="flex flex-col rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-lg hover:shadow-rose-500/10 dark:border-slate-700/70 dark:bg-slate-800/80 dark:hover:border-rose-800/70"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {item.bank_name}
                  </span>
                  <span className="shrink-0 rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-600 ring-1 ring-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/50">
                    Quét QR
                  </span>
                </div>

                {/* White padded QR container for easy phone camera scanning */}
                <button
                  type="button"
                  onClick={() => setZoomItem(item)}
                  className="group relative mx-auto mb-4 flex aspect-square w-full max-w-[230px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-3 shadow-inner transition hover:border-rose-300"
                  title="Bấm để phóng to mã QR"
                >
                  <img
                    src={item.qr_url}
                    alt={`Mã QR ${item.bank_name}`}
                    className="h-full w-full object-contain transition duration-200 group-hover:scale-[1.03]"
                  />
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600 transition group-hover:bg-rose-50 group-hover:text-rose-600">
                    <ZoomIn className="h-3 w-3" />
                    Bấm để phóng to
                  </span>
                </button>

                {/* Bank details */}
                <div className="mt-auto space-y-2.5 rounded-2xl bg-slate-50/90 p-3.5 text-xs dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Chủ tài khoản</span>
                    <span className="truncate font-bold text-slate-900 dark:text-slate-100">
                      {item.account_name}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Số tài khoản</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(accCopyKey, item.account_number)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 font-mono text-xs font-bold ring-1 transition ${
                        accCopied
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/60'
                          : 'bg-white text-slate-900 ring-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:ring-rose-200 dark:bg-slate-800 dark:text-white dark:ring-slate-700 dark:hover:bg-rose-950/50'
                      }`}
                      title="Copy số tài khoản"
                    >
                      <span>{accCopied ? 'Đã chép!' : item.account_number}</span>
                      {accCopied ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 opacity-60" />
                      )}
                    </button>
                  </div>

                  {item.note && (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-700/60">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Lời nhắn</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(noteCopyKey, item.note!)}
                        className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-sky-700 hover:underline dark:text-sky-300"
                        title="Copy nội dung chuyển khoản"
                      >
                        <span className="truncate">{noteCopied ? 'Đã chép!' : item.note}</span>
                        {noteCopied ? (
                          <Check className="h-3 w-3 shrink-0 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3 shrink-0 opacity-70" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Friendly closing note */}
      <div className="shrink-0 pb-2 text-center text-xs text-slate-500 dark:text-slate-400">
        Mọi sự ủng hộ đều hoàn toàn tự nguyện — một lời chia sẻ cũng đã là nguồn động viên rất lớn rồi{' '}
        <Heart className="inline h-3.5 w-3.5 fill-rose-500 text-rose-500" />
      </div>

      {/* Zoom QR Lightbox */}
      {zoomItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomItem(null)}
        >
          <button
            type="button"
            onClick={() => setZoomItem(null)}
            aria-label="Đóng"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 text-base font-extrabold text-slate-900">{zoomItem.bank_name}</div>
            <p className="mb-3 text-xs text-slate-500">Mở app ngân hàng và hướng camera vào mã QR</p>
            <img
              src={zoomItem.qr_url}
              alt={`Mã QR ${zoomItem.bank_name}`}
              className="mx-auto aspect-square w-full max-w-[300px] rounded-2xl border border-slate-200 bg-white object-contain p-3"
            />
            <div className="mt-4 text-sm font-bold text-slate-800">{zoomItem.account_name}</div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-rose-600">
              {zoomItem.account_number}
            </div>
            {zoomItem.note && (
              <div className="mt-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
                Nội dung: <strong>{zoomItem.note}</strong>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
