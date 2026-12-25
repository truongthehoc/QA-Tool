import { useCallback, useEffect, useState } from 'react';
import type {
  ActionType,
  InstallLogDTO,
  InstallStatus,
  PaginatedResponse,
} from '@it-tool/shared';
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { Modal } from '../components/Modal';

const STATUS_BADGES: Record<InstallStatus, { label: string; className: string }> = {
  success: { label: 'Thành công', className: 'bg-emerald-100 text-emerald-800' },
  reboot_required: { label: 'Cần Reboot', className: 'bg-amber-100 text-amber-800' },
  failed: { label: 'Thất bại', className: 'bg-red-100 text-red-800' },
  timeout: { label: 'Timeout', className: 'bg-orange-100 text-orange-800' },
};

const ACTION_LABELS: Record<ActionType, string> = {
  install: 'Cài đặt',
  printer_fix: 'Fix máy in',
  update: 'Cập nhật Tool',
};

function formatDuration(ms: number | null): string {
  if (ms === null) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });
}

export function LogsPage() {
  const [items, setItems] = useState<InstallLogDTO[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hostname, setHostname] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | InstallStatus>('');
  const [actionFilter, setActionFilter] = useState<'' | ActionType>('');
  const [selectedLog, setSelectedLog] = useState<InstallLogDTO | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '25',
      });
      if (hostname.trim()) params.set('hostname', hostname.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (actionFilter) params.set('action_type', actionFilter);

      const res = await apiFetch<PaginatedResponse<InstallLogDTO>>(
        `/admin/logs?${params.toString()}`
      );
      setItems(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(1, res.meta.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải nhật ký.');
    } finally {
      setLoading(false);
    }
  }, [page, hostname, statusFilter, actionFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Nhật ký cài đặt & lỗi</h1>
          <p className="text-sm text-slate-500">
            Lịch sử thực thi gửi về từ các máy trạm Windows ({total} bản ghi)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" />
          Làm mới
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={hostname}
            onChange={(e) => {
              setPage(1);
              setHostname(e.target.value);
            }}
            placeholder="Lọc theo Hostname..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => {
            setPage(1);
            setActionFilter(e.target.value as '' | ActionType);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">Mọi hành động</option>
          <option value="install">Cài đặt</option>
          <option value="printer_fix">Fix máy in</option>
          <option value="update">Cập nhật Tool</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as '' | InstallStatus);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">Mọi trạng thái</option>
          <option value="success">Thành công</option>
          <option value="reboot_required">Cần Reboot</option>
          <option value="failed">Thất bại</option>
          <option value="timeout">Timeout</option>
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Thời gian</th>
                <th className="px-4 py-3">Hostname / IP</th>
                <th className="px-4 py-3">Phần mềm / Tác vụ</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Exit Code</th>
                <th className="px-4 py-3">Thời lượng</th>
                <th className="px-4 py-3 text-right">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Đang tải nhật ký...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Chưa có nhật ký nào.
                  </td>
                </tr>
              ) : (
                items.map((log) => {
                  const badge = STATUS_BADGES[log.status];
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatDate(log.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{log.hostname}</div>
                        <div className="text-xs text-slate-500">
                          {log.ipv4 || '—'} · v{log.client_version}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">
                          {log.software_name || log.action_name || '—'}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ACTION_LABELS[log.action_type]}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {log.exit_code !== null ? log.exit_code : '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatDuration(log.duration_ms)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {log.error_message ? (
                          <button
                            type="button"
                            onClick={() => setSelectedLog(log)}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                            Xem lỗi
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedLog(log)}
                            className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                          >
                            Xem
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
          <div>
            Trang {page} / {totalPages}
          </div>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Trước
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 hover:bg-slate-50 disabled:opacity-50"
            >
              Sau
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(selectedLog)}
        title={`Chi tiết log #${selectedLog?.id ?? ''}`}
        onClose={() => setSelectedLog(null)}
        maxWidthClass="max-w-lg"
      >
        {selectedLog && (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
              <div>
                <dt className="text-xs text-slate-500">Hostname</dt>
                <dd className="font-medium text-slate-900">{selectedLog.hostname}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">IPv4</dt>
                <dd className="font-mono text-xs text-slate-900">{selectedLog.ipv4 || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Hệ điều hành</dt>
                <dd className="text-slate-900">{selectedLog.os_version || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Client Version</dt>
                <dd className="font-mono text-xs text-slate-900">{selectedLog.client_version}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Exit Code</dt>
                <dd className="font-mono text-xs text-slate-900">
                  {selectedLog.exit_code ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Thời lượng</dt>
                <dd className="text-slate-900">{formatDuration(selectedLog.duration_ms)}</dd>
              </div>
            </dl>
            {selectedLog.error_message && (
              <div>
                <div className="mb-1 text-xs font-medium text-red-700">Thông báo lỗi</div>
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-red-200 bg-red-50 p-3 font-mono text-xs text-red-800">
                  {selectedLog.error_message}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
