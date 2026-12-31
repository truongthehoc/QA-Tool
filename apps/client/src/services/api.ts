import type {
  CreateFeedbackRequest,
  CreateInstallLogRequest,
  DataResponse,
  DonateConfigDTO,
  OfflineManifestDTO,
  SoftwareBundlePublicDTO,
  SoftwarePublicDTO,
  SupportContactDTO,
} from '@it-tool/shared';
import { API_BASE_URL } from './logPayload';
import {
  loadMetadataCache,
  loadOfflineManifest,
  queuePendingLog,
  saveMetadataCache,
} from './tauri';

export type DataSource = 'online' | 'offline_manifest' | 'cache';

const REQUEST_TIMEOUT_MS = 5000;

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function readOfflineManifestParsed(): Promise<OfflineManifestDTO | null> {
  const raw = await loadOfflineManifest();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as OfflineManifestDTO;
  } catch {
    return null;
  }
}

export async function fetchSoftwaresWithSource(params?: {
  category?: string;
  q?: string;
  auto_install?: boolean;
}): Promise<{ items: SoftwarePublicDTO[]; source: DataSource }> {
  const filterItems = (list: SoftwarePublicDTO[]) => {
    let out = list;
    if (params?.category) {
      out = out.filter((s) => s.category === params.category);
    }
    if (params?.auto_install !== undefined) {
      out = out.filter((s) => s.is_auto_install === params.auto_install);
    }
    if (params?.q?.trim()) {
      const needle = params.q.trim().toLowerCase();
      out = out.filter(
        (s) =>
          s.name.toLowerCase().includes(needle) ||
          s.slug.toLowerCase().includes(needle) ||
          (s.description ?? '').toLowerCase().includes(needle)
      );
    }
    return out;
  };

  if (API_BASE_URL) {
    try {
      const base = API_BASE_URL.replace(/\/+$/, '');
      const query = new URLSearchParams();
      if (params?.category) query.set('category', params.category);
      if (params?.q) query.set('q', params.q);
      if (params?.auto_install !== undefined) {
        query.set('auto_install', params.auto_install ? 'true' : 'false');
      }
      const qs = query.toString();
      const url = `${base}/softwares${qs ? `?${qs}` : ''}`;

      const res = await fetchWithTimeout(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const json = (await res.json()) as DataResponse<SoftwarePublicDTO[]>;
        const items = Array.isArray(json.data) ? json.data : [];
        if (!params?.category && !params?.q && params?.auto_install === undefined) {
          void saveMetadataCache('softwares.json', JSON.stringify(items));
        }
        return { items, source: 'online' };
      }
    } catch {
      // Fallback to offline manifest or local cache below
    }
  }

  const manifest = await readOfflineManifestParsed();
  if (manifest && Array.isArray(manifest.softwares)) {
    return { items: filterItems(manifest.softwares), source: 'offline_manifest' };
  }

  const cached = await loadMetadataCache('softwares.json');
  if (cached) {
    try {
      const list = JSON.parse(cached) as SoftwarePublicDTO[];
      if (Array.isArray(list)) {
        return { items: filterItems(list), source: 'cache' };
      }
    } catch {
      // ignore invalid cache
    }
  }

  throw new Error(
    API_BASE_URL
      ? 'Không thể kết nối API và không tìm thấy offline_packages/manifest.json.'
      : 'Chưa cấu hình VITE_API_BASE_URL và không tìm thấy offline_packages/manifest.json.'
  );
}

export async function fetchSoftwares(params?: {
  category?: string;
  q?: string;
}): Promise<SoftwarePublicDTO[]> {
  const res = await fetchSoftwaresWithSource(params);
  return res.items;
}

