import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type {
  CreateSoftwareRequest,
  InstallerType,
  PaginatedResponse,
  SoftwareAdminDTO,
} from '@it-tool/shared';
import { HelpCircle, Lock, Pencil, Plus, RefreshCw, Search, Tags, Trash2, Upload } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CategoryManagerModal } from '../components/CategoryManagerModal';
import { Drawer } from '../components/Drawer';
import { Pagination } from '../components/Pagination';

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
  icon_url: string;
  is_private_repo: boolean;
  is_auto_install: boolean;
  detect_service_name: string;
  detect_registry_key: string;
  detect_exe_path: string;
  is_enabled: boolean;
}

const DEFAULT_SILENT_ARGS_BY_TYPE: Record<InstallerType, string> = {
  exe: '/S',
  msi: '/qn /norestart',
  bat: '',
  clickonce: '',
  zip: '',
};

const emptyForm: SoftwareFormState = {
  slug: '',
  name: '',
  category: 'utility',
  description: '',
  version: '',
  installer_type: 'exe',
  download_url: '',
  silent_args: DEFAULT_SILENT_ARGS_BY_TYPE.exe,
  sha256: '',
  file_size_mb: '',
  timeout_seconds: '600',
  sort_order: '0',
  icon_url: '',
  is_private_repo: false,
  is_auto_install: false,
  detect_service_name: '',
  detect_registry_key: '',
  detect_exe_path: '',
  is_enabled: true,
};

const DEFAULT_CATEGORIES = ['browser', 'office', 'utility', 'driver', 'security', 'other'];

interface SilentArgsPreset {
  type: InstallerType | 'all';
  engine: string;
  args: string;
  examples: string;
  note: string;
}

const SILENT_ARGS_PRESETS: SilentArgsPreset[] = [
  {
    type: 'msi',
    engine: 'Windows Installer (MSI)',
    args: '/qn /norestart',
    examples: 'Google Chrome Enterprise, 7-Zip MSI, Zoom MSI...',
    note: 'Cài im lặng hoàn toàn, không tự reboot (khuyến nghị).',
  },
  {
    type: 'msi',
    engine: 'Windows Installer (Hiện tiến độ)',
    args: '/qb /norestart',
    examples: 'Các gói .msi muốn cho IT nhìn thanh tiến độ',
    note: 'Chỉ hiện thanh progress cơ bản, không hỏi nút Next.',
  },
  {
    type: 'exe',
    engine: 'NSIS',
    args: '/S',
    examples: '7-Zip, VLC, Notepad++, Zalo...',
    note: 'Chữ S bắt buộc viết hoa.',
  },
  {
    type: 'exe',
    engine: 'Inno Setup (Im lặng hoàn toàn)',
    args: '/VERYSILENT /NORESTART',
    examples: 'VS Code, Git, UniKey, DBeaver...',
    note: 'Không hiện cửa sổ và không tự khởi động lại.',
  },
  {
    type: 'exe',
    engine: 'Inno Setup (Hiện tiến độ)',
    args: '/SILENT /NORESTART',
    examples: 'Các bộ cài Inno Setup cần theo dõi tiến trình',
    note: 'Hiện thanh tiến độ nhỏ nhưng vẫn tự chạy hết.',
  },
  {
    type: 'exe',
    engine: 'InstallShield',
    args: '/s /v"/qn /norestart"',
    examples: 'Driver máy in, phần mềm doanh nghiệp',
    note: 'Cờ chữ s viết thường, chuyển cờ MSI bên trong dấu ngoặc kép.',
  },
  {
    type: 'exe',
    engine: 'WiX / Microsoft Runtime',
    args: '/quiet /norestart',
    examples: '.NET Runtime, Visual C++ Redistributable...',
    note: 'Thường dùng cho các bộ cài chính hãng Microsoft.',
  },
  {
    type: 'clickonce',
    engine: 'Microsoft ClickOnce (.application)',
    args: '',
    examples: 'Ứng dụng nội bộ .NET / HIS (.application)',
    note: 'Chạy qua rundll32 dfshim.dll — không cần Silent Args (để trống).',
  },
  {
    type: 'bat',
    engine: 'Batch Script (.bat)',
    args: '',
    examples: 'Script cài Agent, script cấu hình tự động...',
    note: 'Chạy qua cmd.exe /C — để trống nếu script tự chạy im lặng (tránh dùng lệnh pause).',
  },
];

