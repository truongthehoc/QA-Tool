import { check } from '@tauri-apps/plugin-updater';
import type { AppReleasePublicDTO, DataResponse, UpdateCheckResponse } from '@it-tool/shared';
import { API_BASE_URL } from './logPayload';
import { isTauriRuntime } from './tauri';

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number;
  stage: 'checking' | 'downloading' | 'installing' | 'done';
}

const MIN_OFFICIAL_MAJOR = 1;

/** Only display official releases from v1.0.0 onward on the client. */
export function isOfficialRelease(version: string): boolean {
  const cleaned = version.trim().replace(/^v/i, '');
  const major = Number.parseInt(cleaned.split('.')[0] ?? '', 10);
  return Number.isFinite(major) && major >= MIN_OFFICIAL_MAJOR;
}

export async function fetchPublishedReleases(
  limit = 10,
  platform = 'windows-x86_64'
): Promise<AppReleasePublicDTO[]> {
  if (!API_BASE_URL) return [];
  try {
    const base = API_BASE_URL.replace(/\/+$/, '');
    const fetchLimit = Math.min(Math.max(limit, 30), 30);
    const params = new URLSearchParams({ platform, limit: String(fetchLimit) });
    const res = await fetch(`${base}/releases?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as DataResponse<AppReleasePublicDTO[]>;
    const list = Array.isArray(json.data) ? json.data : [];
    return list.filter((rel) => isOfficialRelease(rel.version)).slice(0, limit);
  } catch {
    return [];
  }
}

export async function checkLatestRelease(
  currentVersion: string,
  platform = 'windows-x86_64'
): Promise<UpdateCheckResponse> {
  if (!API_BASE_URL) {
    throw new Error('Chưa cấu hình VITE_API_BASE_URL trong apps/client/.env.');
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const params = new URLSearchParams({ current: currentVersion, platform });
  const res = await fetch(`${base}/releases/latest?${params.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`Không thể kiểm tra cập nhật (HTTP ${res.status}).`);
  }

  return (await res.json()) as UpdateCheckResponse;
}

/**
 * Uses `tauri-plugin-updater` to fetch `GET /updater/:target/:arch/:current_version`,
 * verify the `minisign` signature against `plugins.updater.pubkey` in `tauri.conf.json`,
 * download the installer, and install it silently.
 */
export async function downloadAndInstallSignedUpdate(
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<{ installed: boolean; version?: string }> {
  if (!isTauriRuntime()) {
    throw new Error('Tự động cập nhật chỉ hoạt động trong ứng dụng Desktop (Tauri).');
  }

  onProgress({ downloadedBytes: 0, totalBytes: null, percent: 0, stage: 'checking' });

  const update = await check();
  if (!update) {
    return { installed: false };
  }

  let downloadedBytes = 0;
  let totalBytes: number | null = null;

  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case 'Started':
        totalBytes = event.data.contentLength ?? null;
        downloadedBytes = 0;
        onProgress({ downloadedBytes, totalBytes, percent: 0, stage: 'downloading' });
        break;
      case 'Progress':
        downloadedBytes += event.data.chunkLength;
        const pct =
          totalBytes && totalBytes > 0
            ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
            : 0;
        onProgress({ downloadedBytes, totalBytes, percent: pct, stage: 'downloading' });
        break;
      case 'Finished':
        onProgress({
          downloadedBytes,
          totalBytes: totalBytes ?? downloadedBytes,
          percent: 100,
          stage: 'installing',
        });
        break;
    }
  });

  onProgress({
    downloadedBytes,
    totalBytes: totalBytes ?? downloadedBytes,
    percent: 100,
    stage: 'done',
  });

  return { installed: true, version: update.version };
}