export async function fetchBundlesWithSource(): Promise<{
  items: SoftwareBundlePublicDTO[];
  source: DataSource;
}> {
  if (API_BASE_URL) {
    try {
      const base = API_BASE_URL.replace(/\/+$/, '');
      const res = await fetchWithTimeout(`${base}/bundles`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (res.ok) {
        const json = (await res.json()) as DataResponse<SoftwareBundlePublicDTO[]>;
        const items = Array.isArray(json.data) ? json.data : [];
        void saveMetadataCache('bundles.json', JSON.stringify(items));
        return { items, source: 'online' };
      }
    } catch {
      // Fallback to offline manifest or cache
    }
  }

  const manifest = await readOfflineManifestParsed();
  if (manifest && Array.isArray(manifest.bundles) && Array.isArray(manifest.softwares)) {
    const swMap = new Map(manifest.softwares.map((sw) => [sw.id, sw]));
    const items: SoftwareBundlePublicDTO[] = manifest.bundles.map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.name,
      description: b.description,
      icon_url: b.icon_url,
      sort_order: b.sort_order,
      softwares: b.software_ids
        .map((id) => swMap.get(id))
        .filter((sw): sw is NonNullable<typeof sw> => Boolean(sw)),
    }));
    return { items, source: 'offline_manifest' };
  }

  const cached = await loadMetadataCache('bundles.json');
  if (cached) {
    try {
      const items = JSON.parse(cached) as SoftwareBundlePublicDTO[];
      if (Array.isArray(items)) {
        return { items, source: 'cache' };
      }
    } catch {
      // ignore invalid cache
    }
  }

  return { items: [], source: 'cache' };
}

export async function fetchAutoInstallAgents(): Promise<SoftwarePublicDTO[]> {
  try {
    const res = await fetchSoftwaresWithSource({ auto_install: true });
    return res.items;
  } catch {
    return [];
  }
}

export async function sendRemoteLogBestEffort(payload: CreateInstallLogRequest): Promise<void> {
  const serialized = JSON.stringify(payload);
  if (!API_BASE_URL) {
    await queuePendingLog(serialized);
    return;
  }

  try {
    const base = API_BASE_URL.replace(/\/+$/, '');
    const res = await fetchWithTimeout(`${base}/logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: serialized,
    });
    if (!res.ok && res.status >= 500) {
      await queuePendingLog(serialized);
    }
  } catch {
    await queuePendingLog(serialized);
  }
}

function resolveApiAssetUrl(url: string): string {
  if (!url || !url.startsWith('/')) return url;
  if (!API_BASE_URL) return url;
  try {
    const origin = new URL(API_BASE_URL).origin;
    return `${origin}${url}`;
  } catch {
    return url;
  }
}

export async function fetchDonateConfig(): Promise<DonateConfigDTO | null> {
  const normalize = (cfg: DonateConfigDTO): DonateConfigDTO => ({
    ...cfg,
    items: Array.isArray(cfg.items)
      ? cfg.items.map((item) => ({
          ...item,
          qr_url: resolveApiAssetUrl(item.qr_url),
        }))
      : [],
  });

  if (API_BASE_URL) {
    try {
      const base = API_BASE_URL.replace(/\/+$/, '');
      const res = await fetchWithTimeout(`${base}/site/donate`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const json = (await res.json()) as DataResponse<DonateConfigDTO>;
        const data = normalize(json.data);
        void saveMetadataCache('donate.json', JSON.stringify(data));
        return data;
      }
    } catch {
      // fallback to cache below
    }
  }

  const cached = await loadMetadataCache('donate.json');
  if (cached) {
    try {
      return normalize(JSON.parse(cached) as DonateConfigDTO);
    } catch {
      // ignore invalid cache
    }
  }

  return null;
}

export async function fetchSupportContact(): Promise<SupportContactDTO | null> {
  if (API_BASE_URL) {
    try {
      const base = API_BASE_URL.replace(/\/+$/, '');
      const res = await fetchWithTimeout(`${base}/site/support-contact`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const json = (await res.json()) as DataResponse<SupportContactDTO>;
        const data: SupportContactDTO = {
          name: json.data?.name ?? '',
          phone: json.data?.phone ?? '',
          email: json.data?.email ?? '',
          note: json.data?.note ?? '',
        };
        void saveMetadataCache('support_contact.json', JSON.stringify(data));
        return data;
      }
    } catch {
      // fallback to cache below
    }
  }

  const cached = await loadMetadataCache('support_contact.json');
  if (cached) {
    try {
      return JSON.parse(cached) as SupportContactDTO;
    } catch {
      // ignore invalid cache
    }
  }

  return null;
}

export async function submitFeedback(payload: CreateFeedbackRequest): Promise<{ ok: boolean; id: number | null }> {
  if (!API_BASE_URL) {
    throw new Error('Chưa cấu hình máy chủ API để gửi góp ý.');
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const res = await fetchWithTimeout(`${base}/feedback`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    let message = 'Không gửi được góp ý. Vui lòng thử lại sau.';
    try {
      const json = (await res.json()) as { error?: { message?: string } };
      if (json?.error?.message) message = json.error.message;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }

  return (await res.json()) as { ok: boolean; id: number | null };
}

