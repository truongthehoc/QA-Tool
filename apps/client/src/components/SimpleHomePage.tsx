import {
  CheckCircle2,
  Download,
  FileWarning,
  Headphones,
  Loader2,
  Printer,
  Volume2,
  Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { ActionResultPanel } from './ActionResultPanel';
import { useTheme } from '../context/ThemeContext';
import {
  cleanOfficeCache,
  flushDns,
  isTauriRuntime,
  resetPrintSpooler,
  restartAudioServices,
} from '../services/tauri';
import type { ActionResult } from '../types';

interface SimpleHomePageProps {
  onOpenSoftware: () => void;
  onOpenReport: () => void;
  onSwitchToPro: () => void;
  onLogUpdated?: () => void;
}

function SafetyBadge({ level }: { level: 'safe' | 'caution' }) {
  return level === 'safe' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60">
      <CheckCircle2 className="h-3 w-3" />
      An toàn
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/60">
      Lưu ý
    </span>
  );
}

export function SimpleHomePage({
  onOpenSoftware,
  onOpenReport,
  onSwitchToPro,
  onLogUpdated,
}: SimpleHomePageProps) {
  const { config } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);

  const runQuick = async (key: string, fn: () => Promise<ActionResult>) => {
    if (!isTauriRuntime() || busy) return;
    setBusy(key);
    try {
      const res = await fn();
      setResult(res);
      onLogUpdated?.();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-1 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bạn đang gặp vấn đề gì?
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Chọn đúng tình huống bên dưới để máy tự sửa nhanh — không làm mất dữ liệu cá nhân.
          </p>
        </div>
        <button
          type="button"
          onClick={onSwitchToPro}
          className="rounded-xl border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          Chuyển sang Chế độ IT
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Printer */}
        <button
          type="button"
          disabled={Boolean(busy) || !isTauriRuntime()}
          onClick={() => void runQuick('printer', resetPrintSpooler)}
          className="glass-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-sky-300 disabled:opacity-60"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
                {busy === 'printer' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Printer className="h-6 w-6" />}
              </div>
              <SafetyBadge level="caution" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Không in được
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Xoá lệnh in bị kẹt và khởi động lại bộ phận in của Windows. Không ảnh hưởng file tài liệu.
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-sky-600 dark:text-sky-400">Sửa ngay →</span>
        </button>

        {/* Card 2: Audio */}
        <button
          type="button"
          disabled={Boolean(busy) || !isTauriRuntime()}
          onClick={() => void runQuick('audio', restartAudioServices)}
          className="glass-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-indigo-300 disabled:opacity-60"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                {busy === 'audio' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Volume2 className="h-6 w-6" />}
              </div>
              <SafetyBadge level="safe" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Mất tiếng loa / tai nghe
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Khởi động lại dịch vụ âm thanh Windows để khắc phục tình trạng mất tiếng đột ngột.
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-indigo-600 dark:text-indigo-400">Khôi phục âm thanh →</span>
        </button>

        {/* Card 3: Network */}
        <button
          type="button"
          disabled={Boolean(busy) || !isTauriRuntime()}
          onClick={() => void runQuick('network', flushDns)}
          className="glass-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-300 disabled:opacity-60"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                {busy === 'network' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Wifi className="h-6 w-6" />}
              </div>
              <SafetyBadge level="safe" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Không vào được web
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Làm mới bộ nhớ mạng nội bộ (Flush DNS). An toàn tuyệt đối, không làm mất mật khẩu Wi-Fi.
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-emerald-600 dark:text-emerald-400">Làm mới mạng →</span>
        </button>

        {/* Card 4: Office */}
        <button
          type="button"
          disabled={Boolean(busy) || !isTauriRuntime()}
          onClick={() => void runQuick('office', cleanOfficeCache)}
          className="glass-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-amber-300 disabled:opacity-60"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                {busy === 'office' ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileWarning className="h-6 w-6" />}
              </div>
              <SafetyBadge level="safe" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Word / Excel bị đơ
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Dọn bộ nhớ tạm của Office và các file khoá tạm. Không xoá file Word/Excel của bạn.
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-amber-600 dark:text-amber-400">Dọn tạm Office →</span>
        </button>

        {/* Card 5: Software */}
        <button
          type="button"
          onClick={onOpenSoftware}
          className="glass-card flex flex-col justify-between rounded-2xl p-5 text-left transition hover:-translate-y-0.5 hover:border-violet-300"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400">
                <Download className="h-6 w-6" />
              </div>
              <SafetyBadge level="safe" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Cài phần mềm văn phòng
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Chọn nhanh các gói cài sẵn (trình duyệt, gõ tiếng Việt, giải nén, đọc PDF...).
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-violet-600 dark:text-violet-400">Mở kho phần mềm →</span>
        </button>

        {/* Card 6: Contact IT */}
        <button
          type="button"
          onClick={onOpenReport}
          className="glass-card flex flex-col justify-between rounded-2xl border-sky-200/80 bg-sky-50/50 p-5 text-left transition hover:-translate-y-0.5 hover:border-sky-400 dark:border-sky-900/60 dark:bg-sky-950/25"
        >
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white">
                <Headphones className="h-6 w-6" />
              </div>
              <SafetyBadge level="safe" />
            </div>
            <div className="text-base font-bold text-slate-900 dark:text-white">
              Báo lỗi cho IT
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {config.it_contact_phone
                ? `Gọi/Zalo IT: ${config.it_contact_phone}. Tự gom thông tin máy gửi nhanh.`
                : 'Tự động gom thông số máy & lịch sử lỗi để gửi nhanh qua Zalo / Teams cho IT.'}
            </p>
          </div>
          <span className="mt-4 text-xs font-semibold text-sky-700 dark:text-sky-300">Tạo báo cáo →</span>
        </button>
      </div>

      {result && <ActionResultPanel result={result} />}
    </div>
  );
}
