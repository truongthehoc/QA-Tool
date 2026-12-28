import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { UpdateCheckResponse } from '@it-tool/shared';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Lock,
  MonitorCheck,
  Package,
  Printer,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../api/client';

const GITHUB_RELEASES_URL = 'https://github.com/truongthehoc/QA-Tool/releases/latest';

const FEATURES = [
  {
    icon: Printer,
    title: 'Sửa lỗi máy in & âm thanh',
    desc: 'Khởi động lại Spooler, xóa lệnh in kẹt, sửa lỗi chia sẻ LAN (0x0000011b, 0x00000709) và khôi phục âm thanh chỉ với 1 click.',
    color: 'bg-sky-50 text-sky-600 ring-sky-100',
  },
  {
    icon: Sparkles,
    title: 'Lỗi lặt vặt Windows 1-Click',
    desc: 'Sửa File Explorer/Taskbar đơ, lỗi icon trắng, Bluetooth/Wi-Fi chập chờn, Webcam/Micro và reset Microsoft Store.',
    color: 'bg-amber-50 text-amber-600 ring-amber-100',
  },
  {
    icon: Package,
    title: 'Cài phần mềm hàng loạt',
    desc: 'Chọn từng ứng dụng hoặc gói cài sẵn (Bundles) để tải & cài đặt ngầm tự động, có hỗ trợ chạy Offline.',
    color: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
  },
  {
    icon: Wrench,
    title: 'Tiện ích hằng ngày',
    desc: 'Xem lại mật khẩu Wi-Fi đã lưu, tìm thư mục/file nặng chiếm đầy ổ C:, gỡ app nhanh và tối ưu Pin / Hibernate.',
    color: 'bg-cyan-50 text-cyan-600 ring-cyan-100',
  },
  {
    icon: Cpu,
    title: 'Driver chính hãng & Backup',
    desc: 'Tự nhận diện hãng máy, tìm driver WHQL qua Windows Update, tạo Restore Point & sao lưu kèm hướng dẫn khôi phục.',
    color: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  },
  {
    icon: HardDrive,
    title: 'Công cụ IT chuyên sâu',
    desc: 'Đổi tên PC, Join Domain, nâng cấp Windows Home → Pro chính hãng, kiểm tra bản quyền Win/Office, ký số và mạng/DNS.',
    color: 'bg-violet-50 text-violet-600 ring-violet-100',
  },
];

