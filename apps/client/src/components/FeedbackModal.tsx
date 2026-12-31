import { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Lightbulb,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { FeedbackCategory } from '@it-tool/shared';
import { submitFeedback } from '../services/api';
import type { SystemInfoResponse } from '../types';

interface FeedbackModalProps {
  open: boolean;
  version: string;
  sysInfo: SystemInfoResponse | null;
  onClose: () => void;
}

const CATEGORIES: {
  key: FeedbackCategory;
  label: string;
  icon: typeof Lightbulb;
  activeClass: string;
}[] = [
  {
    key: 'feature',
    label: 'Thêm chức năng',
    icon: Lightbulb,
    activeClass: 'border-sky-400 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/60 dark:text-sky-300',
  },
  {
    key: 'bug',
    label: 'Báo lỗi / Fix',
    icon: Bug,
    activeClass: 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
  },
  {
    key: 'improvement',
    label: 'Cải thiện UX',
    icon: Sparkles,
    activeClass: 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  {
    key: 'other',
    label: 'Khác',
    icon: MessageSquare,
    activeClass: 'border-slate-400 bg-slate-100 text-slate-800 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-200',
  },
];

export function FeedbackModal({ open, version, sysInfo, onClose }: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('feature');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmitted(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleClose = () => {
    if (submitting) return;
    if (submitted) {
      setCategory('feature');
      setTitle('');
      setMessage('');
      setContact('');
      setSubmitted(false);
    }
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();

    if (trimmedTitle.length < 3) {
      setError('Vui lòng nhập tiêu đề tối thiểu 3 ký tự.');
      return;
    }
    if (trimmedMessage.length < 5) {
      setError('Vui lòng nhập nội dung góp ý tối thiểu 5 ký tự.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const osLabel = sysInfo
        ? [sysInfo.windows_version, sysInfo.windows_build ? `(${sysInfo.windows_build})` : '']
            .filter(Boolean)
            .join(' ')
            .trim()
        : null;
      await submitFeedback({
        category,
        title: trimmedTitle,
        message: trimmedMessage,
        contact: contact.trim() || null,
        client_version: version || null,
        hostname: sysInfo?.hostname || null,
        os_version: osLabel || null,
      });
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không gửi được góp ý. Vui lòng kiểm tra kết nối mạng và thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-white/80 bg-white/95 p-5 shadow-2xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-950/70 dark:text-sky-400">
              <MessageSquarePlus className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="feedback-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Gửi góp ý phát triển
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mọi ý kiến của bạn đều được gửi trực tiếp tới Đội ngũ phát triển của QA Solution để hoàn thiện QA AIO Tool.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Đóng"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-6 flex flex-col items-center py-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 ring-8 ring-emerald-100 dark:bg-emerald-500 dark:ring-emerald-950/60">
              <CheckCircle2 className="h-9 w-9" strokeWidth={2.2} />
            </div>
            <h3 className="mt-5 text-lg font-bold text-emerald-700 dark:text-emerald-400">
              Gửi góp ý thành công!
            </h3>
            <p className="mt-2 max-w-sm text-sm font-semibold text-slate-800 dark:text-slate-100">
              Cám ơn chân thành từ Đội ngũ phát triển của QA Solution!
            </p>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Chúng tôi luôn trân trọng và lắng nghe từng góp ý của bạn. Mọi phản hồi đều là nguồn động lực quý báu giúp QA Solution không ngừng cải tiến để QA AIO Tool ngày càng hoàn thiện hơn.
            </p>
            <button
              type="button"
              onClick={handleClose}
              className="mt-6 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              Hoàn tất
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Loại góp ý
              </span>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORIES.map((cat) => {
                  const Icon = cat.icon;
                  const active = category === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setCategory(cat.key)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                        active
                          ? cat.activeClass
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{cat.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tiêu đề <span className="text-rose-500">*</span>
              </span>
              <input
                type="text"
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Thêm chức năng reset mật khẩu mạng..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-sky-900/50"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nội dung chi tiết <span className="text-rose-500">*</span>
                </span>
                <span className="text-[10px] tabular-nums text-slate-400">
                  {message.length}/4000
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={4000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Mô tả rõ chức năng bạn muốn thêm, hoặc các bước tái hiện lỗi để đội ngũ phát triển dễ xử lý..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-sky-900/50"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Thông tin liên hệ <span className="font-normal text-slate-400">(không bắt buộc)</span>
              </span>
              <input
                type="text"
                maxLength={191}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="Email, SĐT hoặc Zalo nếu muốn đội ngũ QA Solution phản hồi lại"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:ring-sky-900/50"
              />
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="truncate font-mono text-[10px] text-slate-400">
                Gửi kèm: v{version}
                {sysInfo?.hostname ? ` · ${sysInfo.hostname}` : ''}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleClose}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {submitting ? 'Đang gửi...' : 'Gửi góp ý'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
