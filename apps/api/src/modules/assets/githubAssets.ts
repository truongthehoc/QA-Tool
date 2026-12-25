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

/**
 * Resolves a short-lived pre-signed download URL for a private GitHub Release asset
 * using the server-side fine-grained read-only PAT so the PAT is never exposed to clients.
 */
export async function resolveDownloadRedirectUrl(
  downloadUrl: string,
  isPrivateRepo: boolean
): Promise<string> {
  const parsedUrl = new URL(downloadUrl);
  if (parsedUrl.protocol !== 'https:') {
    throw new AppError(400, 'INVALID_DOWNLOAD_URL', 'Chỉ hỗ trợ URL tải xuống HTTPS.');
  }

  if (!isPrivateRepo) {
    return downloadUrl;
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

    const metaRes = await fetch(releaseMetaUrl, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_ASSETS_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'it-support-tool-api',
      },
    });

    if (!metaRes.ok) {
      throw new AppError(
        502,
        'GITHUB_API_ERROR',
        `Không thể lấy metadata release từ GitHub (HTTP ${metaRes.status}).`
      );
    }

    const releaseData = (await metaRes.json()) as GithubReleaseResponse;
    const matchedAsset = releaseData.assets?.find((asset) => asset.name === releaseAsset.assetName);
    if (!matchedAsset) {
      throw new AppError(404, 'GITHUB_ASSET_NOT_FOUND', 'Không tìm thấy file asset trong GitHub Release.');
    }

    apiAssetUrl = matchedAsset.url;
  }

  const assetRes = await fetch(apiAssetUrl, {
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
    return location;
  }

  throw new AppError(
    502,
    'GITHUB_REDIRECT_ERROR',
    `Không thể tạo liên kết tải tạm từ GitHub (HTTP ${assetRes.status}).`
  );
}
