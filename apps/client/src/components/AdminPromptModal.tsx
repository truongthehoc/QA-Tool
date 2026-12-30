import { Loader2, ShieldAlert, ShieldCheck, X } from 'lucide-react';

interface AdminPromptModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  onElevate: () => void;
  onContinueWithoutAdmin: () => void;
  onClose: () => void;
}

export function AdminPromptModal({
  open,
  loading,
  error,
  onElevate,
  onContinueWithoutAdmin,
  onClose,
}: AdminPromptModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Cần quyền Administrator"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Cần quyền Administrator
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Mục này cần quyền quản trị để sửa dịch vụ Windows hoặc cài đặt phần mềm ngầm. Bạn
                chỉ cần cấp quyền <strong>1 lần duy nhất cho cả phiên làm việc</strong> — ứng dụng
                sẽ tự mở lại với đầy đủ quyền.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            disabled={loading}
            onClick={onElevate}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {loading ? 'Đang mở hộp thoại UAC...' : 'Cấp quyền Admin (1 lần/phiên)'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onContinueWithoutAdmin}
            className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Vẫn mở để xem
          </button>
        </div>
      </div>
    </div>
  );
}
