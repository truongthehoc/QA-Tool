import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  CreateSoftwareBundleRequest,
  OfflineManifestDTO,
  PaginatedResponse,
  SoftwareAdminDTO,
  SoftwareBundleAdminDTO,
} from '@it-tool/shared';
import { Download, Layers, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Modal } from '../components/Modal';

interface BundleFormState {
  slug: string;
  name: string;
  description: string;
  sort_order: string;
  is_enabled: boolean;
  software_ids: number[];
}

const emptyForm: BundleFormState = {
  slug: '',
  name: '',
  description: '',
  sort_order: '0',
  is_enabled: true,
  software_ids: [],
};

export function BundlesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [bundles, setBundles] = useState<SoftwareBundleAdminDTO[]>([]);
  const [allSoftwares, setAllSoftwares] = useState<SoftwareAdminDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SoftwareBundleAdminDTO | null>(null);
  const [form, setForm] = useState<BundleFormState>(emptyForm);
  const [softwareQuery, setSoftwareQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (search.trim()) params.set('q', search.trim());

      const [bundlesRes, softwaresRes] = await Promise.all([
        apiFetch<PaginatedResponse<SoftwareBundleAdminDTO>>(`/admin/bundles?${params.toString()}`),
        apiFetch<PaginatedResponse<SoftwareAdminDTO>>('/admin/softwares?limit=100'),
      ]);

      setBundles(bundlesRes.data);
      setAllSoftwares(softwaresRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách gói cài đặt.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filteredSoftwares = useMemo(() => {
    const q = softwareQuery.trim().toLowerCase();
    if (!q) return allSoftwares;
    return allSoftwares.filter(
      (sw) =>
        sw.name.toLowerCase().includes(q) ||
        sw.slug.toLowerCase().includes(q) ||
        sw.category.toLowerCase().includes(q)
    );
  }, [allSoftwares, softwareQuery]);

  function openCreateModal() {
    setEditing(null);
    setForm(emptyForm);
    setSoftwareQuery('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(bundle: SoftwareBundleAdminDTO) {
    setEditing(bundle);
    setForm({
      slug: bundle.slug,
      name: bundle.name,
      description: bundle.description ?? '',
      sort_order: String(bundle.sort_order),
      is_enabled: bundle.is_enabled,
      software_ids: bundle.softwares.map((sw) => sw.id),
    });
    setSoftwareQuery('');
    setFormError(null);
    setModalOpen(true);
  }

  function toggleSoftware(id: number) {
    setForm((prev) => ({
      ...prev,
      software_ids: prev.software_ids.includes(id)
        ? prev.software_ids.filter((item) => item !== id)
        : [...prev.software_ids, id],
    }));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const payload: CreateSoftwareBundleRequest = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      description: form.description.trim() || null,
      sort_order: Number(form.sort_order) || 0,
      is_enabled: form.is_enabled,
      software_ids: form.software_ids,
    };

    try {
      if (editing) {
        await apiFetch(`/admin/bundles/${editing.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiFetch('/admin/bundles', {
          method: 'POST',
          body: payload,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lưu gói cài đặt thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(bundle: SoftwareBundleAdminDTO) {
    try {
      await apiFetch(`/admin/bundles/${bundle.id}`, {
        method: 'PATCH',
        body: { is_enabled: !bundle.is_enabled },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái gói.');
    }
  }

  async function handleDelete(bundle: SoftwareBundleAdminDTO) {
    if (!window.confirm(`Xóa gói cài đặt "${bundle.name}"? (Không xóa phần mềm bên trong)`)) return;
    try {
      await apiFetch(`/admin/bundles/${bundle.id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xóa gói cài đặt.');
    }
  }

  async function handleExportManifest() {
    setError(null);
    try {
      const manifest = await apiFetch<OfflineManifestDTO>('/offline-manifest', {
        skipAuth: true,
      });
      const blob = new Blob([JSON.stringify(manifest, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'manifest.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xuất manifest.json.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Gói cài đặt phần mềm</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Gom nhiều phần mềm thành gói — khi end-user chọn gói sẽ mặc định cài tất cả phần mềm trong gói
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportManifest()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:flex-none sm:text-sm"
            title="Tải file manifest.json dùng cho bản Offline"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>Export Manifest</span>
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Làm mới</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              Tạo gói cài
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm gói theo tên, slug, mô tả..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          Đang tải danh sách gói cài đặt...
        </div>
      ) : bundles.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          Chưa có gói cài đặt nào. Nhấn &quot;Tạo gói cài&quot; để gom các phần mềm thường dùng.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {bundles.map((bundle) => (
            <div
              key={bundle.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                      <Layers className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-slate-900">{bundle.name}</h2>
                      <p className="text-xs text-slate-500">
                        {bundle.slug} · {bundle.softwares.length} phần mềm
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => void handleToggleEnabled(bundle)}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                      bundle.is_enabled
                        ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                    } disabled:cursor-default`}
                  >
                    {bundle.is_enabled ? 'Đang bật' : 'Đã tắt'}
                  </button>
                </div>

                {bundle.description && (
                  <p className="mt-3 text-sm text-slate-600">{bundle.description}</p>
                )}

                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {bundle.softwares.length === 0 ? (
                    <span className="text-xs italic text-slate-400">Chưa có phần mềm nào trong gói</span>
                  ) : (
                    bundle.softwares.map((sw) => (
                      <span
                        key={sw.id}
                        className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                          sw.is_enabled
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-slate-100 text-slate-400 line-through'
                        }`}
                      >
                        {sw.name}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {isAdmin && (
                <div className="mt-4 flex items-center justify-end gap-1 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => openEditModal(bundle)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-600"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa gói
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(bundle)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? `Sửa gói: ${editing.name}` : 'Tạo gói cài đặt mới'}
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
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên gói <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Gói Văn phòng cơ bản"
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Slug (duy nhất) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="goi-van-phong"
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-medium text-slate-700">Mô tả</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Trình duyệt, gõ tiếng Việt, giải nén, đọc PDF..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Thứ tự</label>
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm({ ...form, sort_order: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Chọn phần mềm trong gói ({form.software_ids.length} đã chọn)
              </label>
              {form.software_ids.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, software_ids: [] })}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Bỏ chọn tất cả
                </button>
              )}
            </div>

            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={softwareQuery}
                onChange={(e) => setSoftwareQuery(e.target.value)}
                placeholder="Lọc phần mềm..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-500"
              />
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {filteredSoftwares.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-400">
                  Không có phần mềm phù hợp
                </div>
              ) : (
                filteredSoftwares.map((sw) => {
                  const checked = form.software_ids.includes(sw.id);
                  return (
                    <label
                      key={sw.id}
                      className={`flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm transition ${
                        checked ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSoftware(sw.id)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        <span className="font-medium">{sw.name}</span>
                        <span className="text-xs text-slate-500">v{sw.version}</span>
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                        {sw.category}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.is_enabled}
              onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            Bật hiển thị gói này trên Desktop Client
          </label>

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
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo gói cài'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
