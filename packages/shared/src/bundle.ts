import type { SoftwareAdminDTO, SoftwarePublicDTO } from './software';

export interface SoftwareBundlePublicDTO {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  sort_order: number;
  softwares: SoftwarePublicDTO[];
}

export interface SoftwareBundleAdminDTO {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  sort_order: number;
  is_enabled: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  softwares: SoftwareAdminDTO[];
}

export interface CreateSoftwareBundleRequest {
  slug: string;
  name: string;
  description?: string | null;
  icon_url?: string | null;
  sort_order?: number;
  is_enabled?: boolean;
  software_ids?: number[];
}

export type UpdateSoftwareBundleRequest = Partial<CreateSoftwareBundleRequest>;