export function SoftwaresPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [items, setItems] = useState<SoftwareAdminDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SoftwareAdminDTO | null>(null);
  const [form, setForm] = useState<SoftwareFormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showSilentGuide, setShowSilentGuide] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const iconFileInputRef = useRef<HTMLInputElement | null>(null);

  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [defaultCategories, setDefaultCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const loadCategories = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: string[]; defaults?: string[] }>(
        '/admin/softwares/categories'
      );
      if (Array.isArray(res.data) && res.data.length > 0) {
        setCategories(res.data);
      }
      if (Array.isArray(res.defaults) && res.defaults.length > 0) {
        setDefaultCategories(res.defaults);
      }
    } catch {
      // Keep fallback categories if endpoint is unavailable
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const loadSoftwares = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      if (search.trim()) params.set('q', search.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (statusFilter !== 'all') params.set('is_enabled', statusFilter);

      const res = await apiFetch<PaginatedResponse<SoftwareAdminDTO>>(
        `/admin/softwares?${params.toString()}`
      );
      setItems(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(1, res.meta.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách phần mềm.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, categoryFilter, statusFilter]);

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
      icon_url: item.icon_url ?? '',
      is_private_repo: item.is_private_repo,
      is_auto_install: item.is_auto_install,
      detect_service_name: item.detect_service_name ?? '',
      detect_registry_key: item.detect_registry_key ?? '',
      detect_exe_path: item.detect_exe_path ?? '',
      is_enabled: item.is_enabled,
    });
    setFormError(null);
    setModalOpen(true);
  }

  function handleInstallerTypeChange(nextType: InstallerType) {
    setForm((prev) => {
      const currentArgs = prev.silent_args.trim();
      const isDefaultOrPreset =
        currentArgs === '' ||
        currentArgs === DEFAULT_SILENT_ARGS_BY_TYPE[prev.installer_type] ||
        SILENT_ARGS_PRESETS.some((p) => p.args && p.args === currentArgs);
      const shouldAutoFill =
        !editing ||
        nextType === 'bat' ||
        nextType === 'clickonce' ||
        nextType === 'zip' ||
        isDefaultOrPreset;

      return {
        ...prev,
        installer_type: nextType,
        silent_args: shouldAutoFill ? DEFAULT_SILENT_ARGS_BY_TYPE[nextType] : prev.silent_args,
      };
    });
  }

  async function handleIconFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 1024 * 1024) {
      setFormError('File logo quá lớn. Vui lòng chọn ảnh tối đa 1 MB.');
      return;
    }

    setFormError(null);
    setUploadingIcon(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch<{ data: { url: string } }>('/admin/uploads/icon', {
        method: 'POST',
        body: { filename: file.name, data_url: dataUrl },
      });

      setForm((prev) => ({ ...prev, icon_url: res.data.url }));
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Tải ảnh logo thất bại.');
    } finally {
      setUploadingIcon(false);
    }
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
      icon_url: form.icon_url.trim() || null,
      is_private_repo: form.is_private_repo,
      is_auto_install: form.is_auto_install,
      detect_service_name: form.detect_service_name.trim() || null,
      detect_registry_key: form.detect_registry_key.trim() || null,
      detect_exe_path: form.detect_exe_path.trim() || null,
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
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Quản lý Phần mềm</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Cấu hình danh mục, đường dẫn GitHub Releases và cờ cài đặt ngầm
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSoftwares()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:flex-none"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:flex-none"
            >
              <Tags className="h-4 w-4 text-blue-600" />
              Danh mục
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:flex-none"
            >
              <Plus className="h-4 w-4" />
              Thêm phần mềm
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:p-3.5">
        <div className="relative flex-1 sm:min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Tìm theo tên, slug, mô tả..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:gap-3">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 sm:w-auto"
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as 'all' | 'true' | 'false');
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 sm:w-auto"
          >
            <option value="all">Mọi trạng thái</option>
            <option value="true">Đang bật</option>
            <option value="false">Đã tắt</option>
          </select>
        </div>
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
                      <div className="flex items-center gap-2.5">
                        {item.icon_url && (
                          <img
                            src={item.icon_url}
                            alt=""
                            className="h-8 w-8 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-medium text-slate-900">
                            <span>{item.name}</span>
                            {item.is_auto_install && (
                              <span
                                title="Tự kiểm tra & cài/cập nhật ngầm khi mở Client (vd: Agent quản lý tài sản)"
                                className="inline-flex items-center rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-medium text-blue-800"
                              >
                                Auto
                              </span>
                            )}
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
                        </div>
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

      {/* Create/Edit Slide-over Drawer */}
      <Drawer
        open={modalOpen}
        title={editing ? `Sửa phần mềm: ${editing.name}` : 'Thêm phần mềm mới'}
        subtitle={
          editing
            ? 'Cập nhật cấu hình cài đặt ngầm và thông tin bộ cài'
            : 'Điền thông tin bộ cài và cờ cài đặt ngầm'
        }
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
              form="software-form"
              disabled={saving}
              className="inline-flex w-[144px] items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo phần mềm'}
            </button>
          </>
        }
      >
        <form id="software-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tên phần mềm <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Nhập tên phần mềm"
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
                placeholder="Nhập slug định danh"
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Danh mục <span className="text-red-500">*</span>
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCategoryModalOpen(true)}
                    className="text-[11px] font-medium text-blue-600 hover:underline"
                  >
                    + Quản lý danh mục
                  </button>
                )}
              </div>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
              >
                {Array.from(
                  new Set(form.category ? [...categories, form.category] : categories)
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Phiên bản <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.version}
                  onChange={(e) => setForm({ ...form, version: e.target.value })}
                  placeholder="Nhập phiên bản"
                  className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm tabular-nums outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Loại bộ cài <span className="text-red-500">*</span>
                </label>
                <select
                  value={form.installer_type}
                  onChange={(e) => handleInstallerTypeChange(e.target.value as InstallerType)}
                  className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
                >
                  <option value="exe">EXE</option>
                  <option value="msi">MSI</option>
                  <option value="clickonce">ClickOnce (.application)</option>
                  <option value="bat">Batch Script (.bat)</option>
                  <option value="zip">ZIP</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Download URL (HTTPS) <span className="text-red-500">*</span>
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
              Icon / Logo (tùy chọn)
            </label>
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                {form.icon_url.trim().startsWith('https://') ||
                form.icon_url.trim().startsWith('http://localhost:') ||
                form.icon_url.trim().startsWith('http://127.0.0.1:') ? (
                  <img
                    src={form.icon_url.trim()}
                    alt="Preview"
                    className="h-8 w-8 object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <span className="text-[10px] text-slate-400">Logo</span>
                )}
              </div>
              <input
                type="url"
                value={form.icon_url}
                onChange={(e) => setForm({ ...form, icon_url: e.target.value })}
                placeholder="Dán link HTTPS hoặc bấm Tải ảnh →"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
              <input
                ref={iconFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
                onChange={(e) => void handleIconFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingIcon}
                onClick={() => iconFileInputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploadingIcon ? 'Đang tải...' : 'Tải ảnh'}
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Hỗ trợ tải file PNG, JPG, WebP, GIF, ICO (tối đa 1 MB) hoặc dán link ảnh HTTPS trực tiếp.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  Silent Args (cờ cài đặt ngầm)
                </label>
                <button
                  type="button"
                  onClick={() => setShowSilentGuide((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  {showSilentGuide ? 'Ẩn gợi ý' : 'Gợi ý chọn nhanh'}
                </button>
              </div>
              <input
                type="text"
                value={form.silent_args}
                onChange={(e) => setForm({ ...form, silent_args: e.target.value })}
                placeholder="Nhập cờ cài đặt ngầm"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {form.installer_type === 'clickonce' ? (
                  <span className="text-[11px] text-slate-500">
                    ClickOnce (.application) tự mở qua Windows Deployment Host, không cần cờ cài đặt ngầm.
                  </span>
                ) : form.installer_type === 'bat' ? (
                  <span className="text-[11px] text-slate-500">
                    Script .bat chạy qua cmd.exe /C — không bắt buộc điền Silent Args (để trống nếu script tự chạy im lặng bên trong).
                  </span>
                ) : (
                  <>
                    {SILENT_ARGS_PRESETS.filter(
                      (p) => (p.type === form.installer_type || p.type === 'all') && p.args
                    ).map((preset) => {
                      const active = form.silent_args.trim() === preset.args;
                      return (
                        <button
                          key={`${preset.engine}-${preset.args}`}
                          type="button"
                          onClick={() => setForm({ ...form, silent_args: preset.args })}
                          title={`${preset.engine}: ${preset.note}`}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                            active
                              ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700'
                          }`}
                        >
                          {preset.args}
                        </button>
                      );
                    })}
                    {form.silent_args && (
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, silent_args: '' })}
                        className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100"
                      >
                        Xóa
                      </button>
                    )}
                  </>
                )}
              </div>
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
                placeholder="Nhập thời gian chờ"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          {showSilentGuide && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  Gợi ý cờ cài đặt ngầm
                </span>
                <span className="text-[11px] text-slate-500">
                  Nhấn chọn để áp dụng
                </span>
              </div>
              <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                {SILENT_ARGS_PRESETS.map((preset) => (
                  <div
                    key={`guide-${preset.engine}`}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-800">
                          {preset.engine}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-slate-500">
                          {preset.type}
                        </span>
                      </div>
                      {preset.args && (
                        <code className="mt-1 inline-block rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] text-blue-700">
                          {preset.args}
                        </code>
                      )}
                      <p className="mt-1 text-[11px] leading-snug text-slate-500">
                        {preset.note}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          ...form,
                          installer_type:
                            preset.type === 'all' ? form.installer_type : preset.type,
                          silent_args: preset.args,
                        });
                      }}
                      className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700 transition hover:bg-blue-100"
                    >
                      Chọn
                    </button>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-snug text-slate-500">
                Kiểm tra cờ của file cài đặt bất kỳ bằng PowerShell với tham số{' '}
                <code className="rounded bg-white px-1 font-mono text-slate-700">/?</code> hoặc{' '}
                <code className="rounded bg-white px-1 font-mono text-slate-700">--help</code>.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                SHA-256 (tùy chọn)
              </label>
              <input
                type="text"
                value={form.sha256}
                onChange={(e) => setForm({ ...form, sha256: e.target.value })}
                placeholder="Nhập chuỗi hex 64 ký tự"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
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
                placeholder="Nhập dung lượng"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Mô tả ngắn</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Nhập mô tả ngắn cho phần mềm"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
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
              Hiển thị trong danh sách Client
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.is_auto_install}
                onChange={(e) => setForm({ ...form, is_auto_install: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Tự cài &amp; cập nhật ngầm khi mở Tool (Agent — vẫn chạy kể cả khi ẩn)
            </label>
          </div>

          {form.is_auto_install && (
            <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5">
              <div className="text-xs font-semibold text-blue-900">
                Quy tắc nhận diện Agent đã cài trên máy (để tránh cài đè &amp; tự update khi có bản mới)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Uninstall Registry Key / DisplayName
                  </label>
                  <input
                    type="text"
                    value={form.detect_registry_key}
                    onChange={(e) => setForm({ ...form, detect_registry_key: e.target.value })}
                    placeholder="GLPI Agent"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Tên Windows Service
                  </label>
                  <input
                    type="text"
                    value={form.detect_service_name}
                    onChange={(e) => setForm({ ...form, detect_service_name: e.target.value })}
                    placeholder="GLPI-Agent"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Đường dẫn file .exe (tùy chọn, dùng kiểm tra tồn tại &amp; FileVersion)
                </label>
                <input
                  type="text"
                  value={form.detect_exe_path}
                  onChange={(e) => setForm({ ...form, detect_exe_path: e.target.value })}
                  placeholder="C:\Program Files\GLPI-Agent\glpi-agent.bat"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}
        </form>
      </Drawer>

      <CategoryManagerModal
        open={categoryModalOpen}
        categories={categories}
        defaults={defaultCategories}
        onClose={() => setCategoryModalOpen(false)}
        onSaved={(nextCategories, renamedAny) => {
          setCategories(nextCategories);
          if (categoryFilter && !nextCategories.includes(categoryFilter)) {
            setCategoryFilter('');
          }
          if (renamedAny) {
            void loadSoftwares();
          }
        }}
      />
    </div>
  );
}
