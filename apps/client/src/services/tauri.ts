import { invoke } from '@tauri-apps/api/core';
import type {
  ActionResult,
  ActiveNetworkAdapter,
  AgentCheckItem,
  AgentDetectRequest,
  AppConfig,
  AudioHealthResponse,
  BackupOverview,
  BloatwareAppItem,
  CertificateItem,
  CleanupRequest,
  CleanupResult,
  ComputerIdentity,
  CreateBootUsbRequest,
  DiskSmartItem,
  DiskUsageReport,
  DriverBackupInfo,
  DriverCleanupOverview,
  DriverScanResult,
  DriverUpdatesCheckResult,
  HealthCheckItem,
  InstalledAppItem,
  IsoInspectResult,
  IsoStorageInfo,
  LicenseActionResult,
  LicenseInfo,
  LocalLogEntry,
  MsIsoDownloadResult,
  MsIsoLanguageItem,
  NetFxVersionStatus,
  OfficeLicenseInfo,
  OfflineStatusResponse,
  PingResult,
  PowerStatus,
  PrinterHealthResponse,
  RemoteSupportStatus,
  SavedWifiProfile,
  StartInstallQueueRequest,
  StartupItem,
  SystemInfoResponse,
  ToggleResult,
  ToolActionResult,
  UsbDriveItem,
  UsbIsoFileItem,
  WindowsImageOverview,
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

export async function relaunchAsAdmin(): Promise<void> {
  assertTauri();
  return invoke<void>('relaunch_as_admin');
}

export async function getAppVersion(): Promise<string> {
  if (!isTauriRuntime()) return '1.0.0';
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
      ui_mode: 'pro',
      font_scale: 100,
      it_contact_name: null,
      it_contact_phone: null,
      it_contact_email: null,
      it_contact_note: null,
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

export async function getAudioServiceStatus(): Promise<AudioHealthResponse> {
  assertTauri();
  return invoke<AudioHealthResponse>('get_audio_service_status');
}

export async function restartAudioServices(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('restart_audio_services');
}

export async function scanAudioDevices(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('scan_audio_devices');
}

export async function runAudioTroubleshooter(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('run_audio_troubleshooter');
}

export async function openAudioUtility(
  target: 'settings' | 'control' | 'mixer' | 'devmgmt'
): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('open_audio_utility', { target });
}

export async function checkAgents(items: AgentDetectRequest[]): Promise<AgentCheckItem[]> {
  if (!isTauriRuntime() || items.length === 0) return [];
  return invoke<AgentCheckItem[]>('check_agents', { items });
}

export async function getOfflineStatus(): Promise<OfflineStatusResponse> {
  if (!isTauriRuntime()) {
    return {
      has_offline_packages: false,
      has_manifest: false,
      manifest_software_count: 0,
      pending_logs_count: 0,
      packages_dir: '',
    };
  }
  return invoke<OfflineStatusResponse>('get_offline_status');
}

export async function loadOfflineManifest(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>('load_offline_manifest');
}

export async function saveMetadataCache(filename: string, content: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>('save_metadata_cache', { filename, content });
}

export async function loadMetadataCache(filename: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>('load_metadata_cache', { filename });
}

export async function flushPendingLogs(apiBaseUrl: string): Promise<number> {
  if (!isTauriRuntime() || !apiBaseUrl.trim()) return 0;
  return invoke<number>('flush_pending_logs', { apiBaseUrl });
}

export async function queuePendingLog(payloadJson: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>('queue_pending_log', { payloadJson });
}

export async function getOfficeLicenseInfo(): Promise<OfficeLicenseInfo> {
  assertTauri();
  return invoke<OfficeLicenseInfo>('get_office_license_info');
}

export async function getDigitalCertificates(): Promise<CertificateItem[]> {
  assertTauri();
  return invoke<CertificateItem[]>('get_digital_certificates');
}

export async function cleanBrowserCache(targets: string[]): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('clean_browser_cache', { targets });
}

export async function resetProxyAndTls(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('reset_proxy_and_tls');
}

