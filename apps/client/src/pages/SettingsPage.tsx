import {
  ArrowUpCircle,
  Download,
  FolderOpen,
  Headphones,
  Loader2,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  Server,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pagination } from '../components/Pagination';
import { useTheme } from '../context/ThemeContext';
import { API_BASE_URL } from '../services/logPayload';
import {
  clearLocalLogs,
  getRecentLogs,
  isTauriRuntime,
  openAppDataDir,
  openBackupsDir,
} from '../services/tauri';
import { SEASONAL_THEMES } from '../themes/seasonalThemes';
import type { FontScale, LocalLogEntry, SeasonalThemeId, ThemeMode } from '../types';

interface SettingsPageProps {
  clientVersion: string;
  logTick: number;
  checkingUpdate?: boolean;
  updateStatusMessage?: string | null;
  onCheckUpdate?: () => void;
}

type SettingsTab = 'appearance' | 'system' | 'contact' | 'logs';
type LogFilter = 'all' | LocalLogEntry['level'];

function levelBadge(level: LocalLogEntry['level']): string {
  switch (level) {
    case 'success':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'warning':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300';
    case 'error':
      return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
    default:
      return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function SettingsPage({
  clientVersion,
  logTick,
  checkingUpdate = false,
  updateStatusMessage = null,
  onCheckUpdate,
}: SettingsPageProps) {
  const { config, activeSeasonal, setTheme, setSeasonalTheme, setUiMode, setFontScale, updateConfig } =
    useTheme();
  const isSimpleMode = config.ui_mode === 'simple';

  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const [notice, setNotice] = useState<string | null>(null);

  // Server connection status
  const [serverStatus, setServerStatus] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');

  // Contact form
  const [contactName, setContactName] = useState(config.it_contact_name ?? '');
  const [contactPhone, setContactPhone] = useState(config.it_contact_phone ?? '');
  const [contactEmail, setContactEmail] = useState(config.it_contact_email ?? '');
  const [contactNote, setContactNote] = useState(config.it_contact_note ?? '');

  // Logs
  const [logs, setLogs] = useState<LocalLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [logQuery, setLogQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Fallback away from logs tab if user switches to Simple mode
  useEffect(() => {
    if (isSimpleMode && activeTab === 'logs') {
      setActiveTab('appearance');
    }
  }, [isSimpleMode, activeTab]);

  useEffect(() => {
    setContactName(config.it_contact_name ?? '');
    setContactPhone(config.it_contact_phone ?? '');
    setContactEmail(config.it_contact_email ?? '');
    setContactNote(config.it_contact_note ?? '');
  }, [config.it_contact_name, config.it_contact_phone, config.it_contact_email, config.it_contact_note]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2400);
  };

  const checkServerHealth = useCallback(async () => {
    if (!API_BASE_URL) {
      setServerStatus('offline');
      return;
    }
    setServerStatus('checking');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(`${API_BASE_URL.replace(/\/+$/, '')}/health`, {
        signal: controller.signal,
      });
      setServerStatus(res.ok ? 'online' : 'offline');
    } catch {
      setServerStatus('offline');
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'system' && serverStatus === 'idle') {
      void checkServerHealth();
    }
  }, [activeTab, serverStatus, checkServerHealth]);

  const loadLogs = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoadingLogs(true);
    try {
      const items = await getRecentLogs(200);
      setLogs(items);
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  useEffect(() => {
    if (!isSimpleMode) {
      void loadLogs();
    }
  }, [isSimpleMode, loadLogs, logTick]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter !== 'all' && entry.level !== logFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q)
      );
    });
  }, [logs, logFilter, logQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safePage, pageSize]);

  const handleResetAppearance = async () => {
    if (!window.confirm('Khôi phục Giao diện, Chủ đề và Cỡ chữ về mặc định?')) return;
    await setTheme('system');
    await setSeasonalTheme('auto');
    await setFontScale(100);
    showNotice('Đã khôi phục giao diện về mặc định.');
  };

  const handleSaveContact = async () => {
    await updateConfig({
      it_contact_name: contactName.trim() || null,
      it_contact_phone: contactPhone.trim() || null,
      it_contact_email: contactEmail.trim() || null,
      it_contact_note: contactNote.trim() || null,
    });
    showNotice('Đã lưu thông tin liên hệ hỗ trợ.');
  };

  const handleClearLogs = async () => {
    if (!window.confirm('Xóa toàn bộ nhật ký cục bộ trên máy này?')) return;
    await clearLocalLogs();
    setLogs([]);
    setPage(1);
    showNotice('Đã xóa toàn bộ nhật ký cục bộ.');
  };

  const handleExportLogs = () => {
    const lines = filteredLogs.map(
      (entry) =>
        `[${new Date(entry.timestamp).toLocaleString('vi-VN')}] [${entry.level.toUpperCase()}] ${entry.source}.${entry.action} — ${entry.message}`
    );
    const content = [
      `QA AIO Tool v${clientVersion} — Nhật ký cục bộ`,
      `Xuất lúc: ${new Date().toLocaleString('vi-VN')}`,
      `Tổng số dòng: ${filteredLogs.length}`,
      '--------------------------------------------------',
      ...lines,
    ].join('\r\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qa-aio-tool-logs-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showNotice('Đã xuất file nhật ký .txt.');
  };

  const tabItems: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
    { id: 'appearance', label: 'Giao diện', icon: Palette },
    { id: 'system', label: 'Hệ thống & Cập nhật', icon: Server },
    { id: 'contact', label: 'Liên hệ hỗ trợ', icon: Headphones },
    ...(isSimpleMode ? [] : [{ id: 'logs' as const, label: `Nhật ký (${logs.length})`, icon: ScrollText }]),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1">
      {/* Header + Sub-tabs */}
      <div className="glass-card shrink-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Cài đặt
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Tùy chỉnh giao diện, cập nhật phiên bản và thông tin hỗ trợ của ứng dụng.
            </p>
          </div>
          {notice && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60">
              {notice}
            </span>
          )}
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          {tabItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                activeTab === id
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Appearance */}
      {activeTab === 'appearance' && (
        <div className="space-y-4">
          <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                <Sun className="h-4 w-4 text-amber-500" />
                Giao diện Sáng / Tối
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Chọn chế độ màu nền phù hợp với môi trường làm việc.
              </p>
              <div className="mt-2.5 inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                {(
                  [
                    { id: 'light', label: 'Sáng', icon: Sun },
                    { id: 'dark', label: 'Tối', icon: Moon },
                    { id: 'system', label: 'Hệ thống', icon: Monitor },
                  ] as { id: ThemeMode; label: string; icon: typeof Sun }[]
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void setTheme(id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      config.theme === id
                        ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                <Sparkles className="h-4 w-4 text-sky-500" />
                Chủ đề theo mùa / ngày lễ
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Đang áp dụng: <strong>{activeSeasonal.name}</strong>
              </p>
              <select
                aria-label="Chọn chủ đề theo mùa"
                value={config.seasonal_theme}
                onChange={(e) => void setSeasonalTheme(e.target.value as SeasonalThemeId)}
                className="mt-2.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="auto">Tự động theo lịch ({activeSeasonal.name})</option>
                {SEASONAL_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-2 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Chế độ hiển thị
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Đơn giản cho người dùng phổ thông, hoặc Đầy đủ cho kỹ thuật viên IT.
              </p>
              <div className="mt-2.5 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => void setUiMode('simple')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    isSimpleMode
                      ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  Đơn giản (Phổ thông)
                </button>
                <button
                  type="button"
                  onClick={() => void setUiMode('pro')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    !isSimpleMode
                      ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  Đầy đủ (IT Pro)
                </button>
              </div>
            </div>

            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                <Type className="h-4 w-4 text-sky-500" />
                Cỡ chữ giao diện
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Hữu ích cho màn hình độ phân giải cao hoặc người cần chữ lớn hơn.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
                  {([100, 115, 130] as FontScale[]).map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      onClick={() => void setFontScale(scale)}
                      className={`rounded-md px-3 py-1.5 font-mono text-xs font-semibold transition ${
                        config.font_scale === scale
                          ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                      }`}
                    >
                      {scale}%
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void handleResetAppearance()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Khôi phục mặc định
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: System & Update (merged clean card) */}
      {activeTab === 'system' && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                QA AIO Tool
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Phiên bản hiện tại: <code className="font-mono font-semibold text-slate-800 dark:text-slate-200">v{clientVersion}</code>
                {updateStatusMessage ? ` — ${updateStatusMessage}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onCheckUpdate}
              disabled={checkingUpdate || !onCheckUpdate}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              {checkingUpdate ? 'Đang kiểm tra...' : 'Kiểm tra cập nhật'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs dark:border-slate-700/70 dark:bg-slate-800/50">
            <div className="min-w-0">
              <div className="font-medium text-slate-500 dark:text-slate-400">Máy chủ cập nhật</div>
              <div className="mt-0.5 truncate font-mono text-slate-800 dark:text-slate-200">
                {API_BASE_URL || 'Chưa cấu hình (chạy chế độ Offline)'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {serverStatus === 'online' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Wifi className="h-3 w-3" />
                  Online
                </span>
              )}
              {serverStatus === 'offline' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  <WifiOff className="h-3 w-3" />
                  Offline
                </span>
              )}
              <button
                type="button"
                disabled={serverStatus === 'checking'}
                onClick={() => void checkServerHealth()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RefreshCw className={`h-3 w-3 ${serverStatus === 'checking' ? 'animate-spin' : ''}`} />
                Thử lại
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => openAppDataDir().catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Mở thư mục AppData
            </button>
            <button
              type="button"
              onClick={() => openBackupsDir().catch(() => {})}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Mở thư mục Backup
            </button>
          </div>
        </section>
      )}

      {/* Tab 3: Support Contact */}
      {activeTab === 'contact' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                <Headphones className="h-4 w-4 text-sky-500" />
                Thông tin liên hệ hỗ trợ
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Hiển thị trong hộp thoại &quot;Báo lỗi cho IT&quot; để người dùng liên hệ nhanh.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveContact()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <Save className="h-3.5 w-3.5" />
              Lưu liên hệ
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Tên / Nhóm hỗ trợ
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="vd: IT Helpdesk"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Hotline / Zalo
              </label>
              <input
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="vd: 0901 234 567"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Email hỗ trợ
              </label>
              <input
                type="text"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="vd: support@company.com"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Ghi chú giờ làm việc
              </label>
              <input
                type="text"
                value={contactNote}
                onChange={(e) => setContactNote(e.target.value)}
                placeholder="vd: Giờ hành chính 8h–17h"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: Logs (IT Pro mode) */}
      {activeTab === 'logs' && !isSimpleMode && (
        <section className="flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={logQuery}
                onChange={(e) => {
                  setLogQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm trong nhật ký..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <select
              aria-label="Lọc mức độ log"
              value={logFilter}
              onChange={(e) => {
                setLogFilter(e.target.value as LogFilter);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="all">Tất cả mức độ</option>
              <option value="success">Thành công</option>
              <option value="warning">Cảnh báo</option>
              <option value="error">Lỗi</option>
            </select>
            <button
              type="button"
              onClick={handleExportLogs}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3 w-3" />
              Xuất .txt
            </button>
            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={loadingLogs}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3 w-3 ${loadingLogs ? 'animate-spin' : ''}`} />
              Tải lại
            </button>
            <button
              type="button"
              onClick={() => void handleClearLogs()}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Trash2 className="h-3 w-3" />
              Xóa log
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {filteredLogs.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Không có dòng nhật ký nào phù hợp.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedLogs.map((entry, idx) => (
                  <li key={`${entry.timestamp}-${idx}`} className="px-4 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${levelBadge(entry.level)}`}
                      >
                        {entry.level}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.source}.{entry.action}
                      </span>
                      <span className="ml-auto text-[11px] text-slate-400">
                        {new Date(entry.timestamp).toLocaleString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">{entry.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Pagination
            page={safePage}
            pageSize={pageSize}
            total={filteredLogs.length}
            totalPages={totalPages}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </section>
      )}
    </div>
  );
}