export function LandingPage() {
  const [release, setRelease] = useState<UpdateCheckResponse['latest']>(null);
  const [loading, setLoading] = useState(true);
  const [copiedSha, setCopiedSha] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<UpdateCheckResponse>('/releases/latest?platform=windows-x86_64', {
          skipAuth: true,
          skipUnauthorizedRedirect: true,
        });
        if (active && res.latest) {
          setRelease(res.latest);
        }
      } catch {
        // Fallback to GitHub Releases link silently
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const downloadHref = release?.download_url || GITHUB_RELEASES_URL;
  const isDirectExe = Boolean(release?.download_url);

  const handleCopySha = () => {
    if (!release?.sha256) return;
    void navigator.clipboard.writeText(release.sha256).then(() => {
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/qa-logo.png"
              alt="QA AIO Tool"
              draggable={false}
              className="h-8 w-auto select-none object-contain"
            />
            <span className="bg-gradient-to-r from-[#2fb8c8] via-[#5364c4] to-[#b566a3] bg-clip-text text-lg font-bold tracking-tight text-transparent">
              AIO Tool
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-5">
            <a
              href="#features"
              className="hidden text-sm font-medium text-slate-600 transition hover:text-slate-900 sm:inline"
            >
              Tính năng
            </a>
            <a
              href="#guide"
              className="hidden text-sm font-medium text-slate-600 transition hover:text-slate-900 sm:inline"
            >
              Hướng dẫn
            </a>
            <a
              href={downloadHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:px-4 sm:py-2 sm:text-sm"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải về</span>
            </a>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 sm:text-sm"
              title="Đăng nhập trang quản trị"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#2fb8c8]/20 via-[#5364c4]/15 to-[#b566a3]/20 blur-3xl" />

        <div className="relative mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50/90 px-3.5 py-1 text-xs font-semibold text-sky-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {loading
                ? 'Windows 10 / 11 (64-bit) · Miễn phí & An toàn'
                : release
                  ? `Phiên bản mới nhất v${release.version} · Windows 10/11 (64-bit)`
                  : 'Windows 10 / 11 (64-bit) · Miễn phí & An toàn'}
            </span>
          </div>

          <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-tight">
            Công cụ sửa lỗi &amp; tối ưu{' '}
            <span className="bg-gradient-to-r from-[#2fb8c8] via-[#5364c4] to-[#b566a3] bg-clip-text text-transparent">
              Windows
            </span>{' '}
            tất cả trong một
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Gọn nhẹ, dễ dùng cho cả <strong>người dùng phổ thông</strong> (chế độ Đơn giản) lẫn{' '}
            <strong>kỹ thuật viên IT</strong> (chế độ IT Pro). Tải về chạy ngay — không cài phần mềm rác.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={downloadHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#259eb0] via-[#4f62c9] to-[#9b59a3] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/20 transition hover:opacity-95 sm:w-auto sm:text-base"
            >
              <Download className="h-5 w-5" />
              <span>
                {isDirectExe
                  ? `Tải QA AIO Tool v${release!.version} (.exe)`
                  : 'Tải QA AIO Tool cho Windows (.exe)'}
              </span>
            </a>

            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
            >
              <span>Các phiên bản khác</span>
              <ExternalLink className="h-4 w-4 text-slate-400" />
            </a>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Tự động cập nhật (Auto-Update)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MonitorCheck className="h-3.5 w-3.5 text-sky-500" />
              Hỗ trợ Windows 10 / 11 x64
            </span>
            {release?.published_at && (
              <span>
                Phát hành: {new Date(release.published_at).toLocaleDateString('vi-VN')}
              </span>
            )}
          </div>

          {release?.sha256 && (
            <div className="mx-auto mt-4 inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
              <span className="shrink-0 font-semibold">SHA-256:</span>
              <code className="truncate font-mono text-slate-700">{release.sha256}</code>
              <button
                type="button"
                onClick={handleCopySha}
                className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                title="Copy SHA-256"
              >
                {copiedSha ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Đầy đủ công cụ thiết thực trong 1 ứng dụng nhỏ gọn
          </h2>
          <p className="mt-2.5 text-sm text-slate-600 sm:text-base">
            Tập trung giải quyết nhanh các vấn đề máy tính hằng ngày mà ai cũng gặp.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, desc, color }) => (
            <div
              key={title}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
            >
              <div
                className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${color}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Guide + Changelog */}
      <section id="guide" className="border-t border-slate-200/80 bg-slate-50/70 px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Cài đặt &amp; sử dụng cực đơn giản
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Chỉ mất chưa tới 1 phút để bắt đầu khắc phục sự cố Windows.
            </p>

            <div className="mt-6 space-y-4">
              {[
                {
                  step: '1',
                  title: 'Tải file cài đặt (.exe)',
                  desc: 'Nhấn nút Tải về ở trên để nhận phiên bản mới nhất của QA AIO Tool.',
                },
                {
                  step: '2',
                  title: 'Cài đặt và mở với quyền Administrator',
                  desc: 'Chạy file setup.exe; ứng dụng tự yêu cầu quyền Admin để sửa dịch vụ hệ thống.',
                },
                {
                  step: '3',
                  title: 'Chọn tình huống & bấm sửa',
                  desc: 'Dùng chế độ Đơn giản cho người phổ thông hoặc chuyển sang IT Pro ở góc dưới sidebar.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    {item.step}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Có gì mới {release ? `ở v${release.version}` : 'trong bản phát hành'}?
                </h2>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  Mới nhất
                </span>
              </div>

              {release?.changelog ? (
                <pre className="mt-4 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">
                  {release.changelog}
                </pre>
              ) : (
                <ul className="mt-4 space-y-2 text-sm text-slate-600">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    Bổ sung sửa lỗi lặt vặt Windows (Explorer, Bluetooth, Webcam/Mic, Store).
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    Thêm tiện ích xem pass Wi-Fi, tìm file nặng ổ C:, gỡ app nhanh &amp; tối ưu Pin.
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    Hỗ trợ quét &amp; cập nhật Driver chính hãng, Backup/Restore, Đổi tên PC &amp; Join Domain.
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    Giao diện tối giản, hỗ trợ cả chế độ Đơn giản và IT Pro.
                  </li>
                </ul>
              )}
            </div>

            <a
              href={downloadHref}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Tải ngay QA AIO Tool
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white px-4 py-8 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2">
            <img src="/qa-logo.png" alt="QA" className="h-5 w-auto object-contain" />
            <span className="font-semibold text-slate-700">QA AIO Tool</span>
            <span>· Windows 10/11 (64-bit)</span>
          </div>
          <div className="flex items-center gap-4">
            <a
              href={GITHUB_RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-900"
            >
              GitHub Releases
            </a>
            <Link to="/admin" className="inline-flex items-center gap-1 hover:text-slate-900">
              <Lock className="h-3 w-3" />
              Đăng nhập Admin
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