export async function openCertManager(): Promise<void> {
  assertTauri();
  return invoke<void>('open_cert_manager');
}

export async function openInternetOptions(): Promise<void> {
  assertTauri();
  return invoke<void>('open_internet_options');
}

export async function flushDns(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('flush_dns');
}

export async function renewDhcp(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('renew_dhcp');
}

export async function resetWinsockTcpip(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('reset_winsock_tcpip');
}

export async function checkNetworkConnectivity(apiHost?: string | null): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('check_network_connectivity', {
    apiHost: apiHost ?? null,
  });
}

export async function openNetworkConnections(): Promise<void> {
  assertTauri();
  return invoke<void>('open_network_connections');
}

export async function getActiveNetworkDetails(): Promise<ActiveNetworkAdapter[]> {
  assertTauri();
  return invoke<ActiveNetworkAdapter[]>('get_active_network_details');
}

export async function pingHost(target: string, count = 4): Promise<PingResult> {
  assertTauri();
  return invoke<PingResult>('ping_host', { target, count });
}

export async function setAdapterDns(options: {
  interfaceIndex: number;
  mode: 'dhcp' | 'static';
  primary?: string | null;
  secondary?: string | null;
}): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_adapter_dns', {
    interfaceIndex: options.interfaceIndex,
    mode: options.mode,
    primary: options.primary ?? null,
    secondary: options.secondary ?? null,
  });
}

export async function optimizeNetwork(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('optimize_network');
}

export async function closeHungOfficeProcesses(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('close_hung_office_processes');
}

export async function cleanOfficeCache(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('clean_office_cache');
}

export async function checkFolderAccess(targetPath: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('check_folder_access', { targetPath });
}

export async function openOfficeSafeMode(app: 'word' | 'excel' | 'outlook'): Promise<void> {
  assertTauri();
  return invoke<void>('open_office_safe_mode', { app });
}

export async function getQuickHealthCheck(): Promise<HealthCheckItem[]> {
  assertTauri();
  return invoke<HealthCheckItem[]>('get_quick_health_check');
}

export async function syncWindowsTime(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('sync_windows_time');
}

export async function getDiskSmartStatus(): Promise<DiskSmartItem[]> {
  assertTauri();
  return invoke<DiskSmartItem[]>('get_disk_smart_status');
}

export async function resetWindowsUpdate(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('reset_windows_update');
}

export async function runSfcScan(): Promise<void> {
  assertTauri();
  return invoke<void>('run_sfc_scan');
}

export async function runDismRestore(): Promise<void> {
  assertTauri();
  return invoke<void>('run_dism_restore');
}

export async function getRemoteSupportStatus(): Promise<RemoteSupportStatus> {
  assertTauri();
  return invoke<RemoteSupportStatus>('get_remote_support_status');
}

export async function launchRemoteTool(toolId: string): Promise<void> {
  assertTauri();
  return invoke<void>('launch_remote_tool', { toolId });
}

export async function setRdpEnabled(enabled: boolean): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_rdp_enabled', { enabled });
}

export async function upgradeWindowsHomeToPro(
  productKey: string | null,
  useGenericUpgradeKey: boolean
): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('upgrade_windows_home_to_pro', {
    productKey,
    useGenericUpgradeKey,
  });
}

export async function exportHomeToProScript(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('export_home_to_pro_script');
}

export async function scanSystemDrivers(): Promise<DriverScanResult> {
  assertTauri();
  return invoke<DriverScanResult>('scan_system_drivers');
}

export async function checkDriverUpdates(): Promise<DriverUpdatesCheckResult> {
  assertTauri();
  return invoke<DriverUpdatesCheckResult>('check_driver_updates');
}

export async function installDriverUpdates(updateIds: string[]): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('install_driver_updates', { updateIds });
}

export async function getDriverBackupInfo(): Promise<DriverBackupInfo> {
  assertTauri();
  return invoke<DriverBackupInfo>('get_driver_backup_info');
}

export async function backupActiveDrivers(destinationRoot?: string | null): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('backup_active_drivers', {
    destinationRoot: destinationRoot ?? null,
  });
}

