export type {
  ActionType,
  InstallStatus,
  InstallLogDTO,
  CreateInstallLogRequest,
  SoftwarePublicDTO,
  SoftwareBundlePublicDTO,
  OfflineManifestDTO,
  OfflineSoftwareItemDTO,
  OfflineBundleItemDTO,
  UpdateCheckResponse,
} from '@it-tool/shared';

export interface DiskInfo {
  name: string;
  mount_point: string;
  file_system: string;
  total_gb: number;
  used_gb: number;
  available_gb: number;
  used_percent: number;
}

export interface GpuInfo {
  name: string;
  adapter_ram_gb: number | null;
  driver_version: string | null;
}

export interface NetworkAdapterInfo {
  name: string;
  description: string | null;
  ipv4: string | null;
  mac_address: string;
  status: string;
}

export interface SystemInfoResponse {
  hostname: string;
  windows_version: string;
  windows_build: string;
  architecture: string;
  cpu_name: string;
  cpu_cores: number;
  cpu_threads: number;
  cpu_usage_percent: number;
  ram_total_gb: number;
  ram_used_gb: number;
  ram_used_percent: number;
  uptime_seconds: number;
  gpus: GpuInfo[];
  disks: DiskInfo[];
  networks: NetworkAdapterInfo[];
  primary_ipv4: string | null;
  is_admin: boolean;
  collected_at: string;
}

export type StepStatus = 'success' | 'warning' | 'error' | 'skipped';

export interface StepResult {
  label: string;
  status: StepStatus;
  detail: string;
}

export interface ActionResult {
  ok: boolean;
  action_name: string;
  message: string;
  steps: StepResult[];
  duration_ms: number;
  backup_path: string | null;
}

export interface ServiceStatusItem {
  name: string;
  display_name: string;
  status: string;
  start_type: string;
}

export interface PrinterHealthResponse {
  services: ServiceStatusItem[];
  stuck_files_count: number;
  is_admin: boolean;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export type SeasonalThemeId =
  | 'auto'
  | 'default'
  | 'christmas'
  | 'tet'
  | 'hung-kings'
  | 'reunification'
  | 'doan-ngo'
  | 'national-day'
  | 'mid-autumn';

export type UiMode = 'simple' | 'pro';
export type FontScale = 100 | 115 | 130;

export interface AppConfig {
  theme: ThemeMode;
  seasonal_theme: SeasonalThemeId;
  ui_mode: UiMode;
  font_scale: FontScale;
  it_contact_name: string | null;
  it_contact_phone: string | null;
  it_contact_email: string | null;
  it_contact_note: string | null;
  compact_mode: boolean;
  last_checked_api: string | null;
}

export interface LocalLogEntry {
  timestamp: string;
  level: 'info' | 'warning' | 'error' | 'success';
  source: string;
  action: string;
  message: string;
}

export type InstallItemStatus =
  | 'idle'
  | 'queued'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'success'
  | 'reboot_required'
  | 'failed'
  | 'skipped';

export interface InstallQueueItem {
  id: number;
  slug: string;
  name: string;
  version: string;
  installer_type: string;
  download_url: string;
  is_private_repo: boolean;
  silent_args: string;
  sha256: string | null;
  timeout_seconds: number;
  local_filename?: string | null;
  action_type?: 'install' | 'update';
}

export interface AudioHealthResponse {
  services: ServiceStatusItem[];
  is_admin: boolean;
}

export interface OfflineStatusResponse {
  has_offline_packages: boolean;
  has_manifest: boolean;
  manifest_software_count: number;
  pending_logs_count: number;
  packages_dir: string;
}

export interface AgentDetectRequest {
  software_id: number;
  slug: string;
  name: string;
  target_version: string;
  detect_service_name: string | null;
  detect_registry_key: string | null;
  detect_exe_path: string | null;
}

export interface AgentCheckItem {
  software_id: number;
  slug: string;
  name: string;
  target_version: string;
  installed: boolean;
  installed_version: string | null;
  service_status: string | null;
  needs_action: 'none' | 'install' | 'update';
  detection_source: string | null;
}

export interface StartInstallQueueRequest {
  items: InstallQueueItem[];
  api_base_url: string | null;
  client_version: string;
  hostname: string;
  os_version: string | null;
  ipv4: string | null;
  silent?: boolean;
}

export interface InstallProgressEvent {
  software_id: number;
  status: Exclude<InstallItemStatus, 'idle'>;
  progress: number;
  downloaded_bytes: number;
  total_bytes: number | null;
  exit_code: number | null;
  message: string | null;
  duration_ms: number | null;
}

export interface InstallBatchSummary {
  total: number;
  success: number;
  reboot_required: number;
  failed: number;
  skipped: number;
  cancelled: boolean;
}

export interface WindowsToggleItem {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  requires_reboot: boolean;
}

export interface ToggleResult {
  ok: boolean;
  key: string;
  enabled: boolean;
  message: string;
}

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  scope: 'HKCU' | 'HKLM';
  enabled: boolean;
}

