import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import type { LandingScreenshotItem } from '@it-tool/shared';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Headphones,
  Heart,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { DonateSettingsSection } from '../components/DonateSettingsSection';
import { SupportContactSettingsSection } from '../components/SupportContactSettingsSection';

export function SiteSettingsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [activeTab, setActiveTab] = useState<'screenshots' | 'donate' | 'contact'>('screenshots');
  const [items, setItems] = useState<LandingScreenshotItem[]>([]);
  const [defaults, setDefaults] = useState<LandingScreenshotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadScreenshots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        data: LandingScreenshotItem[];
        defaults: LandingScreenshotItem[];
      }>('/admin/site/screenshots');
      setItems(res.data);
      setDefaults(res.defaults);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách hình ảnh.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadScreenshots();
  }, [loadScreenshots]);

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-amber-600" />
        <h1 className="text-base font-semibold text-amber-900">Không có quyền truy cập</h1>
        <p className="mt-1 text-sm text-amber-700">
          Chỉ tài khoản <strong>Admin</strong> mới có quyền chỉnh sửa hình ảnh trang chủ.
        </p>
      </div>
    );
  }

  const updateItem = (idx: number, patch: Partial<LandingScreenshotItem>) => {
    setItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const moveItem = (idx: number, delta: -1 | 1) => {
    setItems((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addItem = () => {
    if (items.length >= 10) {
      setError('Tối đa 10 hình ảnh minh họa trên trang chủ.');
      return;
    }
    const id = `screen-${Date.now()}`;
    setItems((prev) => [
      ...prev,
      { id, label: 'Giao diện mới', src: '', caption: '' },
    ]);
  };

  const handleUpload = async (idx: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      setError('File ảnh quá lớn. Vui lòng chọn ảnh tối đa 3 MB.');
      return;
    }

    setError(null);
    setUploadingIdx(idx);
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

      updateItem(idx, { src: res.data.url });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Tải ảnh thất bại.');
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);

    const invalid = items.find((i) => !i.label.trim() || !i.src.trim());
    if (invalid) {
      setError('Mỗi hình ảnh cần có đầy đủ Tiêu đề và Đường dẫn / File ảnh.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/admin/site/screenshots', {
        method: 'PUT',
        body: {
          items: items.map((i) => ({
            id: i.id,
            label: i.label.trim(),
            src: i.src.trim(),
            caption: i.caption.trim(),
          })),
        },
      });
      setNotice('Đã lưu hình ảnh trang chủ! Làm mới trang chủ để xem thay đổi.');
      window.setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lưu hình ảnh thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (!window.confirm('Khôi phục lại 3 hình ảnh minh họa mặc định? (Cần bấm Lưu để áp dụng)')) {
      return;
    }
    setItems(defaults);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Tabs */}
      <div className="flex w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 sm:inline-flex sm:w-auto">
        <button
          type="button"
          onClick={() => setActiveTab('screenshots')}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:text-sm ${
            activeTab === 'screenshots'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          Hình ảnh trang chủ
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('donate')}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 sm:text-sm ${
            activeTab === 'donate'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Heart className="h-4 w-4" />
          Donate &amp; QR Ngân hàng
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('contact')}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 sm:text-sm ${
            activeTab === 'contact'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Headphones className="h-4 w-4" />
          Liên hệ hỗ trợ
        </button>
      </div>

      {activeTab === 'donate' ? (
        <DonateSettingsSection />
      ) : activeTab === 'contact' ? (
        <SupportContactSettingsSection />
      ) : (
        <>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">
            Hình ảnh trang chủ (Landing Page)
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Cập nhật, sắp xếp hoặc tải ảnh giao diện thật hiển thị ở mục &quot;Xem trước giao diện&quot; ({items.length}/10 ảnh)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:text-sm"
          >
            <ExternalLink className="h-4 w-4" />
            Xem trang chủ
          </a>
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={loading || defaults.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:text-sm"
          >
            <RotateCcw className="h-4 w-4" />
            Mặc định
          </button>
          <button
            type="button"
            onClick={addItem}
            disabled={items.length >= 10}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Thêm ảnh
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loading}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 sm:flex-none"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Đang tải danh sách hình ảnh...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Chưa có hình ảnh nào. Nhấn &quot;Thêm ảnh&quot; hoặc &quot;Mặc định&quot; rồi bấm Lưu.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:grid-cols-12"
            >
              {/* Preview */}
              <div className="lg:col-span-4">
                <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {item.src.trim() ? (
                    <img
                      src={item.src.trim()}
                      alt={item.label}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-400">
                      <ImageIcon className="h-7 w-7" />
                      <span className="text-xs">Chưa có ảnh</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Fields */}
              <div className="flex flex-col justify-between gap-3 lg:col-span-8">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Tiêu đề tab <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => updateItem(idx, { label: e.target.value })}
                      placeholder="vd: Chế độ Đơn giản"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Link ảnh / Tải file (tối đa 3 MB) <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={item.src}
                        onChange={(e) => updateItem(idx, { src: e.target.value })}
                        placeholder="https://... hoặc /screenshots/..."
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono outline-none focus:border-blue-500"
                      />
                      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingIdx === idx ? 'Đang tải...' : 'Tải ảnh'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          disabled={uploadingIdx !== null}
                          onChange={(e) => void handleUpload(idx, e)}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Mô tả ngắn bên dưới ảnh
                  </label>
                  <input
                    type="text"
                    value={item.caption}
                    onChange={(e) => updateItem(idx, { caption: e.target.value })}
                    placeholder="Giải thích ngắn gọn tính năng trong ảnh..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="text-xs text-slate-400">Vị trí #{idx + 1}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      aria-label="Đưa ảnh lên"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-35"
                      title="Đưa lên"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      aria-label="Đưa ảnh xuống"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-35"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
        </>
      )}
    </div>
  );
}
