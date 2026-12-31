import { useCallback, useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Clock,
  Eye,
  Lightbulb,
  MessageSquare,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  FeedbackCategory,
  FeedbackCounts,
  FeedbackDTO,
  FeedbackStatus,
  PaginationMeta,
} from '@it-tool/shared';
import { apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';

interface FeedbackListResponse {
  data: FeedbackDTO[];
  counts: FeedbackCounts;
  meta: PaginationMeta;
}

const CATEGORY_META: Record<
  FeedbackCategory,
  { label: string; badge: string; icon: typeof Lightbulb }
> = {
  feature: {
    label: 'Thêm chức năng',
    badge: 'bg-sky-100 text-sky-700',
    icon: Lightbulb,
  },
  bug: {
    label: 'Báo lỗi / Fix',
    badge: 'bg-rose-100 text-rose-700',
    icon: Bug,
  },
  improvement: {
    label: 'Cải thiện UX',
    badge: 'bg-indigo-100 text-indigo-700',
    icon: Sparkles,
  },
  other: {
    label: 'Khác',
    badge: 'bg-slate-100 text-slate-700',
    icon: MessageSquare,
  },
};

const STATUS_META: Record<FeedbackStatus, { label: string; badge: string }> = {
  new: { label: 'Mới', badge: 'bg-amber-100 text-amber-800' },
  reviewing: { label: 'Đang xem xét', badge: 'bg-blue-100 text-blue-700' },
  done: { label: 'Đã xử lý', badge: 'bg-emerald-100 text-emerald-700' },
  dismissed: { label: 'Bỏ qua', badge: 'bg-slate-200 text-slate-600' },
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function FeedbackPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [items, setItems] = useState<FeedbackDTO[]>([]);
  const [counts, setCounts] = useState<FeedbackCounts>({
    total: 0,
    new: 0,
    reviewing: 0,
    done: 0,
    dismissed: 0,
  });
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    total_pages: 1,
  });

  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<FeedbackCategory | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<FeedbackDTO | null>(null);
  const [editStatus, setEditStatus] = useState<FeedbackStatus>('new');
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadFeedback = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      qs.set('page', String(page));
      qs.set('limit', '20');
      if (statusFilter) qs.set('status', statusFilter);
      if (categoryFilter) qs.set('category', categoryFilter);
      if (searchQuery) qs.set('q', searchQuery);

      const res = await apiFetch<FeedbackListResponse>(`/admin/feedback?${qs.toString()}`);
      setItems(res.data ?? []);
      setCounts(
        res.counts ?? {
          total: 0,
          new: 0,
          reviewing: 0,
          done: 0,
          dismissed: 0,
        }
      );
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách góp ý.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    void loadFeedback();
  }, [loadFeedback]);

  const openDetail = (item: FeedbackDTO) => {
    setSelected(item);
    setEditStatus(item.status);
    setEditNote(item.admin_note ?? '');
  };

  const handleSave = async () => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: FeedbackDTO }>(`/admin/feedback/${selected.id}`, {
        method: 'PATCH',
        body: {
          status: editStatus,
          admin_note: editNote.trim() || null,
        },
      });
      setSelected(res.data);
      await loadFeedback();
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Bạn có chắc muốn xóa góp ý này?')) return;
    setDeletingId(id);
    setError(null);
    try {
      await apiFetch(`/admin/feedback/${id}`, { method: 'DELETE' });
      if (selected?.id === id) setSelected(null);
      await loadFeedback();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa góp ý.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput.trim());
  };

  const statCards: {
    key: FeedbackStatus | '';
    label: string;
    value: number;
    icon: typeof MessageSquareText;
    color: string;
  }[] = [
    {
      key: '',
      label: 'Tất cả góp ý',
      value: counts.total,
      icon: MessageSquareText,
      color: 'text-slate-700 bg-slate-100',
    },
    {
      key: 'new',
      label: 'Chờ tiếp nhận',
      value: counts.new,
      icon: Clock,
      color: 'text-amber-700 bg-amber-100',
    },
    {
      key: 'reviewing',
      label: 'Đang xem xét',
      value: counts.reviewing,
      icon: Eye,
      color: 'text-blue-700 bg-blue-100',
    },
    {
      key: 'done',
      label: 'Đã xử lý',
      value: counts.done,
      icon: CheckCircle2,
      color: 'text-emerald-700 bg-emerald-100',
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Góp ý người dùng</h1>
          <p className="text-sm text-slate-500">
            Tiếp nhận đề xuất thêm tính năng, báo lỗi và phản hồi từ ứng dụng desktop.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadFeedback()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* Stat Filter Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          const active = statusFilter === card.key;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => {
                setStatusFilter(card.key);
                setPage(1);
              }}
              className={`flex items-center gap-3 rounded-xl border bg-white p-3.5 text-left transition ${
                active
                  ? 'border-blue-500 ring-2 ring-blue-100'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${card.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xl font-bold tabular-nums text-slate-900">{card.value}</div>
                <div className="truncate text-xs text-slate-500">{card.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <form onSubmit={handleSearchSubmit} className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tiêu đề, nội dung, liên hệ, tên máy..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </form>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as FeedbackCategory | '');
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="">Tất cả loại</option>
          <option value="feature">Thêm chức năng</option>
          <option value="bug">Báo lỗi / Fix</option>
          <option value="improvement">Cải thiện UX</option>
          <option value="other">Khác</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as FeedbackStatus | '');
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="new">Mới</option>
          <option value="reviewing">Đang xem xét</option>
          <option value="done">Đã xử lý</option>
          <option value="dismissed">Bỏ qua</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* List */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading && items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">Đang tải danh sách góp ý...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <MessageSquareText className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">Chưa có góp ý nào</p>
            <p className="text-xs text-slate-400">
              Khi người dùng gửi góp ý từ QA AIO Tool, nội dung sẽ xuất hiện tại đây.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Loại</th>
                  <th className="px-4 py-3">Nội dung góp ý</th>
                  <th className="px-4 py-3">Người gửi / Máy</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Thời gian</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const cat = CATEGORY_META[item.category] ?? CATEGORY_META.other;
                  const st = STATUS_META[item.status] ?? STATUS_META.new;
                  const CatIcon = cat.icon;
                  return (
                    <tr
                      key={item.id}
                      className="cursor-pointer transition hover:bg-slate-50"
                      onClick={() => openDetail(item)}
                    >
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${cat.badge}`}
                        >
                          <CatIcon className="h-3 w-3" />
                          {cat.label}
                        </span>
                      </td>
                      <td className="max-w-md px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">{item.title}</div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{item.message}</p>
                        {item.admin_note && (
                          <div className="mt-1 inline-block rounded bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700">
                            Ghi chú: {item.admin_note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-slate-600">
                        <div>{item.contact || <span className="text-slate-400">Ẩn danh</span>}</div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {item.hostname || '—'}
                          {item.client_version ? ` · v${item.client_version}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${st.badge}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 align-top text-xs text-slate-500">
                        {formatDateTime(item.created_at)}
                      </td>
                      <td
                        className="whitespace-nowrap px-4 py-3 text-right align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openDetail(item)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            Chi tiết
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDelete(item.id)}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                              title="Xóa góp ý"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {meta.total_pages > 1 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <Pagination
            page={meta.page}
            pageSize={meta.limit}
            total={meta.total}
            totalPages={meta.total_pages}
            onPageChange={(p) => setPage(p)}
          />
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Góp ý #${selected.id}: ${selected.title}` : ''}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                  (CATEGORY_META[selected.category] ?? CATEGORY_META.other).badge
                }`}
              >
                {(CATEGORY_META[selected.category] ?? CATEGORY_META.other).label}
              </span>
              <span className="text-slate-500">Gửi lúc {formatDateTime(selected.created_at)}</span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
              {selected.message}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-slate-400">Liên hệ: </span>
                <span className="font-medium text-slate-800">
                  {selected.contact || 'Không cung cấp'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Phiên bản Tool: </span>
                <span className="font-mono font-medium text-slate-800">
                  {selected.client_version ? `v${selected.client_version}` : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Tên máy: </span>
                <span className="font-mono font-medium text-slate-800">
                  {selected.hostname || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Hệ điều hành: </span>
                <span className="font-medium text-slate-800">{selected.os_version || '—'}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Trạng thái xử lý</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as FeedbackStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="new">Mới</option>
                  <option value="reviewing">Đang xem xét</option>
                  <option value="done">Đã xử lý</option>
                  <option value="dismissed">Bỏ qua</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">
                  Ghi chú nội bộ (Admin)
                </span>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Ví dụ: Đã đưa vào roadmap v0.3.38..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              {isAdmin ? (
                <button
                  type="button"
                  disabled={deletingId === selected.id}
                  onClick={() => void handleDelete(selected.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Xóa góp ý
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