export interface CleanupRequest {
  temp_files: boolean;
  update_cache: boolean;
  minidumps: boolean;
  error_reports: boolean;
  recycle_bin: boolean;
  dns_cache: boolean;
  browser: 'none' | 'chrome' | 'edge' | 'brave' | 'firefox';
  browser_cache: boolean;
  browser_cookies: boolean;
  browser_history: boolean;
  browser_sessions: boolean;
  browser_passwords: boolean;
}

export interface CleanupStep {
  label: string;
  status: StepStatus;
  detail: string;
}

export interface CleanupResult {
  ok: boolean;
  freed_mb: number;
  message: string;
  steps: CleanupStep[];
}

export interface NetFxVersionStatus {
  id: 'net35' | 'net48' | 'net481';
  name: string;
  description: string;
  installed: boolean;
  detail: string;
}

export interface ToolActionResult {
  ok: boolean;
  message: string;
  detail: string | null;
}

export interface HealthCheckItem {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'error';
  detail: string;
  fix_tab: string | null;
  fix_label: string | null;
}

export interface DiskSmartItem {
  friendly_name: string;
  media_type: string;
  health_status: string;
  operational_status: string;
  size_gb: number;
}

export interface RemoteToolItem {
  id: string;
  name: string;
  installed: boolean;
  path: string | null;
}

export interface RemoteSupportStatus {
  rdp_enabled: boolean;
  tools: RemoteToolItem[];
}

export interface CertificateItem {
  subject_cn: string;
  issuer_cn: string;
  thumbprint: string;
  not_before: string;
  not_after: string;
  days_remaining: number;
  status: 'valid' | 'expiring_soon' | 'expired';
  has_private_key: boolean;
}

export interface OfficeLicenseEntry {
  license_name: string;
  license_description: string;
  status: 'licensed' | 'grace' | 'unlicensed' | 'unknown';
  status_text: string;
  partial_key: string | null;
  remaining_grace: string | null;
}

export interface OfficeLicenseInfo {
  installed: boolean;
  product_release_ids: string | null;
  version: string | null;
  architecture: string | null;
  ospp_found: boolean;
  entries: OfficeLicenseEntry[];
}

export interface LicenseInfo {
  activated: boolean;
  status_text: string;
  channel: string;
  product_name: string;
  partial_key: string | null;
  oem_key: string | null;
  cid_or_id: string | null;
  windows_edition: string;
  windows_version: string;
  windows_build: string;
  architecture: string;
  install_date: string | null;
}

export interface LicenseActionResult {
  ok: boolean;
  message: string;
  detail: string | null;
}

export interface HardwareVendorInfo {
  manufacturer: string;
  model: string;
  serial_number: string;
  motherboard: string;
  motherboard_code: string;
  vendor_key: string;
  vendor_label: string;
  support_url: string;
  catalog_url: string;
}

