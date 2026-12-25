import type { DataResponse, SoftwarePublicDTO } from '@it-tool/shared';
import { API_BASE_URL } from './logPayload';

export async function fetchSoftwares(params?: {
  category?: string;
  q?: string;
}): Promise<SoftwarePublicDTO[]> {
  if (!API_BASE_URL) {
    throw new Error(
      'Chưa cấu hình VITE_API_BASE_URL trong apps/client/.env (xem .env.example).'
    );
  }

  const base = API_BASE_URL.replace(/\/+$/, '');
  const query = new URLSearchParams();
  if (params?.category) query.set('category', params.category);
  if (params?.q) query.set('q', params.q);
  const qs = query.toString();
  const url = `${base}/softwares${qs ? `?${qs}` : ''}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) detail = body.error.message;
    } catch {
      // ignore json parse error
    }
    throw new Error(`Không thể tải danh sách phần mềm: ${detail}`);
  }

  const json = (await res.json()) as DataResponse<SoftwarePublicDTO[]>;
  return Array.isArray(json.data) ? json.data : [];
}
