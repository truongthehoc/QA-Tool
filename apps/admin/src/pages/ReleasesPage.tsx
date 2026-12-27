import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  AppReleaseAdminDTO,
  CreateAppReleaseRequest,
  PaginatedResponse,
} from '@it-tool/shared';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Drawer } from '../components/Drawer';
import { Pagination } from '../components/Pagination';

interface ReleaseFormState {
  version: string;
  platform: string;
  changelog: string;
  download_url: string;
  signature: string;
  sha256: string;
  force_update: boolean;
  is_published: boolean;
}

const emptyForm: ReleaseFormState = {
  version: '',
  platform: 'windows-x86_64',
  changelog: '',
  download_url: '',
  signature: '',
  sha256: '',
  force_update: false,
  is_published: true,
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function ReleasesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [items, setItems] = useState<AppReleaseAdminDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AppReleaseAdminDTO | null>(null);
  const [form, setForm] = useState<ReleaseFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      const res = await apiFetch<PaginatedResponse<AppReleaseAdminDTO>>(
        `/admin/releases?${params.toString()}`
      );
      setItems(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(1, res.meta.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách bản phát hành.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  function openCreateModal() {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: AppReleaseAdminDTO) {
    setEditing(item);
    setForm({
      version: item.version,
      platform: item.platform,
      changelog: item.changelog ?? '',
      download_url: item.download_url,
      signature: item.signature ?? '',
      sha256: item.sha256 ?? '',
      force_update: item.force_update,
      is_published: item.is_published,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const payload: CreateAppReleaseRequest = {
      version: form.version.trim(),
      platform: form.platform.trim(),
      changelog: form.changelog.trim() || null,
      download_url: form.download_url.trim(),
      signature: form.signature.trim() || null,
      sha256: form.sha256.trim() ? form.sha256.trim().toLowerCase() : null,
      force_update: form.force_update,
      is_published: form.is_published,
    };

    try {
      if (editing) {
        await apiFetch(`/admin/releases/${editing.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiFetch('/admin/releases', {
          method: 'POST',
          body: payload,
        });
      }
      setModalOpen(false);
      await loadReleases();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lưu bản phát hành thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: AppReleaseAdminDTO) {
    if (!window.confirm(`Xóa bản phát hành v${item.version} (${item.platform})?`)) return;
    try {
      await apiFetch(`/admin/releases/${item.id}`, { method: 'DELETE' });
      await loadReleases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xóa bản phát hành.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Phát hành phiên bản Tool</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Quản lý các bản cập nhật `.exe` và chữ ký `minisign` cho Desktop Client (auto-update)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadReleases()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:flex-none"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:flex-none"
            >
              <Plus className="h-4 w-4" />
              Phát hành mới
            </button>
          )}
        </div>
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
                <th className="px-4 py-3">Phiên bản</th>
                <th className="px-4 py-3">Changelog</th>
                <th className="px-4 py-3">Chữ ký</th>
                <th className="px-4 py-3">Cờ cập nhật</th>
                <th className="px-4 py-3">Ngày phát hành</th>
                {isAdmin && <th className="px-4 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Chưa có bản phát hành nào.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">v{item.version}</div>
                      <div className="text-xs text-slate-500">{item.platform}</div>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                      <div className="line-clamp-2 whitespace-pre-line">
                        {item.changelog || <span className="text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {item.signature ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                          Đã ký
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Chưa ký
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            item.is_published
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {item.is_published ? 'Published' : 'Draft'}
                        </span>
                        {item.force_update && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
                            Force Update
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDate(item.published_at)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                            title="Sửa"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                            title="Xóa"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={page}
          pageSize={pageSize}
          total={total}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      <Drawer
        open={modalOpen}
        title={editing ? `Sửa release v${editing.version}` : 'Phát hành phiên bản mới'}
        subtitle="Cấu hình thông tin bản cập nhật cho Desktop Client"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="inline-flex w-[104px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="release-form"
              disabled={saving}
              className="inline-flex w-[160px] items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo bản phát hành'}
            </button>
          </>
        }
      >
        <form id="release-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Version (SemVer) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                placeholder="Nhập phiên bản SemVer"
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 font-mono text-sm tabular-nums outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Platform <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}
                placeholder="Nhập nền tảng"
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Download URL (.exe / updater bundle) <span className="text-red-500">*</span>
            </label>
            <input
              type="url"
              required
              value={form.download_url}
              onChange={(e) => setForm({ ...form, download_url: e.target.value })}
              placeholder="Nhập đường dẫn tải HTTPS"
              className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Signature (minisign)
            </label>
            <textarea
              rows={3}
              value={form.signature}
              onChange={(e) => setForm({ ...form, signature: e.target.value })}
              placeholder="Dán nội dung chữ ký minisign"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              SHA-256 (tùy chọn)
            </label>
            <input
              type="text"
              value={form.sha256}
              onChange={(e) => setForm({ ...form, sha256: e.target.value })}
              placeholder="Nhập chuỗi hex 64 ký tự"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Changelog</label>
            <textarea
              rows={4}
              value={form.changelog}
              onChange={(e) => setForm({ ...form, changelog: e.target.value })}
              placeholder="Nhập nội dung thay đổi của phiên bản"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.force_update}
                onChange={(e) => setForm({ ...form, force_update: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-red-600"
              />
              Bắt buộc cập nhật
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm({ ...form, is_published: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Xuất bản ngay
            </label>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