export async function restoreDriversFromFolder(folderPath: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('restore_drivers_from_folder', { folderPath });
}

export async function scanCleanupCandidates(): Promise<DriverCleanupOverview> {
  assertTauri();
  return invoke<DriverCleanupOverview>('scan_cleanup_candidates');
}

export async function cleanupOldDrivers(publishedNames: string[]): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('cleanup_old_drivers', { publishedNames });
}

export async function removeGhostDevices(instanceIds: string[]): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('remove_ghost_devices', { instanceIds });
}

export async function setDriverUpdatePolicy(
  blockVga: boolean,
  blockAll: boolean
): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_driver_update_policy', { blockVga, blockAll });
}

export async function openDriverUtility(utility: string): Promise<void> {
  assertTauri();
  return invoke<void>('open_driver_utility', { utility });
}

export async function restartPnpDevice(instanceId: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('restart_pnp_device', { instanceId });
}

export async function updateDriverViaCatalog(
  deviceName: string,
  hardwareId: string
): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('update_driver_via_catalog', { deviceName, hardwareId });
}

export async function getBackupOverview(): Promise<BackupOverview> {
  assertTauri();
  return invoke<BackupOverview>('get_backup_overview');
}

export async function createRestorePoint(description?: string | null): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('create_restore_point', { description: description ?? null });
}

export async function createStandardBackup(options: {
  targetDrive: string;
  includeDrivers: boolean;
  includeWifi: boolean;
  includeLicense: boolean;
}): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('create_standard_backup', options);
}

export async function createSystemImageBackup(targetDrive: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('create_system_image_backup', { targetDrive });
}

export async function openBackupUtility(target: string): Promise<void> {
  assertTauri();
  return invoke<void>('open_backup_utility', { target });
}

export async function getWindowsImageOverview(): Promise<WindowsImageOverview> {
  assertTauri();
  return invoke<WindowsImageOverview>('get_windows_image_overview');
}

export async function createVhdxBackup(options: {
  targetDrive: string;
  customName?: string | null;
  disk2vhdExe?: string | null;
}): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('create_vhdx_backup', {
    targetDrive: options.targetDrive,
    customName: options.customName ?? null,
    disk2vhdExe: options.disk2vhdExe ?? null,
  });
}

export async function exportWimWinpeKit(options: {
  targetDrive: string;
  customName?: string | null;
}): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('export_wim_winpe_kit', {
    targetDrive: options.targetDrive,
    customName: options.customName ?? null,
  });
}

export async function deleteWindowsBackupFile(filePath: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('delete_windows_backup_file', { filePath });
}

export async function readBackupMetadataApps(metadataPath: string): Promise<string[]> {
  assertTauri();
  return invoke<string[]>('read_backup_metadata_apps', { metadataPath });
}

export async function openDisk2vhdDownload(): Promise<void> {
  assertTauri();
  return invoke<void>('open_disk2vhd_download');
}

export async function getComputerIdentity(): Promise<ComputerIdentity> {
  assertTauri();
  return invoke<ComputerIdentity>('get_computer_identity');
}

export async function renameComputer(newName: string, restartNow: boolean): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('rename_computer', { newName, restartNow });
}

export async function joinDomain(options: {
  domainName: string;
  username: string;
  password: string;
  ouPath?: string | null;
  newComputerName?: string | null;
  restartNow: boolean;
}): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('join_domain', {
    domainName: options.domainName,
    username: options.username,
    password: options.password,
    ouPath: options.ouPath ?? null,
    newComputerName: options.newComputerName ?? null,
    restartNow: options.restartNow,
  });
}

export async function restartComputer(): Promise<void> {
  assertTauri();
  return invoke<void>('restart_computer');
}

export async function openSystemProperties(): Promise<void> {
  assertTauri();
  return invoke<void>('open_system_properties');
}

export async function fixExplorerAndIconCache(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('fix_explorer_and_icon_cache');
}

export async function fixBluetoothWifi(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('fix_bluetooth_wifi');
}

export async function checkAndFixCameraMic(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('check_and_fix_camera_mic');
}

