import { Ban, CheckCircle2, ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';

export type LegalDocType = 'terms' | 'privacy' | null;

interface LegalModalProps {
  docType: LegalDocType;
  onClose: () => void;
}

const OSS_LICENSES = [
  { name: 'Tauri', license: 'MIT / Apache-2.0', url: 'https://github.com/tauri-apps/tauri' },
  { name: 'React', license: 'MIT', url: 'https://github.com/facebook/react' },
  { name: 'Vite', license: 'MIT', url: 'https://github.com/vitejs/vite' },
  { name: 'Tailwind CSS', license: 'MIT', url: 'https://github.com/tailwindlabs/tailwindcss' },
  { name: 'Lucide Icons', license: 'ISC', url: 'https://github.com/lucide-icons/lucide' },
  { name: 'Rust / Serde / Tokio', license: 'MIT / Apache-2.0', url: 'https://www.rust-lang.org' },
];

export function LegalModal({ docType, onClose }: LegalModalProps) {
  const isTerms = docType === 'terms';
  const title = isTerms
    ? 'Thỏa thuận sử dụng & Miễn trừ trách nhiệm'
    : 'Chính sách quyền riêng tư';

  return (
    <Modal open={docType !== null} title={title} onClose={onClose} maxWidthClass="max-w-2xl">
      {isTerms ? (
        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              <strong>QA AIO Tool</strong> được chia sẻ <strong>miễn phí</strong> phục vụ nhu cầu cá
              nhân và công tác <strong>IT Helpdesk nội bộ</strong> —{' '}
              <strong>không được phép sử dụng thương mại</strong> khi chưa có sự đồng ý bằng văn bản
              từ <strong>QA Solution</strong>.
            </p>
          </div>

          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              1. Quyền lợi của người dùng (Bạn được gì)
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm">
              <li>
                <strong>Miễn phí hoàn toàn:</strong> Cài đặt và sử dụng cho nhu cầu cá nhân, học tập
                hoặc IT Helpdesk nội bộ, không yêu cầu trả phí hay đăng ký tài khoản.
              </li>
              <li>
                <strong>Đầy đủ tính năng:</strong> Truy cập các công cụ sửa lỗi Windows/máy in/âm
                thanh/mạng, cài phần mềm hàng loạt, cập nhật driver WHQL, sao lưu/khôi phục Windows
                và tạo USB Boot.
              </li>
              <li>
                <strong>Cập nhật tự động &amp; sạch sẽ:</strong> Nhận bản vá/tính năng mới qua
                Auto-Update; không quảng cáo gây hại, không cài phần mềm rác.
              </li>
              <li>
                <strong>Chia sẻ liên kết gốc:</strong> Được phép chia sẻ đường dẫn tải chính thức từ
                QA Solution cho đồng nghiệp và cộng đồng.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 font-semibold text-rose-800">
              <Ban className="h-4 w-4 text-rose-600" />
              2. Hạn chế &amp; Cấm sử dụng thương mại
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm">
              <li>
                Nghiêm cấm bán, cho thuê, thu phí người dùng cuối hoặc đóng gói QA AIO Tool vào dịch
                vụ/sản phẩm tính phí khi chưa có chấp thuận bằng văn bản từ <strong>QA Solution</strong>.
              </li>
              <li>
                Không được gỡ bỏ, ẩn đi hoặc thay thế tên thương hiệu (<em>QA AIO Tool</em>,{' '}
                <em>QA Solution</em>), logo hay thông báo giấy phép mã nguồn mở.
              </li>
              <li>
                Không phân phối lại bộ cài đã bị chỉnh sửa (repack), chèn mã độc, quảng cáo hoặc gắn
                kèm crack/KMS trái phép.
              </li>
              <li>
                Không sử dụng công cụ cho hoạt động vi phạm pháp luật hoặc gây hại cho thiết bị của
                người khác.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">3. Miễn trừ trách nhiệm (Disclaimer)</h3>
            <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm">
              <li>
                Phần mềm được cung cấp theo nguyên trạng (<em>&ldquo;AS IS&rdquo;</em>), không kèm
                cam kết bảo đảm tương thích tuyệt đối với mọi phần cứng/phần mềm bên thứ ba.
              </li>
              <li>
                Người dùng <strong>tự chịu trách nhiệm sao lưu dữ liệu quan trọng</strong> trước khi
                thực hiện các tác vụ rủi ro: <em>Tạo USB Boot</em> (xóa sạch USB),{' '}
                <em>Backup/Restore Windows</em>, <em>Reset mạng/Winsock</em>, <em>chỉnh Registry</em>{' '}
                hoặc <em>dọn Driver</em>.
              </li>
              <li>
                <strong>QA Solution</strong> không chịu trách nhiệm đối với mọi tổn thất dữ liệu,
                gián đoạn công việc hay sự cố phát sinh do sử dụng sai mục đích.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">4. Bản quyền, Nhãn hiệu &amp; Donate</h3>
            <ul className="list-disc space-y-1 pl-5 text-xs sm:text-sm">
              <li>
                <strong>QA AIO Tool</strong> không phải sản phẩm chính thức của Microsoft. Windows,
                Office và các nhãn hiệu liên quan thuộc sở hữu của các chủ sở hữu tương ứng.
              </li>
              <li>
                Công cụ không chứa crack/KMS trái phép. Mọi khoản đóng góp (Donate) qua mã QR đều
                hoàn toàn tự nguyện nhằm duy trì máy chủ và phát triển công cụ.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h3 className="font-semibold text-slate-900">5. Giấy phép mã nguồn mở đang dùng</h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {OSS_LICENSES.map((item) => (
                <a
                  key={item.name}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs transition hover:border-sky-300 hover:bg-sky-50"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500">{item.license}</div>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                </a>
              ))}
            </div>
          </section>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p>
              Chúng tôi tôn trọng quyền riêng tư của người dùng và chỉ ghi nhận các thông số kỹ
              thuật tối thiểu để phục vụ vận hành &amp; thống kê ẩn danh.
            </p>
          </div>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">1. Dữ liệu trên Website giới thiệu</h3>
            <p>
              Website ghi nhận số lượt truy cập trang và lượt bấm nút tải bộ cài ở dạng{' '}
              <strong>ẩn danh</strong> (không lưu danh tính cá nhân, không bán dữ liệu cho bên thứ
              ba).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">2. Dữ liệu trên ứng dụng Client</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Nhật ký thao tác cục bộ được lưu ngay trên máy của bạn trong thư mục AppData để IT
                tự tra cứu.
              </li>
              <li>
                Khi kết nối hệ thống quản trị, ứng dụng chỉ đồng bộ nhật ký tác vụ cơ bản (tên máy,
                tên tác vụ, trạng thái thành công/thất bại, mã lỗi).
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">3. Cam kết KHÔNG thu thập</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>Tài liệu, hình ảnh hay file dữ liệu cá nhân trên ổ đĩa.</li>
              <li>Mật khẩu Wi-Fi đã lưu trên máy.</li>
              <li>Product key / mã bản quyền Windows hoặc Office.</li>
              <li>Tài khoản, mật khẩu đăng nhập Domain hoặc ứng dụng cá nhân.</li>
            </ul>
          </section>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
