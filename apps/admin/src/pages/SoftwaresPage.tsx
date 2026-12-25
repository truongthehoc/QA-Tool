import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  CreateSoftwareRequest,
  InstallerType,
  PaginatedResponse,
  SoftwareAdminDTO,
} from '@it-tool/shared';
import { Lock, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../components/Modal';

interface SoftwareFormState {
  slug: string;
  name: string;
  category: string;
  description: string;
  version: string;
  installer_type: InstallerType;
  download_url: string;
  silent_args: string;
  sha256: string;
  file_size_mb: string;
  timeout_seconds: string;
  sort_order: string;
  is_private_repo: boolean;
  is_enabled: boolean;
}

const emptyForm: SoftwareFormState = {
  slug: '',
  name: '',
  category: 'utility',
  description: '',
  version: '',
  installer_type: 'exe',
  download_url: '',
  silent_args: '',
  sha256: '',
  file_size_mb: '',
  timeout_seconds: '600',
  sort_order: '0',
  is_private_repo: false,
  is_enabled: true,
};

const CATEGORIES = ['browser', 'office', 'utility', 'driver', 'security', 'other'];

export function SoftwaresPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [items, setItems] = useState<SoftwareAdminDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SoftwareAdminDTO | null>(null);
  const [form, setForm] = useState<SoftwareFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadSoftwares = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (search.trim()) params.set('q', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (statusFilter !== 'all') params.set('is_enabled', statusFilter);

      const res = await apiFetch<PaginatedResponse<SoftwareAdminDTO>>(
        `/admin/softwares?${params.toString()}`
      );
      setItems(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách phần mềm.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSoftwares();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadSoftwares]);

  function openCreateModal() {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: SoftwareAdminDTO) {
    setEditing(item);
    setForm({
      slug: item.slug,
      name: item.name,
      category: item.category,
      description: item.description ?? '',
      version: item.version,
      installer_type: item.installer_type,
      download_url: item.download_url,
      silent_args: item.silent_args,
      sha256: item.sha256 ?? '',
      file_size_mb: item.file_size_mb !== null ? String(item.file_size_mb) : '',
      timeout_seconds: String(item.timeout_seconds),
      sort_order: String(item.sort_order),
      is_private_repo: item.is_private_repo,
      is_enabled: item.is_enabled,
    });
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const payload: CreateSoftwareRequest = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      description: form.description.trim() || null,
      version: form.version.trim(),
      installer_type: form.installer_type,
      download_url: form.download_url.trim(),
      silent_args: form.silent_args.trim(),
      sha256: form.sha256.trim() ? form.sha256.trim().toLowerCase() : null,
      file_size_mb: form.file_size_mb.trim() ? Number(form.file_size_mb) : null,
      timeout_seconds: Number(form.timeout_seconds) || 600,
      sort_order: Number(form.sort_order) || 0,
      is_private_repo: form.is_private_repo,
      is_enabled: form.is_enabled,
    };

    try {
      if (editing) {
        await apiFetch(`/admin/softwares/${editing.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiFetch('/admin/softwares', {
          method: 'POST',
          body: payload,
        });
      }
      setModalOpen(false);
      await loadSoftwares();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lưu thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(item: SoftwareAdminDTO) {
    try {
      await apiFetch(`/admin/softwares/${item.id}`, {
        method: 'PATCH',
        body: { is_enabled: !item.is_enabled },
      });
      await loadSoftwares();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái.');
    }
  }

  async function handleDelete(item: SoftwareAdminDTO) {
    if (!window.confirm(`Xóa phần mềm "${item.name}"?`)) return;
    try {
      await apiFetch(`/admin/softwares/${item.id}`, { method: 'DELETE' });
      await loadSoftwares();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xóa phần mềm.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Quản lý Phần mềm</h1>
          <p className="text-sm text-slate-500">
            Cấu hình danh mục, đường dẫn GitHub Releases và cờ cài đặt ngầm
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSoftwares()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Thêm phần mềm
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, slug, mô tả..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">Tất cả danh mục</option>
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'true' | 'false')}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="all">Mọi trạng thái</option>
          <option value="true">Đang bật</option>
          <option value="false">Đã tắt</option>
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Phần mềm</th>
                <th className="px-4 py-3">Danh mục</th>
                <th className="px-4 py-3">Loại</th>
                <th className="px-4 py-3">Silent Args</th>
                <th className="px-4 py-3">Timeout</th>
                <th className="px-4 py-3">Trạng thái</th>
                {isAdmin && <th className="px-4 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Đang tải dữ liệu...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Chưa có phần mềm nào phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-medium text-slate-900">
                        <span>{item.name}</span>
                        {item.is_private_repo && (
                          <span
                            title="Repo GitHub Private (tải qua redirect API)"
                            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800"
                          >
                            <Lock className="h-3 w-3" />
                            Private
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.slug} · v{item.version}
                        {item.sha256 ? ' · SHA-256' : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {item.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 uppercase text-xs font-semibold text-slate-600">
                      {item.installer_type}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {item.silent_args || <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{item.timeout_seconds}s</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => void handleToggleEnabled(item)}
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                          item.is_enabled
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        } disabled:cursor-default`}
                      >
                        {item.is_enabled ? 'Đang bật' : 'Đã tắt'}
                      </button>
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
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Sửa phần mềm: ${editing.name}` : 'Thêm phần mềm mới'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tên phần mềm *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Google Chrome Enterprise"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Slug (duy nhất) *</label>
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="google-chrome"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Danh mục *</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Phiên bản *</label>
                <input
                  type="text"
                  required
                  value={form.version}
                  onChange={(e) => setForm({ ...form, version: e.target.value })}
                  placeholder="131.0.0"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Loại bộ cài *</label>
                <select
                  value={form.installer_type}
                  onChange={(e) =>
                    setForm({ ...form, installer_type: e.target.value as InstallerType })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                >
                  <option value="exe">EXE</option>
                  <option value="msi">MSI</option>
                  <option value="zip">ZIP</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Download URL (HTTPS) *
            </label>
            <input
              type="url"
              required
              value={form.download_url}
              onChange={(e) => setForm({ ...form, download_url: e.target.value })}
              placeholder="https://github.com/<org>/<assets-repo>/releases/download/v1.0/setup.exe"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Silent Args (cờ cài đặt ngầm)
              </label>
              <input
                type="text"
                value={form.silent_args}
                onChange={(e) => setForm({ ...form, silent_args: e.target.value })}
                placeholder="/qn /norestart hoặc /VERYSILENT /NORESTART"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Timeout (giây)
              </label>
              <input
                type="number"
                min={30}
                max={7200}
                value={form.timeout_seconds}
                onChange={(e) => setForm({ ...form, timeout_seconds: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                SHA-256 (tùy chọn, 64 ký tự hex)
              </label>
              <input
                type="text"
                value={form.sha256}
                onChange={(e) => setForm({ ...form, sha256: e.target.value })}
                placeholder="e3b0c442..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Dung lượng (MB)
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={form.file_size_mb}
                onChange={(e) => setForm({ ...form, file_size_mb: e.target.value })}
                placeholder="120.5"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Mô tả ngắn</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_private_repo}
                onChange={(e) => setForm({ ...form, is_private_repo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Repo GitHub Private (tải qua redirect API)
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_enabled}
                onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Bật hiển thị cho Client
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo phần mềm'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
