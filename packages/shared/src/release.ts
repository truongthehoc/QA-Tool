export interface AppReleasePublicDTO {
  version: string;
  platform: string;
  changelog: string | null;
  download_url: string;
  sha256: string | null;
  published_at: string;
}

export interface AppReleaseAdminDTO extends AppReleasePublicDTO {
  id: number;
  signature: string | null;
  force_update: boolean;
  is_published: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface UpdateCheckResponse {
  has_update: boolean;
  force_update: boolean;
  current_version: string;
  latest: AppReleasePublicDTO | null;
}

export interface TauriUpdaterResponse {
  version: string;
  notes: string;
  pub_date: string;
  url: string;
  signature: string;
}

export interface CreateAppReleaseRequest {
  version: string;
  platform?: string;
  changelog?: string | null;
  download_url: string;
  signature?: string | null;
  sha256?: string | null;
  force_update?: boolean;
  is_published?: boolean;
  published_at?: string;
}

export type UpdateAppReleaseRequest = Partial<CreateAppReleaseRequest>;
