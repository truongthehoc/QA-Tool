import { useCallback, useEffect, useState } from 'react';
import type { DonateConfigDTO, DonateQrItem } from '@it-tool/shared';
import {
  Check,
  Coffee,
  Copy,
  Heart,
  QrCode,
  RefreshCw,
  X,
  ZoomIn,
} from 'lucide-react';
import { fetchDonateConfig } from '../services/api';

const DEFAULT_MESSAGE =
  'Nếu QA AIO Tool giúp công việc của bạn nhanh hơn và thuận tiện hơn, bạn có thể mời tác giả một ly cà phê để tiếp thêm động lực duy trì và phát triển thêm nhiều tính năng miễn phí mới. Cảm ơn bạn rất nhiều!';

export function DonatePage() {
  const [config, setConfig] = useState<DonateConfigDTO>({
    title: 'Ủng hộ tác giả QA AIO Tool',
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
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header / Thank-you message */}
      <div className="relative overflow-hidden rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50 via-white to-amber-50/70 p-5 dark:border-rose-900/50 dark:from-rose-950/40 dark:via-slate-900/80 dark:to-amber-950/30">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-md shadow-rose-500/20">
              <Heart className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {config.title || 'Ủng hộ tác giả QA AIO Tool'}
              </h1>
              <p className="mt-1.5 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {config.message || DEFAULT_MESSAGE}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-white disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>

        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-200/70 dark:bg-rose-950/50 dark:text-rose-200 dark:ring-rose-800/50">
          <Coffee className="h-3.5 w-3.5" />
          <span>Quét mã QR bằng app Ngân hàng hoặc ví điện tử (bấm vào ảnh để phóng to)</span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          {error}
        </div>
      )}

      {/* QR Codes Grid */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center rounded-2xl border border-slate-200/70 bg-white/60 p-8 text-sm text-slate-500 dark:border-slate-700/60 dark:bg-slate-800/40 dark:text-slate-400">
          Đang tải mã QR ngân hàng...
        </div>
      ) : config.items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/50 p-10 text-center dark:border-slate-700 dark:bg-slate-800/30">
          <QrCode className="mb-3 h-10 w-10 text-slate-400" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Tác giả chưa cập nhật mã QR ngân hàng
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Bạn có thể thêm 1 hoặc nhiều mã QR trong trang quản trị <strong>Admin → Hình ảnh Web → Donate &amp; QR Ngân hàng</strong>.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-4 pb-2 ${
            config.items.length === 1
              ? 'mx-auto w-full max-w-md grid-cols-1'
              : config.items.length === 2
                ? 'grid-cols-1 sm:grid-cols-2'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {config.items.map((item) => {
            const accCopyKey = `acc-${item.id}`;
            const noteCopyKey = `note-${item.id}`;
            return (
              <div
                key={item.id}
                className="flex flex-col rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-xs transition hover:border-rose-200 hover:shadow-md dark:border-slate-700/70 dark:bg-slate-800/70 dark:hover:border-rose-800/70"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {item.bank_name}
                  </span>
                  <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                    QR
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setZoomItem(item)}
                  className="group relative mx-auto mb-4 flex aspect-square w-full max-w-[220px] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-2 transition hover:border-rose-300"
                  title="Bấm để phóng to mã QR"
                >
                  <img
                    src={item.qr_url}
                    alt={`Mã QR ${item.bank_name}`}
                    className="h-full w-full object-contain"
                  />
                  <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                    <ZoomIn className="h-3 w-3" />
                    Phóng to
                  </span>
                </button>

                <div className="mt-auto space-y-2 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Chủ TK</span>
                    <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {item.account_name}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Số TK</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(accCopyKey, item.account_number)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2 py-1 font-mono font-bold text-slate-900 ring-1 ring-slate-200 transition hover:bg-rose-50 hover:text-rose-700 hover:ring-rose-200 dark:bg-slate-800 dark:text-white dark:ring-slate-700 dark:hover:bg-rose-950/50"
                      title="Copy số tài khoản"
                    >
                      <span>{item.account_number}</span>
                      {copiedId === accCopyKey ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </button>
                  </div>

                  {item.note && (
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/60">
                      <span className="shrink-0 text-slate-500 dark:text-slate-400">Nội dung</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(noteCopyKey, item.note!)}
                        className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-sky-700 hover:underline dark:text-sky-300"
                        title="Copy nội dung chuyển khoản"
                      >
                        <span className="truncate">{item.note}</span>
                        {copiedId === noteCopyKey ? (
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
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 text-base font-bold text-slate-900">{zoomItem.bank_name}</div>
            <img
              src={zoomItem.qr_url}
              alt={`Mã QR ${zoomItem.bank_name}`}
              className="mx-auto aspect-square w-full max-w-[300px] rounded-xl border border-slate-200 object-contain p-2"
            />
            <div className="mt-3 text-sm font-semibold text-slate-800">{zoomItem.account_name}</div>
            <div className="mt-0.5 font-mono text-base font-bold text-rose-600">
              {zoomItem.account_number}
            </div>
            {zoomItem.note && (
              <div className="mt-1 text-xs text-slate-500">Nội dung: {zoomItem.note}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
