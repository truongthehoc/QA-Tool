import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { Modal } from './Modal';

export type LegalDocType = 'terms' | 'privacy' | null;

interface LegalModalProps {
  docType: LegalDocType;
  onClose: () => void;
}

export function LegalModal({ docType, onClose }: LegalModalProps) {
  const isTerms = docType === 'terms';
  const title = isTerms
    ? 'Điều khoản sử dụng & Miễn trừ trách nhiệm'
    : 'Chính sách quyền riêng tư';

  return (
    <Modal open={docType !== null} title={title} onClose={onClose} maxWidthClass="max-w-xl">
      {isTerms ? (
        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p>
              <strong>QA AIO Tool</strong> được chia sẻ <strong>miễn phí</strong> phục vụ công tác
              hỗ trợ kỹ thuật (<strong>IT Helpdesk</strong>). Vui lòng đọc kỹ trước khi thực hiện các
              thao tác tác động tới hệ thống.
            </p>
          </div>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">1. Phạm vi &amp; đối tượng sử dụng</h3>
            <p>
              Công cụ cung cấp các tiện ích tự động hóa sửa lỗi Windows, quản lý driver, sao lưu dữ
              liệu và tạo USB Boot. Một số chức năng yêu cầu quyền <strong>Administrator</strong> và
              chỉ nên được vận hành bởi người có kiến thức kỹ thuật cơ bản.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">2. Miễn trừ trách nhiệm (Disclaimer)</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Phần mềm được cung cấp theo nguyên trạng (<em>&ldquo;AS IS&rdquo;</em>), không kèm bất
                kỳ cam kết bảo đảm nào về tính tương thích tuyệt đối với mọi cấu hình phần cứng hoặc
                phần mềm bên thứ ba.
              </li>
              <li>
                Người dùng <strong>tự chịu trách nhiệm sao lưu dữ liệu quan trọng</strong> trước khi
                sử dụng các tính năng có rủi ro như: <em>Tạo USB Boot</em> (xóa sạch dữ liệu USB),{' '}
                <em>Backup/Restore Windows</em>, <em>Reset mạng/Winsock</em>, <em>chỉnh Registry</em>{' '}
                hoặc <em>dọn dẹp Driver</em>.
              </li>
              <li>
                Tác giả (<strong>QA Solution</strong>) không chịu trách nhiệm đối với bất kỳ tổn
                thất dữ liệu, gián đoạn công việc hay sự cố phát sinh do sử dụng sai mục đích hoặc
                không tuân thủ cảnh báo trong ứng dụng.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">3. Bản quyền &amp; bên thứ ba</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>QA AIO Tool</strong> không phải sản phẩm chính thức của Microsoft và không
                liên kết, tài trợ hay đại diện cho Microsoft Corporation. Windows, Office và các nhãn
                hiệu liên quan thuộc sở hữu của các chủ sở hữu tương ứng.
              </li>
              <li>
                Công cụ không chứa và không khuyến khích phần mềm bẻ khóa (crack), kích hoạt trái
                phép (KMS/activator). Người dùng tự chịu trách nhiệm đảm bảo bản quyền hợp pháp đối
                với phần mềm cài đặt trên thiết bị của mình.
              </li>
              <li>
                Các công cụ bên thứ ba như <em>Microsoft Sysinternals Disk2VHD</em> hay{' '}
                <em>Ventoy</em> được tải hoặc liên kết trực tiếp từ nguồn chính chủ theo giấy phép
                của từng nhà phát hành.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">4. Ủng hộ tự nguyện (Donate)</h3>
            <p>
              Mọi khoản đóng góp (Donate) qua mã QR đều hoàn toàn tự nguyện nhằm duy trì máy chủ và
              phát triển công cụ, không phải điều kiện bắt buộc để sử dụng phần mềm.
            </p>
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
                Nhật ký thao tác cục bộ (cài phần mềm, sửa lỗi, mã thoát) được lưu ngay trên máy của
                bạn trong thư mục AppData để IT tự tra cứu.
              </li>
              <li>
                Khi kết nối với hệ thống quản trị, ứng dụng có thể đồng bộ nhật ký tác vụ cơ bản
                (tên máy, tên tác vụ, trạng thái thành công/thất bại, mã lỗi) để phục vụ theo dõi hỗ
                trợ kỹ thuật.
              </li>
            </ul>
          </section>

          <section className="space-y-1.5">
            <h3 className="font-semibold text-slate-900">3. Cam kết KHÔNG thu thập</h3>
            <p>QA AIO Tool cam kết <strong>không bao giờ</strong> gửi về máy chủ:</p>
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
