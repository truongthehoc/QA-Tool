import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { Modal } from './Modal';

interface CategoryEntry {
  id: string;
  originalName: string | null;
  name: string;
}

interface CategoryManagerModalProps {
  open: boolean;
  categories: string[];
  defaults: string[];
  onClose: () => void;
  onSaved: (nextCategories: string[], renamedAny: boolean) => void;
}

export function CategoryManagerModal({
  open,
  categories,
  defaults,
  onClose,
  onSaved,
}: CategoryManagerModalProps) {
  const [entries, setEntries] = useState<CategoryEntry[]>([]);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEntries(
      categories.map((cat, idx) => ({
        id: `cat-${idx}-${cat}`,
        originalName: cat,
        name: cat,
      }))
    );
    setNewName('');
    setError(null);
  }, [open, categories]);

  const handleAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (entries.some((e) => e.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setError(`Danh mục "${trimmed}" đã tồn tại.`);
      return;
    }
    setError(null);
    setEntries((prev) => [
      ...prev,
      { id: `cat-new-${Date.now()}`, originalName: null, name: trimmed },
    ]);
    setNewName('');
  };

  const handleUpdate = (id: string, value: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, name: value } : e)));
  };

  const handleMove = (idx: number, delta: -1 | 1) => {
    setEntries((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleRemove = (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
  };

  const handleResetDefaults = () => {
    setError(null);
    setEntries(
      defaults.map((cat, idx) => ({
        id: `cat-def-${idx}-${cat}`,
        originalName: categories.includes(cat) ? cat : null,
        name: cat,
      }))
    );
  };

  const handleSave = async () => {
    setError(null);
    const cleanedNames: string[] = [];
    const seen = new Set<string>();
    const renames: Array<{ from: string; to: string }> = [];

    for (const entry of entries) {
      const trimmed = entry.name.trim();
      if (!trimmed) {
        setError('Tên danh mục không được để trống.');
        return;
      }
      const lower = trimmed.toLowerCase();
      if (seen.has(lower)) {
        setError(`Bị trùng tên danh mục "${trimmed}".`);
        return;
      }
      seen.add(lower);
      cleanedNames.push(trimmed);

      if (entry.originalName && entry.originalName !== trimmed) {
        renames.push({ from: entry.originalName, to: trimmed });
      }
    }

    if (cleanedNames.length === 0) {
      setError('Cần giữ lại ít nhất 1 danh mục.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ data: string[]; renamed_count?: number }>(
        '/admin/softwares/categories',
        {
          method: 'PUT',
          body: { categories: cleanedNames, renames },
        }
      );
      onSaved(res.data, renames.length > 0);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể lưu danh mục.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Quản lý danh mục phần mềm"
      onClose={onClose}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <p className="text-xs text-slate-500">
          Thêm, đổi tên, sắp xếp hoặc xóa danh mục. Khi bạn <strong>đổi tên</strong> một danh mục,
          các phần mềm đang dùng tên cũ sẽ tự động cập nhật sang tên mới.
        </p>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Add new category */}
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Nhập tên danh mục mới (vd: design, chat, dev)..."
            maxLength={64}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            Thêm
          </button>
        </div>

        {/* Category list */}
        <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
          {entries.map((entry, idx) => (
            <div
              key={entry.id}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-1.5"
            >
              <input
                type="text"
                value={entry.name}
                onChange={(e) => handleUpdate(entry.id, e.target.value)}
                maxLength={64}
                className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => handleMove(idx, -1)}
                disabled={idx === 0}
                className="rounded p-1.5 text-slate-500 hover:bg-white disabled:opacity-30"
                title="Đưa lên"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleMove(idx, 1)}
                disabled={idx === entries.length - 1}
                className="rounded p-1.5 text-slate-500 hover:bg-white disabled:opacity-30"
                title="Đưa xuống"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleRemove(entry.id)}
                className="rounded p-1.5 text-rose-500 hover:bg-rose-50"
                title="Xóa danh mục"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={defaults.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Mặc định
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : 'Lưu danh mục'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
