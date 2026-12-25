import { env } from '../../config/env';
import { AppError } from '../../utils/errors';

interface ParsedGithubAssetUrl {
  owner: string;
  repo: string;
  tag: string;
  assetName: string;
}

interface GithubReleaseResponse {
  assets?: Array<{
    name: string;
    url: string;
  }>;
}

interface CachedRedirect {
  url: string;
  expiresAt: number;
}

const GITHUB_TIMEOUT_MS = 10_000;
const REDIRECT_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes (GitHub pre-signed URLs last ~5 min)
const redirectCache = new Map<string, CachedRedirect>();

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = GITHUB_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AppError(
        504,
        'GITHUB_TIMEOUT',
        'Hết thời gian chờ khi kết nối tới GitHub Release Asset API.'
      );
    }
    throw new AppError(
      502,
      'GITHUB_NETWORK_ERROR',
      'Không thể kết nối tới GitHub API để lấy liên kết tải tạm.'
    );
  } finally {
    clearTimeout(timer);
  }
}

function mapGithubHttpError(status: number, context: string): AppError {
  if (status === 401) {
    return new AppError(
      502,
      'GITHUB_AUTH_FAILED',
      'GITHUB_ASSETS_TOKEN không hợp lệ hoặc đã hết hạn.'
    );
  }
  if (status === 403) {
    return new AppError(
      502,
      'GITHUB_FORBIDDEN',
      'GITHUB_ASSETS_TOKEN thiếu quyền đọc Contents hoặc đã chạm giới hạn rate-limit GitHub API.'
    );
  }
  if (status === 404) {
    return new AppError(
      404,
      'GITHUB_ASSET_NOT_FOUND',
      'Không tìm thấy repository, tag hoặc file asset trên GitHub Releases.'
    );
  }
  return new AppError(
    502,
    'GITHUB_API_ERROR',
    `Không thể ${context} từ GitHub (HTTP ${status}).`
  );
}

/**
 * Parses a standard GitHub Releases download URL:
 * https://github.com/<owner>/<repo>/releases/download/<tag>/<assetName>
 */
function parseGithubReleaseDownloadUrl(rawUrl: string): ParsedGithubAssetUrl | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 6 || parts[2] !== 'releases' || parts[3] !== 'download') {
      return null;
    }
    return {
      owner: parts[0],
      repo: parts[1],
      tag: decodeURIComponent(parts[4]),
      assetName: decodeURIComponent(parts.slice(5).join('/')),
    };
  } catch {
    return null;
  }
}

function getCachedRedirect(key: string): string | null {
  const hit = redirectCache.get(key);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    redirectCache.delete(key);
    return null;
  }
  return hit.url;
}

function setCachedRedirect(key: string, url: string): void {
  // Keep cache bounded
  if (redirectCache.size >= 200) {
    const oldestKey = redirectCache.keys().next().value;
    if (oldestKey) redirectCache.delete(oldestKey);
  }
  redirectCache.set(key, {
    url,
    expiresAt: Date.now() + REDIRECT_CACHE_TTL_MS,
  });
}

/**
 * Resolves a short-lived pre-signed download URL for a private GitHub Release asset
 * using the server-side fine-grained read-only PAT so the PAT is never exposed to clients.
 */
export async function resolveDownloadRedirectUrl(
  downloadUrl: string,
  isPrivateRepo: boolean
): Promise<string> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(downloadUrl);
  } catch {
    throw new AppError(400, 'INVALID_DOWNLOAD_URL', 'URL tải xuống không hợp lệ.');
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new AppError(400, 'INVALID_DOWNLOAD_URL', 'Chỉ hỗ trợ URL tải xuống HTTPS.');
  }

  if (!isPrivateRepo) {
    return downloadUrl;
  }

  const cached = getCachedRedirect(downloadUrl);
  if (cached) {
    return cached;
  }

  if (!env.GITHUB_ASSETS_TOKEN) {
    throw new AppError(
      503,
      'GITHUB_TOKEN_NOT_CONFIGURED',
      'Server chưa cấu hình GITHUB_ASSETS_TOKEN để tải tài nguyên từ repo Private.'
    );
  }

  let apiAssetUrl: string | null = null;

  if (parsedUrl.hostname === 'api.github.com' && parsedUrl.pathname.includes('/releases/assets/')) {
    const parts = parsedUrl.pathname.split('/').filter(Boolean);
    const owner = parts[1]?.toLowerCase();
    if (env.allowedGithubOwners.length > 0 && owner && !env.allowedGithubOwners.includes(owner)) {
      throw new AppError(403, 'FORBIDDEN_GITHUB_OWNER', 'Repository không nằm trong danh sách cho phép.');
    }
    apiAssetUrl = downloadUrl;
  } else {
    const releaseAsset = parseGithubReleaseDownloadUrl(downloadUrl);
    if (!releaseAsset) {
      throw new AppError(
        400,
        'UNSUPPORTED_PRIVATE_ASSET_URL',
        'URL repo Private phải là link GitHub Release asset hợp lệ.'
      );
    }

    if (
      env.allowedGithubOwners.length > 0 &&
      !env.allowedGithubOwners.includes(releaseAsset.owner.toLowerCase())
    ) {
      throw new AppError(403, 'FORBIDDEN_GITHUB_OWNER', 'Repository không nằm trong danh sách cho phép.');
    }

    const releaseMetaUrl = `https://api.github.com/repos/${encodeURIComponent(
      releaseAsset.owner
    )}/${encodeURIComponent(releaseAsset.repo)}/releases/tags/${encodeURIComponent(releaseAsset.tag)}`;

    const metaRes = await fetchWithTimeout(releaseMetaUrl, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_ASSETS_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'it-support-tool-api',
      },
    });

    if (!metaRes.ok) {
      throw mapGithubHttpError(metaRes.status, 'lấy metadata release');
    }

    const releaseData = (await metaRes.json()) as GithubReleaseResponse;
    const matchedAsset = releaseData.assets?.find((asset) => asset.name === releaseAsset.assetName);
    if (!matchedAsset) {
      throw new AppError(
        404,
        'GITHUB_ASSET_NOT_FOUND',
        'Không tìm thấy file asset trong GitHub Release.'
      );
    }

    apiAssetUrl = matchedAsset.url;
  }

  const assetRes = await fetchWithTimeout(apiAssetUrl, {
    method: 'GET',
    redirect: 'manual',
    headers: {
      Authorization: `Bearer ${env.GITHUB_ASSETS_TOKEN}`,
      Accept: 'application/octet-stream',
      'User-Agent': 'it-support-tool-api',
    },
  });

  const location = assetRes.headers.get('location');
  if ((assetRes.status === 301 || assetRes.status === 302) && location) {
    if (!location.startsWith('https://')) {
      throw new AppError(
        502,
        'GITHUB_REDIRECT_ERROR',
        'Liên kết redirect từ GitHub không sử dụng HTTPS an toàn.'
      );
    }
    setCachedRedirect(downloadUrl, location);
    return location;
  }

  throw mapGithubHttpError(assetRes.status, 'tạo liên kết tải tạm');
}
