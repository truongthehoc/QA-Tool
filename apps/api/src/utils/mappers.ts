import type {
  AppRelease,
  InstallLog,
  Software,
  SoftwareBundle,
  SoftwareBundleItem,
  User,
} from '@prisma/client';
import type {
  AppReleaseAdminDTO,
  AppReleasePublicDTO,
  InstallLogDTO,
  SoftwareAdminDTO,
  SoftwareBundleAdminDTO,
  SoftwareBundlePublicDTO,
  SoftwarePublicDTO,
  UserDTO,
} from '@it-tool/shared';

export function toUserDTO(user: User): UserDTO {
  return {
    id: Number(user.id),
    username: user.username,
    email: user.email,
    role: user.role,
    is_active: user.isActive,
    last_login_at: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    created_at: user.createdAt.toISOString(),
    updated_at: user.updatedAt.toISOString(),
  };
}

export function toSoftwarePublicDTO(software: Software): SoftwarePublicDTO {
  return {
    id: Number(software.id),
    slug: software.slug,
    name: software.name,
    category: software.category,
    description: software.description,
    version: software.version,
    installer_type: software.installerType,
    download_url: software.downloadUrl,
    is_private_repo: software.isPrivateRepo,
    silent_args: software.silentArgs,
    sha256: software.sha256,
    file_size_mb: software.fileSizeMb !== null ? Number(software.fileSizeMb) : null,
    timeout_seconds: software.timeoutSeconds,
    icon_url: software.iconUrl,
    is_auto_install: software.isAutoInstall,
    detect_service_name: software.detectServiceName,
    detect_registry_key: software.detectRegistryKey,
    detect_exe_path: software.detectExePath,
    sort_order: software.sortOrder,
  };
}

export function toSoftwareAdminDTO(software: Software): SoftwareAdminDTO {
  return {
    ...toSoftwarePublicDTO(software),
    is_enabled: software.isEnabled,
    created_by: software.createdById !== null ? Number(software.createdById) : null,
    created_at: software.createdAt.toISOString(),
    updated_at: software.updatedAt.toISOString(),
  };
}

/** GitHub Releases renames spaces in uploaded asset filenames to dots (e.g. %20 -> .) */
export function normalizeGithubReleaseAssetUrl(url: string): string {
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

export const DEFAULT_PUBLIC_CHANGELOG =
  'Nâng cấp hệ thống nhằm tối ưu và nâng cao trải nghiệm người dùng.';

/**
 * Formats release changelog for end users (Website & Desktop Client):
 * - Keeps manually written Vietnamese notes intact.
 * - Filters raw English conventional git commit logs into concise Vietnamese system highlights.
 * - Falls back to DEFAULT_PUBLIC_CHANGELOG if no major system changes are found.
 */
export function formatPublicChangelog(raw: string | null | undefined): string {
  const text = (raw ?? '').trim();
  if (!text) return DEFAULT_PUBLIC_CHANGELOG;

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const commitPrefixRe = /^(?:[-*•]\s*)?(?:feat|fix|chore|refactor|perf|style|docs|test|build|ci)(?:\([^)]*\))?!?:\s*/i;
  const looksLikeGitLog =
    lines.length > 0 && lines.every((l) => commitPrefixRe.test(l));

  if (!looksLikeGitLog) {
    return text;
  }

  const highlights: string[] = [];
  const seen = new Set<string>();
  const add = (msg: string) => {
    if (!seen.has(msg)) {
      seen.add(msg);
      highlights.push(`- ${msg}`);
    }
  };

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (lower.includes('usb boot') || lower.includes('usb_boot')) {
      add('Bổ sung tính năng Tạo USB Boot Windows (UEFI/GPT tự tách WIM, Legacy/MBR, tùy chọn Bypass Windows 11).');
    } else if (lower.includes('driver')) {
      add('Nâng cấp Trung tâm Driver: quét & cài WHQL 1-Click, sao lưu theo mã Mainboard, cài LAN/Wi-Fi Offline và dọn dẹp an toàn.');
    } else if (lower.includes('relaunch_as_admin') || lower.includes('uac')) {
      add('Tối ưu cơ chế cấp quyền Administrator: mở ứng dụng nhanh và chỉ xin quyền 1 lần/phiên khi cần.');
    } else if (lower.includes('installmode') || lower.includes('permachine')) {
      add('Khắc phục lỗi cập nhật tự động ghi đè đúng thư mục cài đặt và đồng bộ biểu tượng Desktop.');
    } else if (lower.includes('utilities') || lower.includes('wi-fi')) {
      add('Cải thiện độ ổn định mục Tiện ích hằng ngày (Wi-Fi, tìm file nặng, gỡ ứng dụng, Pin & Nguồn).');
    } else if (lower.includes('support contact') || lower.includes('support-contact')) {
      add('Đồng bộ thông tin liên hệ hỗ trợ trực tiếp từ hệ thống quản trị (chế độ chỉ xem trên Client).');
    } else if (lower.includes('printer')) {
      add('Cải thiện công cụ chẩn đoán và sửa lỗi máy in hệ thống.');
    } else if (lower.includes('audio')) {
      add('Cải thiện công cụ sửa lỗi âm thanh hệ thống.');
    } else if (lower.includes('network') || lower.includes('dns')) {
      add('Cải thiện công cụ sửa lỗi mạng & DNS cục bộ.');
    } else if (lower.includes('domain') || lower.includes('rename')) {
      add('Bổ sung/cải thiện chức năng đổi tên PC và tham gia Domain.');
    } else if (lower.includes('backup') || lower.includes('restore')) {
      add('Nâng cấp tính năng sao lưu và khôi phục hệ thống.');
    } else if (lower.includes('license') || lower.includes('home')) {
      add('Cải thiện kiểm tra bản quyền Windows / Office.');
    }
  }

  return highlights.length > 0 ? highlights.join('\n') : DEFAULT_PUBLIC_CHANGELOG;
}