export async function resetMicrosoftStore(): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('reset_microsoft_store');
}

export async function openWindowsUtility(target: string): Promise<void> {
  assertTauri();
  return invoke<void>('open_windows_utility', { target });
}

export async function getSavedWifiProfiles(): Promise<SavedWifiProfile[]> {
  assertTauri();
  return invoke<SavedWifiProfile[]>('get_saved_wifi_profiles');
}

export async function scanDiskUsage(): Promise<DiskUsageReport> {
  assertTauri();
  return invoke<DiskUsageReport>('scan_disk_usage');
}

export async function getInstalledApps(): Promise<InstalledAppItem[]> {
  assertTauri();
  return invoke<InstalledAppItem[]>('get_installed_apps');
}

export async function uninstallApp(uninstallString: string): Promise<void> {
  assertTauri();
  return invoke<void>('uninstall_app', { uninstallString });
}

export async function openFolderPath(path: string): Promise<void> {
  assertTauri();
  return invoke<void>('open_folder_path', { path });
}

export async function getPowerStatus(): Promise<PowerStatus> {
  assertTauri();
  return invoke<PowerStatus>('get_power_status');
}

export async function setPowerPlan(plan: 'saver' | 'balanced' | 'high'): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_power_plan', { plan });
}

export async function setHibernateEnabled(enabled: boolean): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_hibernate_enabled', { enabled });
}

export async function setFastStartupEnabled(enabled: boolean): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('set_fast_startup_enabled', { enabled });
}

export async function listUsbDrives(): Promise<UsbDriveItem[]> {
  assertTauri();
  return invoke<UsbDriveItem[]>('list_usb_drives');
}

export async function inspectIsoFile(path: string): Promise<IsoInspectResult> {
  assertTauri();
  return invoke<IsoInspectResult>('inspect_iso_file', { path });
}

export async function createWindowsBootUsb(request: CreateBootUsbRequest): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('create_windows_boot_usb', { request });
}

export async function listUsbIsoFiles(driveLetter: string): Promise<UsbIsoFileItem[]> {
  assertTauri();
  return invoke<UsbIsoFileItem[]>('list_usb_iso_files', { driveLetter });
}

export async function copyIsoToUsb(isoPath: string, driveLetter: string): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('copy_iso_to_usb', { isoPath, driveLetter });
}

export async function launchVentoyTool(exePath?: string | null): Promise<void> {
  assertTauri();
  return invoke<void>('launch_ventoy_tool', { exePath: exePath ?? null });
}

export async function scanBloatwareApps(includeSystem: boolean): Promise<BloatwareAppItem[]> {
  assertTauri();
  return invoke<BloatwareAppItem[]>('scan_bloatware_apps', { includeSystem });
}

export async function removeBloatwareApps(packageNames: string[]): Promise<ActionResult> {
  assertTauri();
  return invoke<ActionResult>('remove_bloatware_apps', { packageNames });
}

export async function getIsoStorageInfo(): Promise<IsoStorageInfo> {
  assertTauri();
  return invoke<IsoStorageInfo>('get_iso_storage_info');
}

export async function fetchMsIsoLanguages(product: string): Promise<MsIsoLanguageItem[]> {
  assertTauri();
  return invoke<MsIsoLanguageItem[]>('fetch_ms_iso_languages', { product });
}

export async function downloadMicrosoftIso(options: {
  product: string;
  skuId: string;
  sessionId: string;
  saveDir: string;
}): Promise<MsIsoDownloadResult> {
  assertTauri();
  return invoke<MsIsoDownloadResult>('download_microsoft_iso', {
    product: options.product,
    skuId: options.skuId,
    sessionId: options.sessionId,
    saveDir: options.saveDir,
  });
}

export async function cancelIsoDownload(): Promise<void> {
  assertTauri();
  return invoke<void>('cancel_iso_download');
}

export async function openMicrosoftIsoPage(product?: string): Promise<void> {
  assertTauri();
  return invoke<void>('open_microsoft_iso_page', { product: product ?? null });
}
