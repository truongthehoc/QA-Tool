import {
  Building2,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Power,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ActionResultPanel } from '../components/ActionResultPanel';
import {
  getComputerIdentity,
  isTauriRuntime,
  joinDomain,
  openSystemProperties,
  renameComputer,
  restartComputer,
} from '../services/tauri';
import type { ActionResult, ComputerIdentity } from '../types';

interface DomainPageProps {
  onLogUpdated?: () => void;
  onIdentityChanged?: () => void;
}

export function DomainPage({ onLogUpdated, onIdentityChanged }: DomainPageProps) {
  const [identity, setIdentity] = useState<ComputerIdentity | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  // Rename PC state
  const [newName, setNewName] = useState('');
  const [renameRestart, setRenameRestart] = useState(false);
  const [renaming, setRenaming] = useState(false);

  // Join Domain state
  const [domainName, setDomainName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [ouPath, setOuPath] = useState('');
  const [domainNewName, setDomainNewName] = useState('');
  const [domainRestart, setDomainRestart] = useState(false);
  const [joining, setJoining] = useState(false);

  const loadIdentity = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getComputerIdentity();
      setIdentity(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  const handleRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || renaming) return;
    const msg = renameRestart
      ? `Đổi tên máy thành "${newName.trim().toUpperCase()}" và KHỞI ĐỘNG LẠI NGAY?`
      : `Đổi tên máy thành "${newName.trim().toUpperCase()}"?`;
    if (!window.confirm(msg)) return;

    setError(null);
    setResult(null);
    setRenaming(true);
    try {
      const res = await renameComputer(newName.trim(), renameRestart);
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        setNewName('');
        await loadIdentity();
        onIdentityChanged?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRenaming(false);
    }
  };

  const handleJoinDomain = async (e: FormEvent) => {
    e.preventDefault();
    if (!domainName.trim() || !username.trim() || !password || joining) return;
    const msg = domainRestart
      ? `Join máy vào domain "${domainName.trim()}" và KHỞI ĐỘNG LẠI NGAY?`
      : `Join máy vào domain "${domainName.trim()}"?`;
    if (!window.confirm(msg)) return;

    setError(null);
    setResult(null);
    setJoining(true);
    try {
      const res = await joinDomain({
        domainName: domainName.trim(),
        username: username.trim(),
        password,
        ouPath: ouPath.trim() || null,
        newComputerName: domainNewName.trim() || null,
        restartNow: domainRestart,
      });
      setResult(res);
      onLogUpdated?.();
      if (res.ok) {
        setPassword('');
        setDomainNewName('');
        await loadIdentity();
        onIdentityChanged?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setJoining(false);
    }
  };

  const handleRestartNow = async () => {
    if (!window.confirm('Khởi động lại máy tính sau 5 giây? Hãy lưu toàn bộ công việc trước khi xác nhận.')) {
      return;
    }
    try {
      await restartComputer();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              Đổi tên PC &amp; Join Domain (Active Directory)
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Xem định danh máy hiện tại, đổi tên máy tính chuẩn NetBIOS và gia nhập Domain công ty an toàn (không lưu mật khẩu).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadIdentity()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => void openSystemProperties()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Settings2 className="h-3.5 w-3.5" />
            sysdm.cpl
          </button>
        </div>
      </div>

      {/* Current Identity Card */}
      <div className="glass-card rounded-2xl p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200/70 bg-white/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tên PC hiện tại
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-white">
              {identity?.hostname || '—'}
            </div>
            {identity?.pending_hostname && (
              <div className="mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Chờ reboot → {identity.pending_hostname}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Trạng thái gia nhập
            </div>
            <div className="mt-1">
              {identity ? (
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    identity.part_of_domain
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {identity.part_of_domain ? 'Đã Join Domain' : 'Workgroup'}
                </span>
              ) : (
                <span className="text-xs text-slate-400">—</span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/70 bg-white/70 p-3.5 dark:border-slate-700/60 dark:bg-slate-900/40">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {identity?.part_of_domain ? 'Domain' : 'Workgroup / Domain'}
            </div>
            <div className="mt-1 truncate font-mono text-sm font-semibold text-slate-900 dark:text-white">
              {identity?.domain || '—'}
            </div>
            {identity?.dns_domain && (
              <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                DNS: {identity.dns_domain}
              </div>
            )}
          </div>
        </div>

        {(identity?.pending_hostname || (result?.ok && !renameRestart && !domainRestart)) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <span>Thay đổi tên PC / Domain sẽ có hiệu lực sau khi khởi động lại máy.</span>
            <button
              type="button"
              onClick={() => void handleRestartNow()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Power className="h-3.5 w-3.5" />
              Khởi động lại ngay
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {result && <ActionResultPanel result={result} />}

      {/* 1. Rename PC */}
      <form onSubmit={handleRename} className="glass-card rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Monitor className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            1. Đổi tên máy tính (Rename PC)
          </h2>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            maxLength={15}
            value={newName}
            onChange={(e) => setNewName(e.target.value.toUpperCase())}
            placeholder="Nhập tên mới (tối đa 15 ký tự, vd: IT-NB0123)"
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <button
            type="submit"
            disabled={renaming || !newName.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50"
          >
            {renaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Monitor className="h-4 w-4" />}
            Đổi tên PC
          </button>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={renameRestart}
            onChange={(e) => setRenameRestart(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-sky-600"
          />
          Tự động khởi động lại máy ngay sau khi đổi tên
        </label>
      </form>

      {/* 2. Join Domain */}
      <form onSubmit={handleJoinDomain} className="glass-card rounded-2xl p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            2. Gia nhập Domain (Join Active Directory)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tên miền (Domain) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={domainName}
              onChange={(e) => setDomainName(e.target.value)}
              placeholder="vd: company.local"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Đổi tên PC luôn (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={15}
              value={domainNewName}
              onChange={(e) => setDomainNewName(e.target.value.toUpperCase())}
              placeholder="Để trống nếu giữ tên hiện tại"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tài khoản có quyền Join Domain <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="vd: COMPANY\\itadmin hoặc itadmin@company.local"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Mật khẩu <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mật khẩu (không lưu log)"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 text-xs outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
            OU Path (tùy chọn)
          </label>
          <input
            type="text"
            value={ouPath}
            onChange={(e) => setOuPath(e.target.value)}
            placeholder="vd: OU=Workstations,DC=company,DC=local"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={domainRestart}
              onChange={(e) => setDomainRestart(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-violet-600"
            />
            Tự động khởi động lại máy ngay sau khi Join Domain
          </label>

          <button
            type="submit"
            disabled={joining || !domainName.trim() || !username.trim() || !password}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
          >
            {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
            Join Domain
          </button>
        </div>

        <p className="text-[11px] text-slate-400">
          Lưu ý: Máy cần trỏ DNS về Domain Controller trước khi Join Domain. Mật khẩu chỉ truyền tạm trong biến môi trường khi thực thi và không bao giờ ghi vào log.
        </p>
      </form>
    </div>
  );
}