export function toAppReleasePublicDTO(release: AppRelease): AppReleasePublicDTO {
  return {
    version: release.version,
    platform: release.platform,
    changelog: formatPublicChangelog(release.changelog),
    download_url: normalizeGithubReleaseAssetUrl(release.downloadUrl),
    sha256: release.sha256,
    published_at: release.publishedAt.toISOString(),
  };
}

export function toAppReleaseAdminDTO(release: AppRelease): AppReleaseAdminDTO {
  return {
    ...toAppReleasePublicDTO(release),
    changelog: release.changelog,
    id: Number(release.id),
    signature: release.signature,
    force_update: release.forceUpdate,
    is_published: release.isPublished,
    created_by: release.createdById !== null ? Number(release.createdById) : null,
    created_at: release.createdAt.toISOString(),
    updated_at: release.updatedAt.toISOString(),
  };
}

export function toInstallLogDTO(log: InstallLog): InstallLogDTO {
  return {
    id: Number(log.id),
    software_id: log.softwareId !== null ? Number(log.softwareId) : null,
    software_name: log.softwareName,
    action_type: log.actionType,
    action_name: log.actionName,
    client_version: log.clientVersion,
    hostname: log.hostname,
    os_version: log.osVersion,
    ipv4: log.ipv4,
    status: log.status,
    exit_code: log.exitCode,
    duration_ms: log.durationMs,
    error_message: log.errorMessage,
    created_at: log.createdAt.toISOString(),
  };
}

type BundleWithItems = SoftwareBundle & {
  items: Array<SoftwareBundleItem & { software: Software }>;
};

export function toSoftwareBundlePublicDTO(bundle: BundleWithItems): SoftwareBundlePublicDTO {
  return {
    id: Number(bundle.id),
    slug: bundle.slug,
    name: bundle.name,
    description: bundle.description,
    icon_url: bundle.iconUrl,
    sort_order: bundle.sortOrder,
    softwares: bundle.items
      .filter((item) => item.software.isEnabled)
      .map((item) => toSoftwarePublicDTO(item.software)),
  };
}

export function toSoftwareBundleAdminDTO(bundle: BundleWithItems): SoftwareBundleAdminDTO {
  return {
    id: Number(bundle.id),
    slug: bundle.slug,
    name: bundle.name,
    description: bundle.description,
    icon_url: bundle.iconUrl,
    sort_order: bundle.sortOrder,
    is_enabled: bundle.isEnabled,
    created_by: bundle.createdById !== null ? Number(bundle.createdById) : null,
    created_at: bundle.createdAt.toISOString(),
    updated_at: bundle.updatedAt.toISOString(),
    softwares: bundle.items.map((item) => toSoftwareAdminDTO(item.software)),
  };
}
