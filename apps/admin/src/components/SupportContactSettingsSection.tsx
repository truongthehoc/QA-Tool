import { useCallback, useEffect, useState } from 'react';
import type { SupportContactDTO } from '@it-tool/shared';
import { Headphones, Save } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';

export function SupportContactSettingsSection() {
  const [name, setName] = useState('QA Solution Support');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadContact = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ data: SupportContactDTO }>('/admin/site/support-contact');
      setName(res.data.name || '');
      setPhone(res.data.phone || '');
      setEmail(res.data.email || '');
      setNote(res.data.note || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tải thông tin liên hệ hỗ trợ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContact();
  }, [loadContact]);

  const handleSave = async () => {
    setError(null);
    setNotice(null);

    if (!name.trim()) {
      setError('Vui lòng nhập Tên / Nhóm hỗ trợ.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/admin/site/support-contact', {
        method: 'PUT',
        body: {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          note: note.trim(),
        },
      });
      setNotice('Đã lưu thông tin liên hệ hỗ trợ! Desktop Client sẽ tự đồng bộ chỉ-đọc.');
      window.setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Lưu thông tin liên hệ thất bại.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải thông tin liên hệ hỗ trợ...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-600">
            <Headphones className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Thông tin liên hệ hỗ trợ (Desktop Client)
            </h2>
            <p className="text-xs text-slate-600">
              Chỉ Admin được chỉnh sửa tại đây. Trên Desktop Client, người dùng chỉ xem và copy nhanh.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Đang lưu...' : 'Lưu liên hệ'}
        </button>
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

      <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Tên / Nhóm hỗ trợ *
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder="VD: QA Solution Support / IT Helpdesk"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Hotline / Zalo
          </label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={64}
            placeholder="VD: 0901 234 567"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Email hỗ trợ
          </label>
          <input
            type="text"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={120}
            placeholder="VD: support@qasolution.vn"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Ghi chú giờ làm việc
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="VD: Giờ hành chính 8h00 – 17h30 (T2 – T6)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
      </div>
    </div>
  );
}
