import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { LandingScreenshotItem, UpdateCheckResponse } from '@it-tool/shared';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  HardDrive,
  MonitorCheck,
  Package,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Usb,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { LegalModal, type LegalDocType } from '../components/LegalModal';

const GITHUB_RELEASES_URL = 'https://github.com/truongthehoc/QA-Tool/releases/latest';
const VISIT_TRACK_KEY = 'qa_aio_tool_visit_tracked';
const RELEASE_CACHE_KEY = 'qa_aio_tool_cached_release';
const SCREENS_CACHE_KEY = 'qa_aio_tool_cached_screens';

function readCachedJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeCachedJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

/** GitHub Releases renames spaces in uploaded asset filenames to dots (e.g. %20 -> .) */
function normalizeGithubReleaseAssetUrl(url: string): string {
  const marker = '/releases/download/';
  const idx = url.indexOf(marker);
  if (idx === -1 || !url.includes('github.com/')) return url;
  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);
  const slashIdx = rest.indexOf('/');
  if (slashIdx === -1) return url;
  const tag = rest.slice(0, slashIdx + 1);
  const filename = rest.slice(slashIdx + 1).replace(/%20|\s+/g, '.');
  return `${prefix}${tag}${filename}`;
}

function parseChangelogLines(raw: string | null | undefined): string[] {
  const text = (raw ?? '').trim();
  if (!text) {
    return ['Nâng cấp hệ thống nhằm tối ưu và nâng cao trải nghiệm người dùng.'];
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  return lines.length > 0
    ? lines
    : ['Nâng cấp hệ thống nhằm tối ưu và nâng cao trải nghiệm người dùng.'];
}

const DEFAULT_SCREENS: LandingScreenshotItem[] = [
  {
    id: 'simple',
    label: 'Giao diện chính',
    src: '/screenshots/simple-mode.jpg',
    caption: 'Tất cả công cụ IT Helpdesk được sắp xếp gọn gàng trong Sidebar dropdown kèm tìm kiếm nhanh.',
  },
  {
    id: 'software',
    label: 'Cài phần mềm hàng loạt',
    src: '/screenshots/software-installer.jpg',
    caption: 'Tích chọn nhiều phần mềm hoặc gói cài sẵn (Bundles), tự tải & cài ngầm không popup.',
  },
  {
    id: 'dark',
    label: 'Tiện ích & Dark Mode',
    src: '/screenshots/utilities-dark.jpg',
    caption: 'Xem mật khẩu Wi-Fi, kiểm tra dung lượng ổ đĩa, tối ưu Pin/Nguồn với giao diện tối dịu mắt.',
  },
];

const FEATURES = [
  {
    icon: Printer,
    title: 'Sửa lỗi máy in, âm thanh & mạng',
    desc: 'Reset Spooler (0x11b, 0x709, 0x7c), khôi phục Audiosrv, đo độ trễ Ping, đổi DNS nhanh và tối ưu mạng chỉ với 1 click.',
    color: 'bg-sky-50 text-sky-700 ring-sky-200/80',
  },
  {
    icon: Package,
    title: 'Cài phần mềm hàng loạt & Offline',
    desc: 'Chọn từng ứng dụng hoặc gói cài sẵn (Bundles) để tải & cài đặt ngầm tự động, không quảng cáo, hỗ trợ chạy Offline.',
    color: 'bg-indigo-50 text-indigo-700 ring-indigo-200/80',
  },
  {
    icon: Cpu,
    title: 'Trung tâm Driver WHQL & Backup',
    desc: 'Tự quét và cài driver WHQL qua Windows Update / Catalog, sao lưu theo mã Mainboard, Backup .VHDX nóng và tạo bộ WinPE.',
    color: 'bg-emerald-50 text-emerald-700 ring-emerald-200/80',
  },
  {
    icon: Usb,
    title: 'Tạo USB Boot & Tải ISO Microsoft',
    desc: 'Hỗ trợ UEFI/GPT (tự tách WIM), Legacy/MBR, Dual-Boot, Ventoy Multiboot và tải file ISO Windows 10/11 chính chủ.',
    color: 'bg-cyan-50 text-cyan-700 ring-cyan-200/80',
  },
  {
    icon: ShieldAlert,
    title: 'Gỡ bỏ Bloatware & Tối ưu hệ thống',
    desc: 'Loại bỏ ứng dụng Microsoft cài sẵn theo 3 mức (An toàn, Đề xuất, Mạnh mẽ), quản lý khởi chạy và dọn dẹp file tạm.',
    color: 'bg-amber-50 text-amber-800 ring-amber-200/80',
  },
  {
    icon: HardDrive,
    title: 'Công cụ IT Helpdesk chuyên sâu',
    desc: 'Đổi tên PC, Join Domain, kiểm tra bản quyền Win/Office, nâng cấp Home → Pro chính hãng, ký số và sửa Office/File lock.',
    color: 'bg-violet-50 text-violet-700 ring-violet-200/80',
  },
];

const STEPS = [
  {
    step: '1',
    title: 'Tải file cài đặt (.exe)',
    desc: 'Nhấn nút Tải về ở trên để nhận phiên bản chính thức mới nhất của QA AIO Tool.',
  },
  {
    step: '2',
    title: 'Cài đặt và mở sử dụng ngay',
    desc: 'Chạy file setup.exe để cài đặt. Ứng dụng mở bình thường và chỉ xin quyền Admin 1 lần/phiên khi bạn dùng tác vụ hệ thống.',
  },
  {
    step: '3',
    title: 'Chọn nhóm công cụ & xử lý',
    desc: 'Mở nhanh các nhóm trong Sidebar dropdown hoặc nhấn tìm kiếm để sửa lỗi, cài đặt và tối ưu chỉ với 1 click.',
  },
];

export function LandingPage() {
  const [release, setRelease] = useState<UpdateCheckResponse['latest']>(() =>
    readCachedJson<UpdateCheckResponse['latest']>(RELEASE_CACHE_KEY)
  );
  const [loading, setLoading] = useState(() => !readCachedJson(RELEASE_CACHE_KEY));
  const [copiedSha, setCopiedSha] = useState(false);
  const [screens, setScreens] = useState<LandingScreenshotItem[]>(() => {
    const cached = readCachedJson<LandingScreenshotItem[]>(SCREENS_CACHE_KEY);
    return Array.isArray(cached) && cached.length > 0 ? cached : DEFAULT_SCREENS;
  });
  const [activeScreenId, setActiveScreenId] = useState<string>(() => {
    const cached = readCachedJson<LandingScreenshotItem[]>(SCREENS_CACHE_KEY);
    return Array.isArray(cached) && cached.length > 0 ? cached[0].id : DEFAULT_SCREENS[0].id;
  });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType>(null);

  const activeScreen =
    screens.find((s) => s.id === activeScreenId) ?? screens[0] ?? DEFAULT_SCREENS[0];
  const changelogLines = parseChangelogLines(release?.changelog);

  // Close lightbox on Escape and lock background body scroll
  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightboxOpen]);

  // Load latest release & dynamic screenshots (stale-while-revalidate to avoid F5 flicker)
  useEffect(() => {
    let active = true;
    (async () => {
      const [relRes, scrRes] = await Promise.allSettled([
        apiFetch<UpdateCheckResponse>('/releases/latest?platform=windows-x86_64', {
          skipAuth: true,
          skipUnauthorizedRedirect: true,
        }),
        apiFetch<{ data: LandingScreenshotItem[] }>('/site/screenshots', {
          skipAuth: true,
          skipUnauthorizedRedirect: true,
        }),
      ]);

      if (!active) return;

      if (relRes.status === 'fulfilled' && relRes.value.latest) {
        const nextRelease = relRes.value.latest;
        setRelease((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(nextRelease)) return prev;
          writeCachedJson(RELEASE_CACHE_KEY, nextRelease);
          return nextRelease;
        });
      }
      if (
        scrRes.status === 'fulfilled' &&
        Array.isArray(scrRes.value.data) &&
        scrRes.value.data.length > 0
      ) {
        const nextScreens = scrRes.value.data;
        setScreens((prev) => {
          if (JSON.stringify(prev) === JSON.stringify(nextScreens)) return prev;
          writeCachedJson(SCREENS_CACHE_KEY, nextScreens);
          setActiveScreenId((curId) =>
            nextScreens.some((s) => s.id === curId) ? curId : nextScreens[0].id
          );
          return nextScreens;
        });
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Track page view once per browser tab session
  useEffect(() => {
    try {
      if (sessionStorage.getItem(VISIT_TRACK_KEY)) return;
      sessionStorage.setItem(VISIT_TRACK_KEY, '1');
    } catch {
      // ignore storage errors
    }
    void apiFetch('/site/events', {
      method: 'POST',
      skipAuth: true,
      skipUnauthorizedRedirect: true,
      body: { event_type: 'page_view', path: '/' },
    }).catch(() => {
      // ignore tracking errors
    });
  }, []);

  const handleDownloadClick = useCallback(() => {
    void apiFetch('/site/events', {
      method: 'POST',
      skipAuth: true,
      skipUnauthorizedRedirect: true,
      body: {
        event_type: 'download_click',
        path: '/',
        version: release?.version ?? null,
      },
    }).catch(() => {
      // ignore tracking errors
    });
  }, [release?.version]);

  const downloadHref = release?.download_url
    ? normalizeGithubReleaseAssetUrl(release.download_url)
    : GITHUB_RELEASES_URL;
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
      {/* Keyboard Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-sky-400"
      >
        Chuyển đến nội dung chính
      </a>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            to="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
              if (window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname);
              }
            }}
            aria-label="QA AIO Tool — Về đầu trang"
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
          >
            <img
              src="/qa-logo.png"
              alt="QA Labs"
              draggable={false}
              className="h-8 w-auto select-none object-contain"
            />
            <span className="text-lg font-extrabold tracking-tight text-slate-900">
              AIO Tool
            </span>
          </Link>

          <nav aria-label="Điều hướng chính" className="flex items-center gap-2 sm:gap-5">
            <a
              href="#features"
              className="hidden rounded-lg px-2 py-1 text-sm font-semibold text-slate-600 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:inline"
            >
              Tính năng
            </a>
            <a
              href="#guide"
              className="hidden rounded-lg px-2 py-1 text-sm font-semibold text-slate-600 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:inline"
            >
              Hướng dẫn
            </a>
            <a
              href={downloadHref}
              target="_blank"
              rel="noreferrer"
              onClick={handleDownloadClick}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 sm:px-4 sm:py-2 sm:text-sm"
            >
              <Download className="h-4 w-4" />
              <span>Tải về</span>
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content" className="relative overflow-x-clip">
        {/* Global Subtle Ambient Background */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="ambient-dot-field absolute inset-0 opacity-70" />
          <div className="ambient-orb-a absolute -top-28 left-[10%] h-[32rem] w-[32rem] rounded-full" />
          <div className="ambient-orb-b absolute -top-20 right-[8%] h-[34rem] w-[34rem] rounded-full" />
          <div className="ambient-orb-c absolute left-1/2 top-[38%] h-[30rem] w-[40rem] -translate-x-1/2 rounded-full" />
        </div>

        {/* Hero */}
        <section className="relative z-10 overflow-hidden px-4 pb-14 pt-12 sm:px-6 sm:pb-20 sm:pt-18">

          <div className="relative mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-200/90 bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-sky-800 tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-600" />
              <span>
                {loading
                  ? 'Windows 10 / 11 (64-bit) · Miễn phí cho IT Helpdesk'
                  : release
                    ? `Phiên bản mới nhất v${release.version} · Windows 10/11 (64-bit)`
                    : 'Windows 10 / 11 (64-bit) · Miễn phí cho IT Helpdesk'}
              </span>
            </div>

            <h1 className="mx-auto mt-6 text-balance text-3xl font-extrabold leading-[1.18] tracking-[-0.025em] text-slate-900 sm:text-5xl sm:leading-[1.15]">
              Bộ công cụ sửa lỗi &amp; tối ưu{' '}
              <span className="text-[#2b6cb0]">Windows</span> tất cả trong một
            </h1>

            <p className="mx-auto mt-5 max-w-[62ch] text-base leading-relaxed text-slate-600 sm:text-lg">
              Thiết kế tối ưu cho đội ngũ <strong className="font-bold text-slate-800">IT Helpdesk</strong>: sửa lỗi nhanh 1-Click, cài phần mềm hàng loạt, cập nhật driver WHQL, tạo USB Boot và tải ISO chính chủ Microsoft — hoàn toàn miễn phí.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href={downloadHref}
                target="_blank"
                rel="noreferrer"
                onClick={handleDownloadClick}
                className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#259eb0] via-[#4f62c9] to-[#9b59a3] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/20 transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 sm:w-auto sm:text-base tabular-nums"
              >
                <Download className="h-5 w-5" />
                <span>
                  {isDirectExe
                    ? `Tải QA AIO Tool v${release!.version} (.exe)`
                    : 'Tải QA AIO Tool cho Windows (.exe)'}
                </span>
              </a>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Tự động cập nhật (Auto-Update)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MonitorCheck className="h-4 w-4 text-sky-600" />
                Hỗ trợ Windows 10 / 11 x64
              </span>
              {release?.published_at && (
                <span>
                  Phát hành: {new Date(release.published_at).toLocaleDateString('vi-VN')}
                </span>
              )}
            </div>

            {release?.sha256 && (
              <div className="mx-auto mt-5 inline-flex max-w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs text-slate-600">
                <span className="shrink-0 font-bold text-slate-700">SHA-256:</span>
                <code className="truncate font-mono text-[11px] text-slate-700">
                  {release.sha256}
                </code>
                <button
                  type="button"
                  onClick={handleCopySha}
                  aria-label={copiedSha ? 'Đã sao chép mã SHA-256' : 'Sao chép mã SHA-256'}
                  className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  title="Sao chép SHA-256"
                >
                  {copiedSha ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            )}
          </div>
        </section>

        {/* App UI Preview Showcase */}
        {screens.length > 0 && (
          <section
            aria-label="Hình ảnh giao diện ứng dụng"
            className="relative z-10 mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-18"
          >
            <div
              role="tablist"
              aria-label="Chọn ảnh giao diện"
              className="mb-5 flex flex-wrap items-center justify-center gap-2"
            >
              {screens.map((screen) => {
                const active = screen.id === activeScreen.id;
                return (
                  <button
                    key={screen.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveScreenId(screen.id)}
                    className={`min-h-[38px] rounded-full px-4 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 sm:text-sm ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {screen.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="group relative mx-auto block w-full max-w-5xl overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl shadow-slate-300/45 ring-1 ring-slate-200/80 transition hover:ring-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 sm:rounded-3xl sm:p-2"
              aria-label={`Phóng to ảnh: ${activeScreen.label}`}
            >
              <img
                src={activeScreen.src}
                alt={activeScreen.label}
                className="aspect-video w-full rounded-xl object-cover sm:rounded-2xl"
              />
              <span className="absolute bottom-4 right-4 inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition group-hover:bg-slate-900">
                <ZoomIn className="h-3.5 w-3.5" />
                Phóng to
              </span>
            </button>

            <p className="mx-auto mt-3.5 max-w-[65ch] text-center text-xs leading-relaxed text-slate-600 sm:text-sm">
              {activeScreen.caption}
            </p>

            {screens.length > 1 && (
              <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-3">
                {screens.map((screen) => {
                  const active = screen.id === activeScreen.id;
                  return (
                    <button
                      key={`thumb-${screen.id}`}
                      type="button"
                      aria-label={`Xem ${screen.label}`}
                      aria-pressed={active}
                      onClick={() => setActiveScreenId(screen.id)}
                      className={`w-28 overflow-hidden rounded-xl border-2 bg-white p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 sm:w-40 ${
                        active
                          ? 'border-sky-600 shadow-sm'
                          : 'border-slate-200/70 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={screen.src}
                        alt={screen.label}
                        loading="lazy"
                        className="aspect-video w-full rounded-lg object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Features */}
        <section id="features" className="relative z-10 mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-balance text-2xl font-extrabold tracking-[-0.02em] text-slate-900 sm:text-3xl">
              Đầy đủ công cụ thực chiến trong 1 ứng dụng gọn nhẹ
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
              Giải quyết trọn vẹn các tác vụ hỗ trợ kỹ thuật Windows hằng ngày nhanh hơn và an toàn hơn.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc, color }) => (
              <article
                key={title}
                className="rounded-2xl border border-slate-200/90 bg-white p-6 transition hover:border-slate-300 hover:shadow-md hover:shadow-slate-200/60"
              >
                <div
                  className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Guide + Changelog */}
        <section
          id="guide"
          className="relative z-10 scroll-mt-16 border-t border-slate-200/80 bg-slate-50/85 px-4 py-14 backdrop-blur-[2px] sm:px-6 sm:py-20"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 lg:grid-cols-2">
            <div>
              <h2 className="text-2xl font-extrabold tracking-[-0.02em] text-slate-900">
                Cài đặt &amp; sử dụng cực đơn giản
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Chỉ mất chưa tới 1 phút để sẵn sàng xử lý sự cố trên mọi máy trạm Windows.
              </p>

              <ol className="mt-6 space-y-3.5">
                {STEPS.map((item) => (
                  <li
                    key={item.step}
                    className="flex items-start gap-4 rounded-2xl border border-slate-200/90 bg-white p-4"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white tabular-nums">
                      {item.step}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold tracking-tight text-slate-900 tabular-nums">
                    Có gì mới {release ? `ở v${release.version}` : 'trong bản phát hành'}?
                  </h2>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                    Mới nhất
                  </span>
                </div>

                <ul className="mt-4 max-h-64 space-y-2.5 overflow-y-auto rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  {changelogLines.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <a
                href={downloadHref}
                target="_blank"
                rel="noreferrer"
                onClick={handleDownloadClick}
                className="mt-6 inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2"
              >
                <Download className="h-4 w-4" />
                <span>Tải ngay QA AIO Tool</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-slate-200 bg-white/95 px-4 py-8 backdrop-blur-sm sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 text-xs text-slate-600">
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  if (window.location.hash) {
                    window.history.replaceState(null, '', window.location.pathname);
                  }
                }}
                aria-label="QA AIO Tool — Về đầu trang"
                className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                <img src="/qa-logo.png" alt="QA Labs" className="h-5 w-auto object-contain" />
                <span className="font-bold text-slate-800 hover:text-sky-600 transition">QA AIO Tool</span>
              </button>
              <span className="text-slate-500">· Windows 10/11 (64-bit)</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="min-h-[36px] rounded-lg px-2.5 font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                Điều khoản &amp; Miễn trừ
              </button>
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="min-h-[36px] rounded-lg px-2.5 font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                Chính sách riêng tư
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-1.5 border-t border-slate-100 pt-4 text-center text-xs text-slate-500 sm:flex-row sm:text-left">
            <span>Không phải sản phẩm chính thức của Microsoft. Miễn phí dành cho IT Helpdesk.</span>
            <span>
              © {new Date().getFullYear()} <span className="font-bold text-slate-700">QA Labs</span>. All rights reserved.
            </span>
          </div>
        </div>
      </footer>

      <LegalModal docType={legalDoc} onClose={() => setLegalDoc(null)} />

      {/* Lightbox Modal */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeScreen.label}
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Đóng ảnh phóng to"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="max-h-[90vh] w-full max-w-6xl" onClick={(e) => e.stopPropagation()}>
            <img
              src={activeScreen.src}
              alt={activeScreen.label}
              className="mx-auto max-h-[82vh] w-auto rounded-2xl shadow-2xl"
            />
            <p className="mt-3 text-center text-sm text-slate-200">
              {activeScreen.label} — {activeScreen.caption}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
