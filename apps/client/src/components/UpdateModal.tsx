import { ArrowUpCircle, CheckCircle2, Download, Loader2, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import type { UpdateCheckResponse } from '@it-tool/shared';
import {
  downloadAndInstallSignedUpdate,
  type UpdateDownloadProgress,
} from '../services/updater';

interface UpdateModalProps {
  open: boolean;
  updateInfo: UpdateCheckResponse;
  onClose: () => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateModal({ open, updateInfo, onClose }: UpdateModalProps) {
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string | null>(null);

  if (!open || !updateInfo.has_update || !updateInfo.latest) return null;

  const isForced = updateInfo.force_update;
  const latest = updateInfo.latest;

  const handleUpdate = async () => {
    setError(null);
    setUpdating(true);
    setInstalledVersion(null);
    try {
      const result = await downloadAndInstallSignedUpdate(setProgress);
      if (result.installed) {
        setInstalledVersion(result.version ?? latest.version);
      } else {
        setError(
          'Endpoint /updater trả về không có bản cập nhật đã ký minisign hợp lệ. Hãy kiểm tra trường signature trên Admin Web và pubkey trong tauri.conf.json.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                isForced
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                  : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
              }`}
            >
              {isForced ? (
                <ShieldAlert className="h-5 w-5" />
              ) : (
                <ArrowUpCircle className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {isForced ? 'Bắt buộc cập nhật ứng dụng' : 'Có phiên bản mới'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono">v{updateInfo.current_version ?? '0.3.0'}</span> →{' '}
                <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                  v{latest.version}
                </span>
              </p>
            </div>
          </div>

          {!isForced && !updating && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Đóng"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-4 px-5 py-4">
          {isForced && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              Quản trị viên đã đánh dấu đây là bản cập nhật <strong>bắt buộc</strong>. Các thao tác
              khác tạm khóa cho đến khi bạn cập nhật lên{' '}
              <span className="font-mono font-semibold">v{latest.version}</span>.
            </div>
          )}

          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Nội dung thay đổi (Changelog)
            </div>
            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              {latest.changelog?.trim() ||
                'Nâng cấp hệ thống nhằm tối ưu và nâng cao trải nghiệm người dùng.'}
            </div>
          </div>

          {progress && (
            <div className="space-y-1.5 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/30">
              <div className="flex items-center justify-between text-xs font-medium text-indigo-800 dark:text-indigo-200">
                <span>
                  {progress.stage === 'checking' && 'Đang xác minh chữ ký minisign...'}
                  {progress.stage === 'downloading' && 'Đang tải bản cập nhật...'}
                  {progress.stage === 'installing' && 'Đang cài đặt và chuẩn bị khởi động lại...'}
                  {progress.stage === 'done' && 'Cập nhật hoàn tất!'}
                </span>
                <span className="font-mono">{progress.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-950">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-150"
                  style={{ width: `${Math.max(progress.stage === 'checking' ? 8 : 2, progress.percent)}%` }}
                />
              </div>
              {progress.stage === 'downloading' && (
                <div className="text-right font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {progress.totalBytes
                    ? `${formatMb(progress.downloadedBytes)} / ${formatMb(progress.totalBytes)}`
                    : formatMb(progress.downloadedBytes)}
                </div>
              )}
            </div>
          )}

          {installedVersion && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Đã cài đặt bản v{installedVersion}. Hãy khởi động lại ứng dụng nếu app chưa tự mở lại.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          {!isForced && (
            <button
              type="button"
              onClick={onClose}
              disabled={updating}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Để sau
            </button>
          )}
          <button
            type="button"
            onClick={handleUpdate}
            disabled={updating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {updating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {updating ? 'Đang cập nhật...' : 'Cập nhật ngay'}
          </button>
        </div>
      </div>
    </div>
  );
}
