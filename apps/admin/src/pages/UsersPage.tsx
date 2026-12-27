import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type {
  CreateUserRequest,
  PaginatedResponse,
  UpdateUserRequest,
  UserDTO,
  UserRole,
} from '@it-tool/shared';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Drawer } from '../components/Drawer';
import { Pagination } from '../components/Pagination';

interface UserFormState {
  username: string;
  email: string;
  password: string;
  role: UserRole;
  is_active: boolean;
}

const emptyForm: UserFormState = {
  username: '',
  email: '',
  password: '',
  role: 'operator',
  is_active: true,
};

function formatDate(iso: string | null): string {
  if (!iso) return 'Chưa đăng nhập';
  return new Date(iso).toLocaleString('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin';

  const [items, setItems] = useState<UserDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<UserDTO | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(pageSize),
      });
      if (search.trim()) params.set('q', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter !== 'all') params.set('is_active', statusFilter);

      const res = await apiFetch<PaginatedResponse<UserDTO>>(`/admin/users?${params.toString()}`);
      setItems(res.data);
      setTotal(res.meta.total);
      setTotalPages(Math.max(1, res.meta.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách người dùng.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, page, pageSize, search, roleFilter, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-amber-600" />
        <h1 className="text-base font-semibold text-amber-900">Không có quyền truy cập</h1>
        <p className="mt-1 text-sm text-amber-700">
          Chỉ tài khoản <strong>Admin</strong> mới có quyền thêm, sửa hoặc xóa người dùng.
        </p>
      </div>
    );
  }

  function openCreateDrawer() {
    setEditing(null);
    setForm(emptyForm);
    setShowPassword(false);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(item: UserDTO) {
    setEditing(item);
    setForm({
      username: item.username,
      email: item.email ?? '',
      password: '',
      role: item.role,
      is_active: item.is_active,
    });
    setShowPassword(false);
    setFormError(null);
    setDrawerOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      if (editing) {
        const payload: UpdateUserRequest = {
          username: form.username.trim(),
          email: form.email.trim() || null,
          role: form.role,
          is_active: form.is_active,
        };
        if (form.password.trim()) {
          payload.password = form.password;
        }
        await apiFetch(`/admin/users/${editing.id}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        const payload: CreateUserRequest = {
          username: form.username.trim(),
          email: form.email.trim() || null,
          password: form.password,
          role: form.role,
          is_active: form.is_active,
        };
        await apiFetch('/admin/users', {
          method: 'POST',
          body: payload,
        });
      }
      setDrawerOpen(false);
      await loadUsers();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lưu người dùng thất bại.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(item: UserDTO) {
    if (item.id === currentUser?.id) return;
    try {
      await apiFetch(`/admin/users/${item.id}`, {
        method: 'PATCH',
        body: { is_active: !item.is_active },
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái tài khoản.');
    }
  }

  async function handleDelete(item: UserDTO) {
    if (item.id === currentUser?.id) return;
    if (!window.confirm(`Xóa tài khoản "${item.username}"? Thao tác này không thể hoàn tác.`)) return;
    try {
      await apiFetch(`/admin/users/${item.id}`, { method: 'DELETE' });
      await loadUsers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xóa người dùng.');
    }
  }

  const editingSelf = editing !== null && editing.id === currentUser?.id;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">Quản lý người dùng</h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Thêm, sửa, khóa hoặc xóa tài khoản quản trị hệ thống ({total} tài khoản)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:flex-none"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={openCreateDrawer}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm người dùng</span>
          </button>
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
            placeholder="Tìm theo username hoặc email..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:gap-3">
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value as '' | UserRole);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 sm:w-auto"
          >
            <option value="">Mọi vai trò</option>
            <option value="admin">Admin</option>
            <option value="operator">Operator</option>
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
            <option value="true">Đang hoạt động</option>
            <option value="false">Đã khóa</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* List Container */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            Đang tải danh sách người dùng...
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-slate-500">
            <Users className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            Không tìm thấy tài khoản nào phù hợp bộ lọc.
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="divide-y divide-slate-100 md:hidden">
              {items.map((item) => {
                const isSelf = item.id === currentUser?.id;
                return (
                  <div key={item.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-slate-900">
                            {item.username}
                          </span>
                          {isSelf && (
                            <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                              Bạn
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-slate-500">
                          {item.email || 'Chưa có email'}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void handleToggleActive(item)}
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                          item.is_active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        } disabled:opacity-75`}
                      >
                        {item.is_active ? 'Hoạt động' : 'Đã khóa'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                          item.role === 'admin'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {item.role === 'admin' ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                        {item.role === 'admin' ? 'Admin' : 'Operator'}
                      </span>
                      <span>·</span>
                      <span>Đăng nhập: {formatDate(item.last_login_at)}</span>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditDrawer(item)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 active:bg-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => void handleDelete(item)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-medium text-red-700 active:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Tài khoản</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Đăng nhập gần nhất</th>
                    <th className="px-4 py-3">Ngày tạo</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => {
                    const isSelf = item.id === currentUser?.id;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 font-medium text-slate-900">
                            <span>{item.username}</span>
                            {isSelf && (
                              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                Bạn
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.email || <span className="italic text-slate-400">Chưa có email</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                              item.role === 'admin'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.role === 'admin' ? (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                            {item.role === 'admin' ? 'Admin' : 'Operator'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() => void handleToggleActive(item)}
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                              item.is_active
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                            } disabled:cursor-default disabled:opacity-80`}
                            title={isSelf ? 'Không thể tự khóa tài khoản đang đăng nhập' : 'Nhấn để bật/khóa'}
                          >
                            {item.is_active ? 'Hoạt động' : 'Đã khóa'}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                          {formatDate(item.last_login_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                          {formatDate(item.created_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditDrawer(item)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                              title="Sửa tài khoản"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => void handleDelete(item)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-35"
                              title={isSelf ? 'Không thể tự xóa tài khoản đang đăng nhập' : 'Xóa tài khoản'}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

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

      {/* Add / Edit Drawer */}
      <Drawer
        open={drawerOpen}
        title={editing ? `Sửa tài khoản: ${editing.username}` : 'Thêm người dùng mới'}
        subtitle={
          editing
            ? 'Cập nhật thông tin, vai trò hoặc đặt lại mật khẩu'
            : 'Tạo tài khoản Admin hoặc Operator mới'
        }
        onClose={() => setDrawerOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:flex-none sm:w-[104px]"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="user-form"
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60 sm:flex-none sm:w-[160px]"
            >
              {saving ? 'Đang lưu...' : editing ? 'Lưu thay đổi' : 'Tạo tài khoản'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Tên đăng nhập (username) <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoComplete="off"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              placeholder="vd: it_support01"
              className="w-full rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2.5 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Email (tùy chọn)
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="vd: it@company.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Mật khẩu {!editing && <span className="text-red-500">*</span>}
              {editing && (
                <span className="ml-1 font-normal text-slate-400">(để trống nếu giữ nguyên)</span>
              )}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!editing}
                minLength={6}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editing ? 'Nhập mật khẩu mới nếu muốn đổi' : 'Tối thiểu 6 ký tự'}
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-3 pr-10 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vai trò <span className="text-red-500">*</span>
            </label>
            <select
              value={form.role}
              disabled={editingSelf}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="operator">Operator (chỉ xem & tra cứu logs)</option>
              <option value="admin">Admin (toàn quyền quản trị)</option>
            </select>
            {editingSelf && (
              <p className="mt-1 text-xs text-slate-400">
                Bạn không thể tự thay đổi vai trò của chính mình.
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.is_active}
              disabled={editingSelf}
              onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>Kích hoạt tài khoản (cho phép đăng nhập)</span>
          </label>
        </form>
      </Drawer>
    </div>
  );
}
