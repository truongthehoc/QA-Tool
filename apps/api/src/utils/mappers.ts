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

export function toAppReleasePublicDTO(release: AppRelease): AppReleasePublicDTO {
  return {
    version: release.version,
    platform: release.platform,
    changelog: release.changelog,
    download_url: normalizeGithubReleaseAssetUrl(release.downloadUrl),
    sha256: release.sha256,
    published_at: release.publishedAt.toISOString(),
  };
}

export function toAppReleaseAdminDTO(release: AppRelease): AppReleaseAdminDTO {
  return {
    ...toAppReleasePublicDTO(release),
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
