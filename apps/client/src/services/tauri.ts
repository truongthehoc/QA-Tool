import { invoke } from '@tauri-apps/api/core';
import type {
  ActionResult,
  AppConfig,
  CleanupRequest,
  CleanupResult,
  LicenseActionResult,
  LicenseInfo,
  LocalLogEntry,
  NetFxVersionStatus,
  PrinterHealthResponse,
  StartInstallQueueRequest,
  StartupItem,
  SystemInfoResponse,
  ToggleResult,
  ToolActionResult,
  WindowsToggleItem,
} from '../types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function assertTauri(): void {
  if (!isTauriRuntime()) {
    throw new Error(
      'Đang chạy ngoài môi trường Tauri Desktop. Hãy dùng `pnpm --filter @it-tool/client tauri:dev` để thao tác với Windows.'
    );
  }
}

export async function checkIsAdmin(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('check_is_admin');
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return '0.3.0';
  return invoke<string>('get_app_version');
}

export async function getSystemInfo(): Promise<SystemInfoResponse> {
  assertTauri();
  return invoke<SystemInfoResponse>('get_system_info');
}

export async function getPrinterServiceStatus(): Promise<PrinterHealthResponse> {
  assertTauri();
  return invoke<PrinterHealthResponse>('get_printer_service_status');
}

export async function resetPrintSpooler(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('reset_print_spooler');
}

export async function fixLanPrinterErrors(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('fix_lan_printer_errors');
}

export async function checkRepairServices(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('check_repair_services');
}

export async function openDevicesPrinters(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('open_devices_printers');
}

export async function restartLanServices(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('restart_lan_services');
}

export async function fixPrinterErrorCode(code: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('fix_printer_error_code', { code });
}

export async function getAppConfig(): Promise<AppConfig> {
  if (!isTauriRuntime()) {
    return {
      theme: 'system',
      seasonal_theme: 'auto',
      compact_mode: false,
      last_checked_api: null,
    };
  }
  return invoke<AppConfig>('get_app_config');
}

export async function saveAppConfig(config: AppConfig): Promise<AppConfig> {
  if (!isTauriRuntime()) return config;
  return invoke<AppConfig>('save_app_config', { config });
}

export async function getRecentLogs(limit = 100): Promise<LocalLogEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LocalLogEntry[]>('get_recent_logs', { limit });
}

export async function clearLocalLogs(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>('clear_local_logs');
}

export async function openAppDataDir(): Promise<string> {
  assertTauri();
  return invoke<string>('open_appdata_dir');
}

export async function openBackupsDir(): Promise<string> {
  assertTauri();
  return invoke<string>('open_backups_dir');
}

export async function startInstallQueue(request: StartInstallQueueRequest): Promise<void> {
  assertTauri();
  return invoke<void>('start_install_queue', { request });
}

export async function cancelInstallQueue(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('cancel_install_queue');
}

export async function getInstallQueueRunning(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>('get_install_queue_running');
}

export async function openProgramsAndFeatures(): Promise<void> {
  assertTauri();
  return invoke<void>('open_programs_and_features');
}

export async function getWindowsToggles(): Promise<WindowsToggleItem[]> {
  assertTauri();
  return invoke<WindowsToggleItem[]>('get_windows_toggles');
}

export async function setWindowsToggle(key: string, enabled: boolean): Promise<ToggleResult> {
  assertTauri();
  return invoke<ToggleResult>('set_windows_toggle', { key, enabled });
}

export async function getStartupItems(): Promise<StartupItem[]> {
  assertTauri();
  return invoke<StartupItem[]>('get_startup_items');
}

export async function setStartupItemEnabled(
  scope: string,
  name: string,
  enabled: boolean
): Promise<ToggleResult> {
  assertTauri();
  return invoke<ToggleResult>('set_startup_item_enabled', { scope, name, enabled });
}

export async function runCleanup(req: CleanupRequest): Promise<CleanupResult> {
  assertTauri();
  return invoke<CleanupResult>('run_cleanup', { req });
}

export async function openDiskCleanup(): Promise<void> {
  assertTauri();
  return invoke<void>('open_disk_cleanup');
}

export async function openDefragGui(): Promise<void> {
  assertTauri();
  return invoke<void>('open_defrag_gui');
}

export async function getNetFxStatus(): Promise<NetFxVersionStatus[]> {
  assertTauri();
  return invoke<NetFxVersionStatus[]>('get_netfx_status');
}

export async function installNetFx(id: string): Promise<ToolActionResult> {
  assertTauri();
  return invoke<ToolActionResult>('install_netfx', { id });
}

export async function getWindowsLicenseInfo(): Promise<LicenseInfo> {
  assertTauri();
  return invoke<LicenseInfo>('get_windows_license_info');
}

export async function activateWindowsKey(productKey: string): Promise<LicenseActionResult> {
  assertTauri();
  return invoke<LicenseActionResult>('activate_windows_key', { productKey });
}

export async function backupLicenseInfo(): Promise<LicenseActionResult> {
  assertTauri();
  return invoke<LicenseActionResult>('backup_license_info');
}

export async function clearCurrentProductKey(): Promise<LicenseActionResult> {
  assertTauri();
  return invoke<LicenseActionResult>('clear_current_product_key');
}

export async function openActivationSettings(): Promise<void> {
  assertTauri();
  return invoke<void>('open_activation_settings');
}
