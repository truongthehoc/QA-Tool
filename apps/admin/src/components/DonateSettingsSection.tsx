import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import type { DonateConfigDTO, DonateQrItem } from '@it-tool/shared';
import {
  ArrowDown,
  ArrowUp,
  Heart,
  Plus,
  QrCode,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';

export function DonateSettingsSection() {
  const [title, setTitle] = useState('Ủng hộ tác giả QA AIO Tool');
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<DonateQrItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDonate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: DonateConfigDTO }>('/admin/site/donate');
      setTitle(res.data.title);
      setMessage(res.data.message);
      setItems(Array.isArray(res.data.items) ? res.data.items : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải cấu hình Donate.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDonate();
  }, [loadDonate]);

  const updateItem = (idx: number, patch: Partial<DonateQrItem>) => {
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
      setError('Tối đa 10 mã QR ngân hàng / ví.');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        id: `qr-${Date.now()}`,
        bank_name: '',
        account_name: '',
        account_number: '',
        qr_url: '',
        note: '',
      },
    ]);
  };

  const handleUploadQr = async (idx: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      setError('File ảnh QR quá lớn. Vui lòng chọn ảnh tối đa 3 MB.');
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

      updateItem(idx, { qr_url: res.data.url });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Tải ảnh QR thất bại.');
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);

    if (!title.trim() || !message.trim()) {
      setError('Vui lòng nhập đầy đủ Tiêu đề và Thông điệp cảm ơn.');
      return;
    }

    const invalid = items.find(
      (i) =>
        !i.bank_name.trim() ||
        !i.account_name.trim() ||
        !i.account_number.trim() ||
        !i.qr_url.trim()
    );
    if (invalid) {
      setError(
        'Mỗi mã QR cần nhập đủ Tên ngân hàng, Chủ tài khoản, Số tài khoản và Đường dẫn / File ảnh QR.'
      );
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/admin/site/donate', {
        method: 'PUT',
        body: {
          title: title.trim(),
          message: message.trim(),
          items: items.map((i) => ({
            id: i.id,
            bank_name: i.bank_name.trim(),
            account_name: i.account_name.trim(),
            account_number: i.account_number.trim(),
            qr_url: i.qr_url.trim(),
            note: (i.note ?? '').trim(),
          })),
        },
      });
      setNotice('Đã lưu thông tin Donate! Desktop Client sẽ tự hiển thị dữ liệu mới.');
      window.setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lưu cấu hình Donate thất bại.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải cấu hình Donate...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/50 p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
            <Heart className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Cấu hình trang Donate trên Desktop Tool
            </h2>
            <p className="text-xs text-slate-600">
              Chỉnh thông điệp cảm ơn và quản lý nhiều mã QR ngân hàng / ví điện tử ({items.length}/10 mã).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addItem}
            disabled={items.length >= 10}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 sm:text-sm"
          >
            <Plus className="h-4 w-4" />
            Thêm mã QR
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Đang lưu...' : 'Lưu Donate'}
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

      {/* Message form */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Tiêu đề trang Donate</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Ủng hộ tác giả QA AIO Tool"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Thông điệp gửi người dùng
          </label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            maxLength={1500}
            placeholder="Lời cảm ơn hoặc thông điệp ủng hộ..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>
      </div>

      {/* Bank QR items */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <QrCode className="mx-auto mb-2 h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-700">Chưa có mã QR ngân hàng nào</p>
          <p className="mt-1 text-xs text-slate-500">
            Bấm &quot;Thêm mã QR&quot; để thêm VietQR, MB, Vietcombank, MoMo, ZaloPay...
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[160px_1fr]"
            >
              <div className="flex flex-col items-center gap-2">
                <div className="flex aspect-square w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {item.qr_url ? (
                    <img
                      src={item.qr_url}
                      alt={item.bank_name || 'QR'}
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <QrCode className="h-8 w-8 text-slate-300" />
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingIdx === idx ? 'Đang tải...' : 'Tải ảnh QR'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    disabled={uploadingIdx === idx}
                    onChange={(e) => void handleUploadQr(idx, e)}
                  />
                </label>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">MÃ QR #{idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      title="Đưa lên"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      title="Đưa xuống"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      className="rounded p-1 text-rose-500 hover:bg-rose-50"
                      title="Xóa mã QR"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Ngân hàng / Ví *
                    </label>
                    <input
                      type="text"
                      value={item.bank_name}
                      onChange={(e) => updateItem(idx, { bank_name: e.target.value })}
                      placeholder="VD: Vietcombank, MB, MoMo"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Chủ tài khoản *
                    </label>
                    <input
                      type="text"
                      value={item.account_name}
                      onChange={(e) => updateItem(idx, { account_name: e.target.value })}
                      placeholder="VD: NGUYEN VAN A"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Số tài khoản *
                    </label>
                    <input
                      type="text"
                      value={item.account_number}
                      onChange={(e) => updateItem(idx, { account_number: e.target.value })}
                      placeholder="VD: 0123456789"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Đường dẫn ảnh QR (URL hoặc upload) *
                    </label>
                    <input
                      type="text"
                      value={item.qr_url}
                      onChange={(e) => updateItem(idx, { qr_url: e.target.value })}
                      placeholder="https://... hoặc bấm Tải ảnh QR"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Ghi chú / Nội dung chuyển khoản (tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={item.note ?? ''}
                      onChange={(e) => updateItem(idx, { note: e.target.value })}
                      placeholder="VD: Ung ho QA AIO Tool"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
