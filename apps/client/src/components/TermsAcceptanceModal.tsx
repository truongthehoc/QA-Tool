import { CheckCircle2, ExternalLink, FileText, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { isTauriRuntime, openDriverUtility } from '../services/tauri';

interface TermsAcceptanceModalProps {
  open: boolean;
  version: string;
  isUpdate: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

const OSS_LICENSES: { name: string; license: string; url: string }[] = [
  { name: 'Tauri', license: 'MIT / Apache-2.0', url: 'https://github.com/tauri-apps/tauri' },
  { name: 'React', license: 'MIT', url: 'https://github.com/facebook/react' },
  { name: 'Vite', license: 'MIT', url: 'https://github.com/vitejs/vite' },
  { name: 'Tailwind CSS', license: 'MIT', url: 'https://github.com/tailwindlabs/tailwindcss' },
  { name: 'Lucide Icons', license: 'ISC', url: 'https://github.com/lucide-icons/lucide' },
  { name: 'Rust / Serde / Tokio', license: 'MIT / Apache-2.0', url: 'https://www.rust-lang.org' },
];

const EXTERNAL_TOOLS: { name: string; license: string; url: string }[] = [
  { name: 'Ventoy', license: 'GPL-3.0', url: 'https://github.com/ventoy/Ventoy' },
  {
    name: 'Microsoft Sysinternals Disk2VHD',
    license: 'Microsoft Sysinternals EULA',
    url: 'https://learn.microsoft.com/en-us/sysinternals/downloads/disk2vhd',
  },
];

export function TermsAcceptanceModal({
  open,
  version,
  isUpdate,
  onAccept,
  onDecline,
}: TermsAcceptanceModalProps) {
  const [checked, setChecked] = useState(false);

  if (!open) return null;

  const openLink = (url: string) => {
    if (isTauriRuntime()) {
      void openDriverUtility(url).catch(() => {
        window.open(url, '_blank', 'noreferrer');
      });
    } else {
      window.open(url, '_blank', 'noreferrer');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Điều khoản sử dụng và giấy phép mã nguồn mở"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Điều khoản sử dụng &amp; Giấy phép mã nguồn mở
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isUpdate
                ? `Bạn vừa cập nhật lên QA AIO Tool v${version}. Vui lòng xem lại và xác nhận trước khi tiếp tục.`
                : `Chào mừng đến với QA AIO Tool v${version}. Vui lòng đọc và đồng ý điều khoản trước khi sử dụng.`}
            </p>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              <strong>QA AIO Tool</strong> được chia sẻ <strong>miễn phí</strong> phục vụ kỹ thuật
              viên <strong>IT Helpdesk</strong> theo nguyên trạng (<em>&ldquo;AS IS&rdquo;</em>).
              Vui lòng tự sao lưu dữ liệu trước khi sử dụng các tác vụ hệ thống có rủi ro.
            </p>
          </div>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              1. Quy định sử dụng &amp; Miễn trừ trách nhiệm
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Các tính năng như <em>Tạo USB Boot</em> (xóa sạch USB), <em>Backup/Restore</em>,{' '}
                <em>Reset mạng/Winsock</em>, <em>chỉnh Registry</em> và <em>dọn Driver</em> yêu cầu
                quyền Administrator. Tác giả (<strong>QA Solution</strong>) không chịu trách nhiệm
                cho mọi tổn thất dữ liệu hoặc gián đoạn phát sinh do thao tác sai.
              </li>
              <li>
                Phần mềm <strong>không phải sản phẩm chính thức của Microsoft</strong> và không liên
                kết hay đại diện cho Microsoft Corporation.
              </li>
              <li>
                Công cụ không chứa crack/KMS trái phép. Người dùng tự chịu trách nhiệm về bản quyền
                phần mềm cài đặt trên thiết bị của mình.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              2. Chính sách quyền riêng tư
            </h3>
            <p>
              Nhật ký thao tác cục bộ được lưu tại thư mục AppData trên máy. Công cụ{' '}
              <strong>cam kết không thu thập</strong> tài liệu cá nhân, mật khẩu Wi-Fi, product key
              Windows/Office hay thông tin đăng nhập Domain gửi về máy chủ.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              3. Giấy phép mã nguồn mở &amp; Công cụ liên kết
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {OSS_LICENSES.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => openLink(item.url)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50/50 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-sky-700"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.license}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                </button>
              ))}
            </div>

            <div className="pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Công cụ bên thứ ba tải trực tiếp từ nguồn chính chủ:
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {EXTERNAL_TOOLS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => openLink(item.url)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-sky-700"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {item.license}
                    </div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Footer: Checkbox + Actions */}
        <div className="shrink-0 space-y-3 border-t border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-700 dark:bg-slate-800/60">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            <span>Tôi đã đọc và đồng ý với các điều khoản trên</span>
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onDecline}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Thoát
            </button>
            <button
              type="button"
              disabled={!checked}
              onClick={onAccept}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              Đồng ý &amp; Tiếp tục
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
