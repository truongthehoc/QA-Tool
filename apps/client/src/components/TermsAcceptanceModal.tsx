import {
  Ban,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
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
      aria-label="Thỏa thuận cấp phép và điều khoản sử dụng"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex shrink-0 items-start gap-3 border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Thỏa thuận sử dụng &amp; Giấy phép mã nguồn mở
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isUpdate
                ? `Bạn vừa cập nhật lên QA AIO Tool v${version}. Vui lòng đọc và xác nhận lại điều khoản trước khi tiếp tục.`
                : `Chào mừng đến với QA AIO Tool v${version}. Vui lòng đọc kỹ và đồng ý điều khoản trước khi sử dụng.`}
            </p>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          {/* Quick highlight banner */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p>
              <strong>QA AIO Tool</strong> được chia sẻ <strong>miễn phí</strong> phục vụ nhu cầu cá
              nhân và công tác <strong>IT Helpdesk nội bộ</strong> —{' '}
              <strong>không được phép sử dụng vào mục đích thương mại</strong> khi chưa có sự đồng ý
              bằng văn bản từ <strong>QA Solution</strong>.
            </p>
          </div>

          {/* 1. User rights */}
          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              1. Quyền lợi của người dùng (Bạn được phép làm gì)
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Miễn phí hoàn toàn:</strong> Cài đặt và sử dụng cho mục đích cá nhân, học
                tập hoặc hỗ trợ kỹ thuật nội bộ (IT Helpdesk) mà không phải trả phí hay đăng ký tài
                khoản.
              </li>
              <li>
                <strong>Đầy đủ tính năng:</strong> Sử dụng toàn bộ công cụ phát hành công khai (sửa
                lỗi Windows/máy in/âm thanh/mạng, cài phần mềm hàng loạt, cập nhật driver WHQL, sao
                lưu/khôi phục Windows, tạo USB Boot).
              </li>
              <li>
                <strong>Nhận bản cập nhật tự động:</strong> Được cập nhật sửa lỗi, tối ưu tính năng
                mới qua cơ chế Auto-Update chính thức.
              </li>
              <li>
                <strong>Chia sẻ liên kết gốc:</strong> Được phép giới thiệu và chia sẻ đường dẫn
                tải chính thức từ QA Solution cho đồng nghiệp và cộng đồng.
              </li>
              <li>
                <strong>Sạch &amp; minh bạch:</strong> Không quảng cáo gây hại, không cài phần mềm
                rác kèm theo.
              </li>
            </ul>
          </section>

          {/* 2. Non-commercial & prohibited acts */}
          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-rose-700 dark:text-rose-400">
              <Ban className="h-3.5 w-3.5" />
              2. Hạn chế &amp; Nghiêm cấm sử dụng thương mại
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Không sử dụng thương mại:</strong> Nghiêm cấm bán, cho thuê, thu phí người
                dùng cuối, hoặc tích hợp QA AIO Tool vào gói sản phẩm/dịch vụ tính phí khi chưa có
                chấp thuận bằng văn bản từ QA Solution.
              </li>
              <li>
                <strong>Không xóa thương hiệu:</strong> Không được chỉnh sửa, gỡ bỏ hoặc thay thế
                tên <em>QA AIO Tool</em>, <em>QA Solution</em>, logo hay thông báo giấy phép bên
                trong ứng dụng.
              </li>
              <li>
                <strong>Không đóng gói lại (repack):</strong> Không phân phối bộ cài đã bị chỉnh
                sửa, chèn mã độc, quảng cáo, hoặc gắn kèm công cụ crack/KMS trái phép.
              </li>
              <li>
                <strong>Không lạm dụng:</strong> Không dịch ngược/sao chép trái phép tài nguyên độc
                quyền của dự án (ngoài phạm vi giấy phép mã nguồn mở của thư viện bên thứ ba) và
                không dùng công cụ vào mục đích vi phạm pháp luật.
              </li>
            </ul>
          </section>

          {/* 3. Disclaimer */}
          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              3. Miễn trừ trách nhiệm &amp; Cảnh báo rủi ro hệ thống
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Phần mềm được cung cấp theo nguyên trạng (<em>&ldquo;AS IS&rdquo;</em>), không kèm
                bảo đảm về tính tương thích tuyệt đối với mọi cấu hình phần cứng hoặc phần mềm bên
                thứ ba.
              </li>
              <li>
                Các thao tác quyền Administrator như <em>Tạo USB Boot</em> (xóa sạch dữ liệu USB),{' '}
                <em>Backup/Restore Windows</em>, <em>Reset mạng/Winsock</em>, <em>chỉnh Registry</em>
                , <em>dọn Driver</em> và <em>Join Domain</em> có thể ảnh hưởng tới hệ thống. Bạn{' '}
                <strong>tự chịu trách nhiệm sao lưu dữ liệu</strong> trước khi thực hiện.
              </li>
              <li>
                <strong>QA Solution</strong> không chịu trách nhiệm đối với mọi tổn thất dữ liệu,
                gián đoạn công việc hay thiệt hại gián tiếp phát sinh do thao tác sai hoặc dùng sai
                mục đích.
              </li>
            </ul>
          </section>

          {/* 4. Trademarks & Donate */}
          <section className="space-y-1.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              4. Bản quyền, Nhãn hiệu &amp; Đóng góp tự nguyện
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>QA AIO Tool</strong> không phải sản phẩm chính thức của Microsoft và không
                liên kết hay đại diện cho Microsoft Corporation.
              </li>
              <li>
                Công cụ không chứa crack/KMS trái phép. Người dùng tự chịu trách nhiệm về bản quyền
                hợp pháp của hệ điều hành và phần mềm cài đặt trên thiết bị.
              </li>
              <li>
                Mọi khoản <strong>Donate</strong> qua mã QR đều hoàn toàn tự nguyện để hỗ trợ chi
                phí máy chủ và phát triển, không phải nghĩa vụ mua bán hay cam kết bảo hành.
              </li>
            </ul>
          </section>

          {/* 5. Privacy */}
          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              5. Chính sách quyền riêng tư &amp; Bảo mật dữ liệu
            </h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Nhật ký thao tác cục bộ được lưu ngay trên máy tại thư mục AppData để IT tự tra cứu.
              </li>
              <li>
                Khi kết nối hệ thống quản trị, ứng dụng chỉ ghi nhận thông số kỹ thuật tối thiểu (tên
                máy, tên tác vụ, trạng thái, mã lỗi).
              </li>
              <li>
                <strong>Cam kết KHÔNG thu thập:</strong> tài liệu/file cá nhân, mật khẩu Wi-Fi đã
                lưu, product key Windows/Office hay mật khẩu tài khoản Domain/ứng dụng.
              </li>
            </ul>
          </section>

          {/* 6. Open-source licenses */}
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
              <Lock className="h-3.5 w-3.5 text-slate-500" />
              6. Giấy phép mã nguồn mở &amp; Công cụ liên kết (Hyperlinks)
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
              Công cụ bên thứ ba tải / liên kết trực tiếp từ nguồn chính chủ:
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

          <p className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            QA Solution có quyền cập nhật điều khoản theo từng phiên bản. Với nhu cầu hợp tác hoặc
            cấp phép sử dụng thương mại, vui lòng liên hệ qua mục <strong>Cài đặt → Liên hệ hỗ trợ</strong>.
          </p>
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