export type DriverRecommendation = 'required' | 'recommended' | 'stable' | 'optional';

export interface InstalledDriverItem {
  device_name: string;
  device_class: string;
  manufacturer: string;
  driver_version: string;
  driver_date: string | null;
  is_signed: boolean;
  status: string;
  inf_name: string;
  recommendation: DriverRecommendation;
  recommendation_reason: string;
  hardware_id?: string | null;
  instance_id?: string | null;
}

export interface DriverScanResult {
  vendor: HardwareVendorInfo;
  problem_devices: InstalledDriverItem[];
  key_drivers: InstalledDriverItem[];
  net_drivers: InstalledDriverItem[];
  scanned_at: string;
}

export interface AvailableDriverUpdate {
  update_id: string;
  title: string;
  driver_class: string;
  manufacturer: string;
  model: string;
  version_date: string | null;
  size_mb: number;
  is_downloaded: boolean;
  recommendation: DriverRecommendation;
  recommendation_reason: string;
}

export interface DriverUpdatesCheckResult {
  updates: AvailableDriverUpdate[];
  wu_was_disabled: boolean;
  catalog_url: string;
  note: string;
  has_error?: boolean;
}

export interface BackupDriveOption {
  letter: string;
  label: string;
  free_gb: number;
  total_gb: number;
  is_system: boolean;
}

export interface ExistingDriverBackup {
  name: string;
  path: string;
  driver_count: number;
  created_at: string;
  motherboard: string;
}

export interface DriverBackupInfo {
  drives: BackupDriveOption[];
  recommended_root: string;
  suggested_folder_name: string;
  motherboard_code: string;
  existing_backups: ExistingDriverBackup[];
}

export interface OldDriverStoreItem {
  published_name: string;
  original_name: string;
  provider: string;
  class_name: string;
  version_date: string;
}

export interface GhostDeviceItem {
  instance_id: string;
  friendly_name: string;
  class_name: string;
  manufacturer: string;
}

export interface DriverUpdatePolicy {
  block_vga_wu_drivers: boolean;
  block_all_wu_drivers: boolean;
}

export interface DriverCleanupOverview {
  old_drivers: OldDriverStoreItem[];
  ghost_devices: GhostDeviceItem[];
  policy: DriverUpdatePolicy;
  active_inf_count: number;
}

export interface BackupDriveItem {
  letter: string;
  label: string;
  file_system: string;
  free_gb: number;
  total_gb: number;
  is_system: boolean;
}

export interface RestorePointItem {
  sequence_number: number;
  description: string;
  creation_time: string;
  restore_point_type: string;
}

export interface BackupOverview {
  drives: BackupDriveItem[];
  restore_points: RestorePointItem[];
  default_backup_dir: string;
}

export interface WindowsImageBackupItem {
  name: string;
  path: string;
  kind: 'vhdx' | 'wim' | 'esd';
  size_gb: number;
  created_at: string;
  drive: string;
  has_metadata: boolean;
  motherboard: string | null;
  windows_version: string | null;
  hostname: string | null;
  apps_count: number | null;
  metadata_path: string | null;
}

export interface WindowsImageOverview {
  system_used_gb: number;
  motherboard_code: string;
  windows_short: string;
  hostname: string;
  suggested_vhdx_name: string;
  suggested_wim_name: string;
  disk2vhd_found: boolean;
  disk2vhd_path: string | null;
  backups: WindowsImageBackupItem[];
}

export interface BackupProgressEvent {
  step: number;
  total_steps: number;
  percent: number;
  label: string;
  status: 'running' | 'success' | 'error';
  detail: string;
}

export interface ComputerIdentity {
  hostname: string;
  pending_hostname: string | null;
  part_of_domain: boolean;
  domain: string;
  workgroup: string | null;
  dns_domain: string | null;
}

