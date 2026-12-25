import type { SoftwarePublicDTO } from './software';

export interface OfflineSoftwareItemDTO extends SoftwarePublicDTO {
  local_filename: string;
}

export interface OfflineBundleItemDTO {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon_url: string | null;
  sort_order: number;
  software_ids: number[];
}

export interface OfflineManifestDTO {
  schema_version: 1;
  generated_at: string;
  api_base_url: string | null;
  softwares: OfflineSoftwareItemDTO[];
  bundles: OfflineBundleItemDTO[];
}
