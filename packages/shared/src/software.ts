export type InstallerType = 'exe' | 'msi' | 'zip' | 'clickonce' | 'bat';

export interface SoftwarePublicDTO {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string | null;
  version: string;
  installer_type: InstallerType;
  download_url: string;
  is_private_repo: boolean;
  silent_args: string;
  sha256: string | null;
  file_size_mb: number | null;
  timeout_seconds: number;
  icon_url: string | null;
  is_auto_install: boolean;
  detect_service_name: string | null;
  detect_registry_key: string | null;
  detect_exe_path: string | null;
  sort_order: number;
}

export interface SoftwareAdminDTO extends SoftwarePublicDTO {
  is_enabled: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface CreateSoftwareRequest {
  slug: string;
  name: string;
  category: string;
  description?: string | null;
  version: string;
  installer_type?: InstallerType;
  download_url: string;
  is_private_repo?: boolean;
  silent_args?: string;
  sha256?: string | null;
  file_size_mb?: number | null;
  timeout_seconds?: number;
  icon_url?: string | null;
  is_auto_install?: boolean;
  detect_service_name?: string | null;
  detect_registry_key?: string | null;
  detect_exe_path?: string | null;
  sort_order?: number;
  is_enabled?: boolean;
}

export type UpdateSoftwareRequest = Partial<CreateSoftwareRequest>;
