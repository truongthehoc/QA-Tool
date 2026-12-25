export type ActionType = 'install' | 'printer_fix' | 'audio_fix' | 'update';

export type InstallStatus = 'success' | 'reboot_required' | 'failed' | 'timeout';

export interface InstallLogDTO {
  id: number;
  software_id: number | null;
  software_name: string | null;
  action_type: ActionType;
  action_name: string | null;
  client_version: string;
  hostname: string;
  os_version: string | null;
  ipv4: string | null;
  status: InstallStatus;
  exit_code: number | null;
  duration_ms: number | null;
  error_message: string | null;
  created_at: string;
}

export interface CreateInstallLogRequest {
  software_id?: number | null;
  software_name?: string | null;
  action_type?: ActionType;
  action_name?: string | null;
  client_version: string;
  hostname: string;
  os_version?: string | null;
  ipv4?: string | null;
  status: InstallStatus;
  exit_code?: number | null;
  duration_ms?: number | null;
  error_message?: string | null;
}