export interface SavedWifiProfile {
  ssid: string;
  security: string;
  password: string;
}

export interface FolderSizeItem {
  name: string;
  path: string;
  size_mb: number;
  size_label: string;
}

export interface LargeFileItem {
  name: string;
  path: string;
  size_mb: number;
  modified: string;
}

export interface DiskUsageReport {
  folders: FolderSizeItem[];
  large_files: LargeFileItem[];
  summary: string;
}

export interface InstalledAppItem {
  display_name: string;
  version: string;
  publisher: string;
  size_mb: number;
  uninstall_string: string;
}

export interface PowerStatus {
  active_plan: 'saver' | 'balanced' | 'high' | 'other';
  active_plan_name: string;
  hibernate_enabled: boolean;
  hiberfil_gb: number;
  fast_startup_enabled: boolean;
}

export type UsbBootScheme = 'uefi_fat32' | 'uefi_ntfs' | 'legacy_mbr' | 'dual_boot';

export interface UsbDriveItem {
  disk_number: number;
  friendly_name: string;
  size_gb: number;
  partition_style: string;
  drive_letters: string;
  bus_type: string;
}

export interface UsbIsoFileItem {
  name: string;
  path: string;
  size_gb: number;
}

export interface IsoInspectResult {
  path: string;
  file_name: string;
  size_gb: number;
  has_efi_boot: boolean;
  has_legacy_boot: boolean;
  image_file: string | null;
  image_size_gb: number;
  needs_wim_split: boolean;
  is_windows_iso: boolean;
  warning: string | null;
}

export interface CreateBootUsbRequest {
  iso_path: string;
  disk_number: number;
  scheme: UsbBootScheme;
  volume_label?: string | null;
  bypass_win11_checks: boolean;
  bypass_ms_account: boolean;
  driver_backup_path?: string | null;
}

export interface UsbBootProgressEvent {
  step: number;
  total_steps: number;
  percent: number;
  label: string;
  status: 'running' | 'success' | 'error';
  detail: string;
}

export interface ActiveNetworkAdapter {
  name: string;
  interface_description: string;
  interface_index: number;
  mac_address: string;
  link_speed: string;
  status: string;
  ipv4: string | null;
  subnet_prefix: number | null;
  gateway: string | null;
  dns_servers: string[];
  dhcp_enabled: boolean;
  connection_profile: string | null;
}

export interface PingResult {
  target: string;
  ok: boolean;
  sent: number;
  received: number;
  lost: number;
  loss_percent: number;
  min_ms: number | null;
  avg_ms: number | null;
  max_ms: number | null;
  samples_ms: number[];
  raw_output: string;
}

export interface BloatwareAppItem {
  name: string;
  package_name: string;
  package_full_name: string;
  version: string;
  publisher: string;
  size_mb: number;
  app_type: 'optional' | 'system';
  preset: 'safe' | 'recommended' | 'aggressive' | 'none';
  description: string;
  is_removable: boolean;
}

export interface IsoStorageDrive {
  letter: string;
  label: string;
  free_gb: number;
  total_gb: number;
  recommended_dir: string;
  is_system: boolean;
}

export interface IsoStorageInfo {
  default_dir: string;
  drives: IsoStorageDrive[];
}

export interface MsIsoLanguageItem {
  sku_id: string;
  language: string;
  localized_language: string;
  product_display_name?: string | null;
  session_id: string;
  edition_id: string;
}

export interface MsIsoDownloadResult {
  path: string;
  file_name: string;
  size_gb: number;
}

export interface IsoDownloadProgressEvent {
  stage: 'resolving' | 'downloading' | 'finalizing' | 'done' | 'cancelled' | 'error';
  file_name: string;
  save_path: string;
  downloaded_bytes: number;
  total_bytes: number;
  percent: number;
  speed_mbps: number;
  eta_seconds: number;
  message: string;
}
