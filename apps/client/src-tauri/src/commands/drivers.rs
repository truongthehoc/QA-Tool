use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

const DISPLAY_CLASS_GUID: &str = "{4d36e968-e325-11ce-bfc1-08002be10318}";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareVendorInfo {
    pub manufacturer: String,
    pub model: String,
    pub serial_number: String,
    pub motherboard: String,
    pub motherboard_code: String,
    pub vendor_key: String,
    pub vendor_label: String,
    pub support_url: String,
    pub catalog_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledDriverItem {
    pub device_name: String,
    pub device_class: String,
    pub manufacturer: String,
    pub driver_version: String,
    pub driver_date: Option<String>,
    pub is_signed: bool,
    pub status: String, // "OK" | "Error" | "Unknown" | ...
    pub inf_name: String,
    pub recommendation: String, // "required" | "recommended" | "stable"
    pub recommendation_reason: String,
    #[serde(default)]
    pub hardware_id: Option<String>,
    #[serde(default)]
    pub instance_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverScanResult {
    pub vendor: HardwareVendorInfo,
    pub problem_devices: Vec<InstalledDriverItem>,
    pub key_drivers: Vec<InstalledDriverItem>,
    pub net_drivers: Vec<InstalledDriverItem>,
    pub scanned_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AvailableDriverUpdate {
    pub update_id: String,
    pub title: String,
    pub driver_class: String,
    pub manufacturer: String,
    pub model: String,
    pub version_date: Option<String>,
    pub size_mb: f64,
    pub is_downloaded: bool,
    pub recommendation: String, // "required" | "recommended" | "optional"
    pub recommendation_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverUpdatesCheckResult {
    pub updates: Vec<AvailableDriverUpdate>,
    pub wu_was_disabled: bool,
    pub catalog_url: String,
    pub note: String,
    pub has_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupDriveOption {
    pub letter: String,
    pub label: String,
    pub free_gb: f64,
    pub total_gb: f64,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExistingDriverBackup {
    pub name: String,
    pub path: String,
    pub driver_count: usize,
    pub created_at: String,
    pub motherboard: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverBackupInfo {
    pub drives: Vec<BackupDriveOption>,
    pub recommended_root: String,
    pub suggested_folder_name: String,
    pub motherboard_code: String,
    pub existing_backups: Vec<ExistingDriverBackup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OldDriverStoreItem {
    pub published_name: String, // oemXX.inf
    pub original_name: String,
    pub provider: String,
    pub class_name: String,
    pub version_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GhostDeviceItem {
    pub instance_id: String,
    pub friendly_name: String,
    pub class_name: String,
    pub manufacturer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverUpdatePolicy {
    pub block_vga_wu_drivers: bool,
    pub block_all_wu_drivers: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverCleanupOverview {
    pub old_drivers: Vec<OldDriverStoreItem>,
    pub ghost_devices: Vec<GhostDeviceItem>,
    pub policy: DriverUpdatePolicy,
    pub active_inf_count: usize,
}

fn sanitize_folder_part(input: &str) -> String {
    let mut out = String::new();
    let mut last_underscore = false;
    for ch in input.trim().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_underscore = false;
        } else if !last_underscore && !out.is_empty() {
            out.push('_');
            last_underscore = true;
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "GenericPC".to_string()
    } else if trimmed.len() > 40 {
        trimmed[..40].trim_matches('_').to_string()
    } else {
        trimmed
    }
}

fn urlencoding_simple(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(b as char),
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

/// Safely extracts the JSON object substring from PowerShell stdout even if stray warnings appear.
fn extract_json_object(raw: &str) -> &str {
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
    if let (Some(start), Some(end)) = (trimmed.find('{'), trimmed.rfind('}')) {
        if end >= start {
            return &trimmed[start..=end];
        }
    }
    trimmed
}

fn friendly_wu_error(err: &str) -> String {
    let up = err.to_uppercase();
    if up.contains("80070422") || up.contains("DISABLED") {
        return "Dịch vụ Windows Update đang bị tắt (0x80070422). Hãy mở QA AIO Tool bằng quyền Administrator rồi quét lại.".to_string();
    }
    if up.contains("80072EE7") || up.contains("8024402C") || up.contains("80072EFD") {
        return "Không kết nối được máy chủ Microsoft Update (kiểm tra Internet / DNS / Proxy / Firewall).".to_string();
    }
    if up.contains("8024401C") || up.contains("80244022") {
        return "Máy chủ Windows Update tạm thời không phản hồi hoặc bị chặn bởi WSUS nội bộ.".to_string();
    }
    if up.contains("80070005") || up.contains("ACCESS") {
        return "Thiếu quyền Administrator để bật dịch vụ Windows Update (0x80070005).".to_string();
    }
    if up.contains("8024002E") {
        return "Chính sách hệ thống (Group Policy) đang chặn truy cập Windows Update (0x8024002E).".to_string();
    }
    err.to_string()
}

fn detect_vendor_support(
    manufacturer: &str,
    model: &str,
    serial: &str,
) -> (String, String, String) {
    let m = manufacturer.to_lowercase();
    let mdl = model.to_lowercase();
    let sn = serial.trim();

    if m.contains("dell") {
        let url = if !sn.is_empty() && !sn.eq_ignore_ascii_case("To be filled by O.E.M.") {
            format!(
                "https://www.dell.com/support/home/vi-vn/product-support/servicetag/{}/drivers",
                sn
            )
        } else {
            "https://www.dell.com/support/home/vi-vn".to_string()
        };
        return ("dell".to_string(), "Dell Support".to_string(), url);
    }
    if m.contains("lenovo") || mdl.contains("thinkpad") || mdl.contains("ideapad") {
        let url = if !sn.is_empty() && !sn.eq_ignore_ascii_case("To be filled by O.E.M.") {
            format!("https://pcsupport.lenovo.com/vn/vi/products/{}/downloads", sn)
        } else {
            "https://pcsupport.lenovo.com/vn/vi".to_string()
        };
        return ("lenovo".to_string(), "Lenovo PC Support".to_string(), url);
    }
    if m.contains("hp") || m.contains("hewlett") {
        return (
            "hp".to_string(),
            "HP Support".to_string(),
            "https://support.hp.com/vn-en/drivers".to_string(),
        );
    }
    if m.contains("asus") || m.contains("asustek") {
        return (
            "asus".to_string(),
            "ASUS Download Center".to_string(),
            "https://www.asus.com/vn/support/download-center/".to_string(),
        );
    }
    if m.contains("acer") {
        return (
            "acer".to_string(),
            "Acer Support".to_string(),
            "https://www.acer.com/vn-vi/support/drivers-and-manuals".to_string(),
        );
    }
    if m.contains("msi") || m.contains("micro-star") {
        return (
            "msi".to_string(),
            "MSI Support".to_string(),
            "https://www.msi.com/support/download".to_string(),
        );
    }
    if m.contains("gigabyte") {
        return (
            "gigabyte".to_string(),
            "GIGABYTE Download Center".to_string(),
            "https://www.gigabyte.com/vn/Support".to_string(),
        );
    }
    if m.contains("microsoft") && mdl.contains("surface") {
        return (
            "surface".to_string(),
            "Microsoft Surface Drivers".to_string(),
            "https://support.microsoft.com/surface/download-drivers-and-firmware-for-surface"
                .to_string(),
        );
    }
    if m.contains("apple") {
        return (
            "apple".to_string(),
            "Apple Boot Camp Support".to_string(),
            "https://support.apple.com/downloads/bootcamp".to_string(),
        );
    }

    (
        "generic".to_string(),
        "Windows Update / Hãng sản xuất".to_string(),
        format!(
            "https://www.google.com/search?q={}",
            urlencoding_simple(&format!("{} {} official driver download", manufacturer, model))
        ),
    )
}

fn build_catalog_url(query: &str) -> String {
    format!(
        "https://www.catalog.update.microsoft.com/Search.aspx?q={}",
        urlencoding_simple(query.trim())
    )
}

fn is_old_driver_date(date_str: &Option<String>) -> bool {
    if let Some(ds) = date_str {
        if ds.len() >= 4 {
            if let Ok(year) = ds[..4].parse::<i32>() {
                // Treat drivers older than 2023 as worth checking for updates
                return year < 2023;
            }
        }
    }
    false
}

fn is_windows_inbox_driver(item: &InstalledDriverItem) -> bool {
    let inf_l = item.inf_name.trim().to_lowercase();
    let mfg_l = item.manufacturer.trim().to_lowercase();
    let date_s = item.driver_date.as_deref().unwrap_or("");
    if date_s == "2006-06-21" {
        return true;
    }
    if !inf_l.is_empty() && !inf_l.starts_with("oem") && mfg_l.contains("microsoft") {
        return true;
    }
    matches!(
        inf_l.as_str(),
        "bth.inf"
            | "tdibth.inf"
            | "bthleenum.inf"
            | "bthpan.inf"
            | "netvwifibus.inf"
            | "ndisvirtualbus.inf"
            | "hdaudio.inf"
            | "usbaudio.inf"
    )
}

fn classify_installed_driver(item: &mut InstalledDriverItem) {
    let name_l = item.device_name.to_lowercase();
    let mfg_l = item.manufacturer.to_lowercase();
    let inf_l = item.inf_name.trim().to_lowercase();

    if item.status != "OK" {
        item.recommendation = "required".to_string();
        item.recommendation_reason =
            "Thiết bị đang lỗi hoặc thiếu driver — nên cài bổ sung.".to_string();
        return;
    }

    if name_l.contains("microsoft basic display") || name_l.contains("standard vga") {
        item.recommendation = "required".to_string();
        item.recommendation_reason =
            "Đang dùng driver hiển thị mặc định — cần cài driver VGA hãng.".to_string();
        return;
    }

    // Do not falsely flag built-in Windows inbox system drivers (e.g. bth.inf, tdibth.inf, 2006-06-21)
    if is_windows_inbox_driver(item) {
        item.recommendation = "stable".to_string();
        item.recommendation_reason =
            "Driver hệ thống mặc định của Windows — đang ổn định, không cần cập nhật.".to_string();
        return;
    }

    if !item.is_signed {
        item.recommendation = "recommended".to_string();
        item.recommendation_reason = "Driver chưa ký số WHQL — nên ưu tiên bản chính chủ.".to_string();
        return;
    }

    if (mfg_l.contains("microsoft") && (item.device_class == "Net" || item.device_class == "Display"))
        || (inf_l.starts_with("oem") && is_old_driver_date(&item.driver_date))
    {
        item.recommendation = "recommended".to_string();
        item.recommendation_reason = if inf_l.starts_with("oem") && is_old_driver_date(&item.driver_date) {
            "Phiên bản driver hãng khá cũ — có thể bấm cập nhật trực tiếp nếu cần.".to_string()
        } else {
            "Đang dùng driver mặc định Microsoft — bản hãng có thể tối ưu hơn.".to_string()
        };
        return;
    }

    item.recommendation = "stable".to_string();
    item.recommendation_reason = "Đang hoạt động ổn định với driver đã ký số.".to_string();
}

fn classify_update(
    upd: &AvailableDriverUpdate,
    problem_names: &[String],
    problem_classes: &HashSet<String>,
) -> (String, String) {
    let title_l = upd.title.to_lowercase();
    let cls_l = upd.driver_class.to_lowercase();
    let model_l = upd.model.to_lowercase();

    // Matches a currently broken / missing device
    if problem_classes.contains(&cls_l)
        || problem_names
            .iter()
            .any(|p| !p.is_empty() && (title_l.contains(p) || (!model_l.is_empty() && p.contains(&model_l))))
    {
        return (
            "required".to_string(),
            "Khớp thiết bị đang báo lỗi hoặc thiếu driver trên máy.".to_string(),
        );
    }

    if cls_l.contains("net")
        || cls_l.contains("display")
        || cls_l.contains("video")
        || cls_l.contains("media")
        || cls_l.contains("audio")
        || cls_l.contains("bluetooth")
        || title_l.contains("wi-fi")
        || title_l.contains("wifi")
        || title_l.contains("ethernet")
        || title_l.contains("graphics")
        || title_l.contains("chipset")
        || title_l.contains("realtek")
    {
        return (
            "recommended".to_string(),
            "Driver phần cứng quan trọng (mạng, hình ảnh, âm thanh, chipset).".to_string(),
        );
    }

    (
        "optional".to_string(),
        "Bản cập nhật phụ — chỉ nên cài nếu thiết bị đang gặp vấn đề.".to_string(),
    )
}

fn finalize_result(
    action_name: &str,
    ok: bool,
    message: String,
    steps: Vec<StepResult>,
    started: Instant,
    backup_path: Option<String>,
) -> ActionResult {
    let duration_ms = started.elapsed().as_millis() as u64;
    let level = if ok { "success" } else { "error" };
    logger::write_log(level, "drivers", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path,
    }
}

#[tauri::command]
pub async fn scan_system_drivers() -> Result<DriverScanResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction SilentlyContinue
$bios = Get-CimInstance -ClassName Win32_BIOS -ErrorAction SilentlyContinue
$bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue

$bbMfg = if ($bb -and $bb.Manufacturer) { [string]$bb.Manufacturer } else { '' }
$bbProd = if ($bb -and $bb.Product) { [string]$bb.Product } else { '' }

$vendorObj = [PSCustomObject]@{
  manufacturer = if ($cs -and $cs.Manufacturer) { [string]$cs.Manufacturer } else { 'Unknown' }
  model = if ($cs -and $cs.Model) { [string]$cs.Model } else { 'Unknown' }
  serial_number = if ($bios -and $bios.SerialNumber) { ([string]$bios.SerialNumber).Trim() } else { '' }
  motherboard = ("$bbMfg $bbProd").Trim()
  board_mfg = $bbMfg.Trim()
  board_product = $bbProd.Trim()
}

$problemRaw = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' -and $_.FriendlyName })
$problems = @()
foreach ($p in ($problemRaw | Select-Object -First 30)) {
  $hwId = $null
  try {
    $prop = Get-PnpDeviceProperty -InstanceId $p.InstanceId -KeyName 'DEVPKEY_Device_HardwareIds' -ErrorAction SilentlyContinue
    if ($prop -and $prop.Data) {
      $hwId = [string](@($prop.Data)[0])
    }
  } catch {}
  $problems += [PSCustomObject]@{
    device_name = [string]$p.FriendlyName
    device_class = if ($p.Class) { [string]$p.Class } else { 'Other' }
    manufacturer = if ($p.Manufacturer) { [string]$p.Manufacturer } else { '' }
    driver_version = ''
    driver_date = $null
    is_signed = $false
    status = [string]$p.Status
    inf_name = ''
    recommendation = 'required'
    recommendation_reason = ''
    hardware_id = $hwId
    instance_id = if ($p.InstanceId) { [string]$p.InstanceId } else { $null }
  }
}

$targetClasses = @('Display', 'Net', 'MEDIA', 'Bluetooth', 'SCSIAdapter')
$signedRaw = @(Get-CimInstance -ClassName Win32_PnPSignedDriver -ErrorAction SilentlyContinue |
  Where-Object { $_.DeviceName -and ($targetClasses -contains $_.DeviceClass) } |
  Sort-Object DeviceClass, DeviceName)

$drivers = @()
$seen = @{}
foreach ($d in $signedRaw) {
  $key = "$($d.DeviceClass)|$($d.DeviceName)"
  if ($seen.ContainsKey($key)) { continue }
  $seen[$key] = $true
  $dateStr = $null
  if ($d.DriverDate) {
    try { $dateStr = $d.DriverDate.ToString('yyyy-MM-dd') } catch { $dateStr = $null }
  }
  $drivers += [PSCustomObject]@{
    device_name = [string]$d.DeviceName
    device_class = if ($d.DeviceClass) { [string]$d.DeviceClass } else { 'Other' }
    manufacturer = if ($d.Manufacturer) { [string]$d.Manufacturer } else { '' }
    driver_version = if ($d.DriverVersion) { [string]$d.DriverVersion } else { '' }
    driver_date = $dateStr
    is_signed = [bool]$d.IsSigned
    status = 'OK'
    inf_name = if ($d.InfName) { [string]$d.InfName } else { '' }
    recommendation = 'stable'
    recommendation_reason = ''
    hardware_id = if ($d.HardWareID) { [string]$d.HardWareID } else { $null }
    instance_id = if ($d.DeviceID) { [string]$d.DeviceID } else { $null }
  }
}

[PSCustomObject]@{
  vendor = $vendorObj
  problem_devices = @($problems)
  key_drivers = @($drivers | Select-Object -First 45)
  scanned_at = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
} | ConvertTo-Json -Depth 5 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if out.stdout.trim().is_empty() {
            return Err(format!("Không thể quét thông tin driver: {}", out.stderr));
        }

        #[derive(Deserialize)]
        struct RawVendor {
            manufacturer: String,
            model: String,
            serial_number: String,
            motherboard: String,
            board_mfg: String,
            board_product: String,
        }
        #[derive(Deserialize)]
        struct RawScan {
            vendor: RawVendor,
            problem_devices: Vec<InstalledDriverItem>,
            key_drivers: Vec<InstalledDriverItem>,
            scanned_at: String,
        }

        let mut raw: RawScan = serde_json::from_str(extract_json_object(&out.stdout))
            .map_err(|e| format!("Lỗi đọc dữ liệu driver: {}", e))?;

        for item in &mut raw.problem_devices {
            classify_installed_driver(item);
        }
        for item in &mut raw.key_drivers {
            classify_installed_driver(item);
        }

        let net_drivers: Vec<InstalledDriverItem> = raw
            .problem_devices
            .iter()
            .filter(|d| {
                let c = d.device_class.to_lowercase();
                let n = d.device_name.to_lowercase();
                c == "net" || n.contains("wi-fi") || n.contains("wifi") || n.contains("ethernet") || n.contains("network")
            })
            .cloned()
            .chain(
                raw.key_drivers
                    .iter()
                    .filter(|d| d.device_class.eq_ignore_ascii_case("Net"))
                    .cloned(),
            )
            .collect();

        let (vendor_key, vendor_label, support_url) = detect_vendor_support(
            &raw.vendor.manufacturer,
            &raw.vendor.model,
            &raw.vendor.serial_number,
        );

        let motherboard_code = format!(
            "{}_{}",
            sanitize_folder_part(&raw.vendor.board_mfg),
            sanitize_folder_part(&raw.vendor.board_product)
        );
        let catalog_query = if !raw.vendor.board_product.is_empty() {
            raw.vendor.board_product.clone()
        } else {
            format!("{} {}", raw.vendor.manufacturer, raw.vendor.model)
        };

        Ok(DriverScanResult {
            vendor: HardwareVendorInfo {
                manufacturer: raw.vendor.manufacturer,
                model: raw.vendor.model,
                serial_number: raw.vendor.serial_number,
                motherboard: raw.vendor.motherboard,
                motherboard_code,
                vendor_key,
                vendor_label,
                support_url,
                catalog_url: build_catalog_url(&catalog_query),
            },
            problem_devices: raw.problem_devices,
            key_drivers: raw.key_drivers,
            net_drivers,
            scanned_at: raw.scanned_at,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ quét driver: {}", e))?
}

#[tauri::command]
pub async fn check_driver_updates() -> Result<DriverUpdatesCheckResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$wuWasDisabled = $false
$wuPrevStart = $null
$bitsPrevStart = $null
$bitsWasDisabled = $false
$policyBlocked = $false

function Ensure-SvcRunning([string]$Name) {
  $s = Get-Service -Name $Name -ErrorAction SilentlyContinue
  if (-not $s) { return }
  if ($s.Status -ne 'Running') {
    try {
      Start-Service -Name $Name -ErrorAction Stop
      $s.WaitForStatus('Running', [TimeSpan]::FromSeconds(6))
    } catch {}
  }
}

try {
  $wuSvc = Get-Service -Name 'wuauserv' -ErrorAction SilentlyContinue
  if ($wuSvc) {
    $wuPrevStart = [string]$wuSvc.StartType
    if ($wuSvc.StartType -eq 'Disabled') {
      $wuWasDisabled = $true
      Set-Service -Name 'wuauserv' -StartupType Manual -ErrorAction SilentlyContinue
    }
    Ensure-SvcRunning 'wuauserv'
  }
  $bitsSvc = Get-Service -Name 'BITS' -ErrorAction SilentlyContinue
  if ($bitsSvc) {
    $bitsPrevStart = [string]$bitsSvc.StartType
    if ($bitsSvc.StartType -eq 'Disabled') {
      $bitsWasDisabled = $true
      Set-Service -Name 'BITS' -StartupType Manual -ErrorAction SilentlyContinue
    }
    Ensure-SvcRunning 'BITS'
  }
  Ensure-SvcRunning 'CryptSvc'

  # Detect if Group Policy blocks Windows Update driver search
  $wuPolicy = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate' -ErrorAction SilentlyContinue
  if ($wuPolicy -and $wuPolicy.ExcludeWUDriversInQualityUpdate -eq 1) {
    $policyBlocked = $true
  }
  $dsPolicy = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\DriverSearching' -ErrorAction SilentlyContinue
  if ($dsPolicy -and $dsPolicy.SearchOrderConfig -eq 0) {
    $policyBlocked = $true
  }

  $problemDevices = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue |
    Where-Object { $_.Status -ne 'OK' -and $_.FriendlyName } |
    ForEach-Object { [PSCustomObject]@{ name = [string]$_.FriendlyName; cls = [string]$_.Class } })

  $bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue
  $cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction SilentlyContinue
  $q = if ($bb -and $bb.Product) { [string]$bb.Product } elseif ($cs -and $cs.Model) { [string]$cs.Model } else { 'Windows Driver' }

  $items = @()
  $errText = ''
  try {
    $session = New-Object -ComObject Microsoft.Update.Session
    $searcher = $session.CreateUpdateSearcher()
    # Force direct Windows Update (avoid broken WSUS servers on domain PCs)
    try { $searcher.ServerSelection = 2 } catch {}
    try { $searcher.Online = $true } catch {}
    $result = $searcher.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")
    foreach ($u in $result.Updates) {
      $sizeBytes = 0
      try { if ($u.MaxDownloadSize) { $sizeBytes = [double]$u.MaxDownloadSize } } catch {}
      $verDate = $null
      try { if ($u.DriverVerDate) { $verDate = ([datetime]$u.DriverVerDate).ToString('yyyy-MM-dd') } } catch {}
      $items += [PSCustomObject]@{
        update_id = [string]$u.Identity.UpdateID
        title = [string]$u.Title
        driver_class = if ($u.DriverClass) { [string]$u.DriverClass } else { 'Driver' }
        manufacturer = if ($u.DriverManufacturer) { [string]$u.DriverManufacturer } else { '' }
        model = if ($u.DriverModel) { [string]$u.DriverModel } else { '' }
        version_date = $verDate
        size_mb = [math]::Round($sizeBytes / 1MB, 1)
        is_downloaded = [bool]$u.IsDownloaded
        recommendation = 'recommended'
        recommendation_reason = ''
      }
    }
  } catch {
    $errText = $_.Exception.Message
  }

  [PSCustomObject]@{
    updates = @($items)
    problem_devices = @($problemDevices)
    wu_was_disabled = [bool]$wuWasDisabled
    policy_blocked = [bool]$policyBlocked
    catalog_query = $q
    error = $errText
  } | ConvertTo-Json -Depth 5 -Compress
} finally {
  if ($wuWasDisabled -and $wuPrevStart -eq 'Disabled') {
    Stop-Service -Name 'wuauserv' -Force -ErrorAction SilentlyContinue
    Set-Service -Name 'wuauserv' -StartupType Disabled -ErrorAction SilentlyContinue
  }
  if ($bitsWasDisabled -and $bitsPrevStart -eq 'Disabled') {
    Stop-Service -Name 'BITS' -Force -ErrorAction SilentlyContinue
    Set-Service -Name 'BITS' -StartupType Disabled -ErrorAction SilentlyContinue
  }
}
"#;

        let out = shell::run_powershell(script)?;
        if out.stdout.trim().is_empty() {
            return Err(format!(
                "Không thể kiểm tra bản cập nhật driver: {}",
                if out.stderr.is_empty() {
                    "Không có phản hồi từ Windows Update."
                } else {
                    &out.stderr
                }
            ));
        }

        #[derive(Deserialize)]
        struct RawProb {
            name: String,
            cls: String,
        }
        #[derive(Deserialize)]
        struct RawCheck {
            updates: Vec<AvailableDriverUpdate>,
            problem_devices: Vec<RawProb>,
            wu_was_disabled: bool,
            #[serde(default)]
            policy_blocked: bool,
            catalog_query: String,
            error: String,
        }

        let mut raw: RawCheck = serde_json::from_str(extract_json_object(&out.stdout))
            .map_err(|e| format!("Lỗi đọc danh sách driver: {}", e))?;

        let problem_names: Vec<String> = raw
            .problem_devices
            .iter()
            .map(|p| p.name.to_lowercase())
            .collect();
        let problem_classes: HashSet<String> = raw
            .problem_devices
            .iter()
            .map(|p| p.cls.to_lowercase())
            .filter(|c| !c.is_empty())
            .collect();

        for upd in &mut raw.updates {
            let (rec, reason) = classify_update(upd, &problem_names, &problem_classes);
            upd.recommendation = rec;
            upd.recommendation_reason = reason;
        }

        // Sort: required -> recommended -> optional
        raw.updates.sort_by_key(|u| match u.recommendation.as_str() {
            "required" => 0,
            "recommended" => 1,
            _ => 2,
        });

        let has_error = !raw.error.trim().is_empty();
        let note = if has_error {
            format!(
                "{} Bạn có thể mở Microsoft Update Catalog hoặc trang hãng ở trên để tải driver trực tiếp.",
                friendly_wu_error(&raw.error)
            )
        } else if raw.policy_blocked && raw.updates.is_empty() {
            "Máy đang bật chính sách chặn tìm driver qua Windows Update (Group Policy / DriverSearching). Hãy kiểm tra tab 'Dọn dẹp & Bảo vệ' hoặc tải từ trang hãng / Microsoft Catalog.".to_string()
        } else if raw.wu_was_disabled {
            "Máy đang tắt Windows Update — tool đã tự động kích hoạt tạm thời để tìm driver WHQL rồi khôi phục lại trạng thái cũ."
                .to_string()
        } else {
            "Đã quét nguồn driver WHQL ký số chính chủ từ Microsoft.".to_string()
        };

        Ok(DriverUpdatesCheckResult {
            updates: raw.updates,
            wu_was_disabled: raw.wu_was_disabled,
            catalog_url: build_catalog_url(&raw.catalog_query),
            note,
            has_error,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ kiểm tra driver: {}", e))?
}

#[tauri::command]
pub async fn install_driver_updates(update_ids: Vec<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    let cleaned_ids: Vec<String> = update_ids
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        .collect();

    if cleaned_ids.is_empty() {
        return Err("Vui lòng chọn ít nhất 1 bản cập nhật driver.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "install_driver_updates",
            false,
            "Cần quyền Administrator để tải và cài đặt driver.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let ids_array = cleaned_ids
            .iter()
            .map(|id| format!("'{}'", id))
            .collect::<Vec<_>>()
            .join(",");

        let script = format!(
            r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$wuWasDisabled = $false
$bitsWasDisabled = $false

function Ensure-SvcRunning([string]$Name) {{
  $s = Get-Service -Name $Name -ErrorAction SilentlyContinue
  if (-not $s) {{ return }}
  if ($s.Status -ne 'Running') {{
    try {{
      Start-Service -Name $Name -ErrorAction Stop
      $s.WaitForStatus('Running', [TimeSpan]::FromSeconds(6))
    }} catch {{}}
  }}
}}

try {{
  $wuSvc = Get-Service -Name 'wuauserv' -ErrorAction SilentlyContinue
  if ($wuSvc) {{
    if ($wuSvc.StartType -eq 'Disabled') {{
      $wuWasDisabled = $true
      Set-Service -Name 'wuauserv' -StartupType Manual -ErrorAction SilentlyContinue
    }}
    Ensure-SvcRunning 'wuauserv'
  }}
  $bitsSvc = Get-Service -Name 'BITS' -ErrorAction SilentlyContinue
  if ($bitsSvc) {{
    if ($bitsSvc.StartType -eq 'Disabled') {{
      $bitsWasDisabled = $true
      Set-Service -Name 'BITS' -StartupType Manual -ErrorAction SilentlyContinue
    }}
    Ensure-SvcRunning 'BITS'
  }}
  Ensure-SvcRunning 'CryptSvc'

  $targetIds = @({ids})
  $session = New-Object -ComObject Microsoft.Update.Session
  $searcher = $session.CreateUpdateSearcher()
  try {{ $searcher.ServerSelection = 2 }} catch {{}}
  try {{ $searcher.Online = $true }} catch {{}}
  $search = $searcher.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")

  $toInstall = New-Object -ComObject Microsoft.Update.UpdateColl
  foreach ($u in $search.Updates) {{
    if ($targetIds -contains [string]$u.Identity.UpdateID) {{
      if (-not $u.EulaAccepted) {{ try {{ $u.AcceptEula() }} catch {{}} }}
      [void]$toInstall.Add($u)
    }}
  }}

  if ($toInstall.Count -eq 0) {{
    [PSCustomObject]@{{ ok = $false; downloaded = 0; installed = 0; reboot = $false; message = 'Không tìm thấy driver đã chọn trong Windows Update (có thể đã được cài hoặc máy mất kết nối).' }} | ConvertTo-Json -Compress
    exit 0
  }}

  $downloader = $session.CreateUpdateDownloader()
  $downloader.Updates = $toInstall
  $dlRes = $downloader.Download()
  if ($dlRes.ResultCode -ne 2 -and $dlRes.ResultCode -ne 3) {{
    [PSCustomObject]@{{
      ok = $false
      downloaded = 0
      installed = 0
      result_code = [int]$dlRes.ResultCode
      reboot = $false
      message = "Tải driver thất bại (Download ResultCode=$($dlRes.ResultCode)). Hãy kiểm tra kết nối Internet."
    }} | ConvertTo-Json -Compress
    exit 0
  }}

  $installer = $session.CreateUpdateInstaller()
  $installer.Updates = $toInstall
  try {{ $installer.ForceQuiet = $true }} catch {{}}
  try {{ $installer.AllowSourcePrompts = $false }} catch {{}}
  $instRes = $installer.Install()

  [PSCustomObject]@{{
    ok = ($instRes.ResultCode -eq 2 -or $instRes.ResultCode -eq 3)
    downloaded = $toInstall.Count
    installed = $toInstall.Count
    result_code = [int]$instRes.ResultCode
    reboot = [bool]$instRes.RebootRequired
    message = "DownloadCode=$($dlRes.ResultCode); InstallCode=$($instRes.ResultCode); RebootRequired=$($instRes.RebootRequired)"
  }} | ConvertTo-Json -Compress
}} catch {{
  [PSCustomObject]@{{
    ok = $false
    downloaded = 0
    installed = 0
    reboot = $false
    message = [string]$_.Exception.Message
  }} | ConvertTo-Json -Compress
}} finally {{
  if ($wuWasDisabled) {{
    Stop-Service -Name 'wuauserv' -Force -ErrorAction SilentlyContinue
    Set-Service -Name 'wuauserv' -StartupType Disabled -ErrorAction SilentlyContinue
  }}
  if ($bitsWasDisabled) {{
    Stop-Service -Name 'BITS' -Force -ErrorAction SilentlyContinue
    Set-Service -Name 'BITS' -StartupType Disabled -ErrorAction SilentlyContinue
  }}
}}
"#,
            ids = ids_array
        );

        let out = shell::run_powershell(&script)?;
        if out.stdout.trim().is_empty() {
            steps.push(StepResult {
                label: "Tải & cài đặt driver qua Windows Update".to_string(),
                status: "error".to_string(),
                detail: out.stderr.clone(),
            });
            return Ok(finalize_result(
                "install_driver_updates",
                false,
                format!("Cài đặt driver thất bại: {}", out.stderr),
                steps,
                started,
                None,
            ));
        }

        #[derive(Deserialize)]
        struct InstallSummary {
            ok: bool,
            downloaded: usize,
            reboot: bool,
            message: String,
        }

        let summary: InstallSummary = serde_json::from_str(extract_json_object(&out.stdout))
            .map_err(|e| format!("Lỗi đọc kết quả cài driver: {} ({})", e, out.stdout))?;

        steps.push(StepResult {
            label: format!(
                "Tải & cài {} driver chính hãng (Windows Update)",
                summary.downloaded
            ),
            status: if summary.ok { "success" } else { "error" }.to_string(),
            detail: summary.message.clone(),
        });

        let msg = if summary.ok && summary.reboot {
            format!(
                "Đã cài đặt {} bản cập nhật driver. Vui lòng khởi động lại máy để hoàn tất!",
                summary.downloaded
            )
        } else if summary.ok {
            format!(
                "Đã cài đặt thành công {} bản cập nhật driver chính hãng!",
                summary.downloaded
            )
        } else {
            format!("Không thể cài đặt driver ({}).", summary.message)
        };

        Ok(finalize_result(
            "install_driver_updates",
            summary.ok,
            msg,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ cài driver: {}", e))?
}

#[tauri::command]
pub async fn get_driver_backup_info() -> Result<DriverBackupInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue
$bMfg = if ($bb -and $bb.Manufacturer) { [string]$bb.Manufacturer } else { 'Generic' }
$bProd = if ($bb -and $bb.Product) { [string]$bb.Product } else { 'PC' }

$sysDrive = ($env:SystemDrive).TrimEnd('\')
$drives = @()
foreach ($d in (Get-CimInstance -ClassName Win32_LogicalDisk -Filter 'DriveType=3' -ErrorAction SilentlyContinue)) {
  $letter = [string]$d.DeviceID
  $freeGb = [math]::Round(([double]$d.FreeSpace) / 1GB, 1)
  $totalGb = [math]::Round(([double]$d.Size) / 1GB, 1)
  $drives += [PSCustomObject]@{
    letter = "$letter\"
    label = if ($d.VolumeName) { [string]$d.VolumeName } else { 'Local Disk' }
    free_gb = $freeGb
    total_gb = $totalGb
    is_system = ($letter -ieq $sysDrive)
  }
}

$existing = @()
$searchRoots = @()
foreach ($drv in $drives) {
  $searchRoots += $drv.letter
}
$docPath = Join-Path $env:USERPROFILE 'Documents'
if (Test-Path $docPath) { $searchRoots += $docPath }

foreach ($root in $searchRoots) {
  $dirs = @(Get-ChildItem -Path $root -Directory -Filter 'DriverBackup_*' -ErrorAction SilentlyContinue)
  foreach ($dir in $dirs) {
    $infCount = @(Get-ChildItem -Path $dir.FullName -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue).Count
    $board = ''
    $created = $dir.LastWriteTime.ToString('yyyy-MM-dd HH:mm')
    $manifestPath = Join-Path $dir.FullName 'manifest.json'
    if (Test-Path $manifestPath) {
      try {
        $m = Get-Content $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($m.motherboard) { $board = [string]$m.motherboard }
        if ($m.created_at) { $created = [string]$m.created_at }
      } catch {}
    }
    $existing += [PSCustomObject]@{
      name = $dir.Name
      path = $dir.FullName
      driver_count = $infCount
      created_at = $created
      motherboard = $board
    }
  }
}

[PSCustomObject]@{
  board_mfg = $bMfg
  board_product = $bProd
  date_tag = (Get-Date).ToString('yyyyMMdd')
  drives = @($drives)
  existing_backups = @($existing | Sort-Object created_at -Descending)
} | ConvertTo-Json -Depth 4 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if out.stdout.trim().is_empty() {
            return Err(format!("Không thể đọc thông tin ổ đĩa: {}", out.stderr));
        }

        #[derive(Deserialize)]
        struct RawBackupInfo {
            board_mfg: String,
            board_product: String,
            date_tag: String,
            drives: Vec<BackupDriveOption>,
            existing_backups: Vec<ExistingDriverBackup>,
        }

        let raw: RawBackupInfo = serde_json::from_str(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc thông tin backup driver: {}", e))?;

        let motherboard_code = format!(
            "{}_{}",
            sanitize_folder_part(&raw.board_mfg),
            sanitize_folder_part(&raw.board_product)
        );
        let suggested_folder_name = format!("DriverBackup_{}_{}", motherboard_code, raw.date_tag);

        // Prefer non-C: drive with most free space
        let recommended_root = raw
            .drives
            .iter()
            .filter(|d| !d.is_system)
            .max_by(|a, b| a.free_gb.total_cmp(&b.free_gb))
            .or_else(|| raw.drives.first())
            .map(|d| d.letter.clone())
            .unwrap_or_else(|| "C:\\".to_string());

        Ok(DriverBackupInfo {
            drives: raw.drives,
            recommended_root,
            suggested_folder_name,
            motherboard_code,
            existing_backups: raw.existing_backups,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc thông tin backup driver: {}", e))?
}

#[tauri::command]
pub async fn backup_active_drivers(destination_root: Option<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    if !shell::is_elevated() {
        return Ok(finalize_result(
            "backup_active_drivers",
            false,
            "Cần quyền Administrator để sao lưu driver đang sử dụng.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    let info = get_driver_backup_info().await?;
    let root = destination_root
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or(info.recommended_root);
    let target_dir = Path::new(&root)
        .join(&info.suggested_folder_name)
        .to_string_lossy()
        .to_string();

    tauri::async_runtime::spawn_blocking(move || {
        let script = r#"
$ErrorActionPreference = 'Continue'
$dest = $env:QA_DRV_DEST
if (-not $dest) { throw 'Thiếu đường dẫn sao lưu.' }
New-Item -Path $dest -ItemType Directory -Force | Out-Null

$exported = 0
$method = 'Export-WindowsDriver'
try {
  $res = Export-WindowsDriver -Online -Destination $dest -ErrorAction Stop
  $exported = @($res).Count
} catch {
  $method = 'pnputil'
  & pnputil.exe /export-driver * "$dest" | Out-Null
  $exported = @(Get-ChildItem -Path $dest -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue).Count
}

$bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue
$cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction SilentlyContinue
$board = if ($bb) { ("$($bb.Manufacturer) $($bb.Product)").Trim() } else { '' }
$model = if ($cs) { ("$($cs.Manufacturer) $($cs.Model)").Trim() } else { '' }
$created = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')

$manifest = [PSCustomObject]@{
  motherboard = $board
  model = $model
  driver_count = $exported
  method = $method
  created_at = $created
}
$manifest | ConvertTo-Json -Depth 3 | Set-Content -Path (Join-Path $dest 'manifest.json') -Encoding UTF8

$restoreBat = @"
@echo off
chcp 65001 >nul
echo ============================================
echo   QA AIO Tool - Khoi phuc Driver 1-Click
echo   Mainboard: $board
echo ============================================
echo Dang cai dat toan bo driver trong thu muc...
pnputil.exe /add-driver "%~dp0*.inf" /subdirs /install
pnputil.exe /scan-devices
echo.
echo Hoan tat! Vui long khoi dong lai may neu can.
pause
"@
Set-Content -Path (Join-Path $dest 'restore_drivers.bat') -Value $restoreBat -Encoding ASCII

[PSCustomObject]@{
  ok = ($exported -gt 0)
  count = $exported
  method = $method
  dest = $dest
} | ConvertTo-Json -Compress
"#;

        let out = shell::run_powershell_with_env(script, &[("QA_DRV_DEST", &target_dir)])?;
        if out.stdout.trim().is_empty() {
            return Ok(finalize_result(
                "backup_active_drivers",
                false,
                format!("Sao lưu driver thất bại: {}", out.stderr),
                vec![StepResult {
                    label: "Xuất driver đang sử dụng".to_string(),
                    status: "error".to_string(),
                    detail: out.stderr,
                }],
                started,
                None,
            ));
        }

        #[derive(Deserialize)]
        struct RawExport {
            ok: bool,
            count: usize,
            method: String,
            dest: String,
        }
        let exp: RawExport = serde_json::from_str(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc kết quả sao lưu driver: {}", e))?;

        let steps = vec![
            StepResult {
                label: format!("Xuất {} gói driver đang dùng ({})", exp.count, exp.method),
                status: if exp.ok { "success" } else { "error" }.to_string(),
                detail: exp.dest.clone(),
            },
            StepResult {
                label: "Tạo file manifest.json & restore_drivers.bat".to_string(),
                status: "success".to_string(),
                detail: "Có thể khôi phục 1-Click ngay cả khi chưa cài lại QA AIO Tool.".to_string(),
            },
        ];

        let msg = if exp.ok {
            format!(
                "Đã sao lưu {} driver đang dùng vào {}.",
                exp.count, exp.dest
            )
        } else {
            "Không xuất được gói driver nào.".to_string()
        };

        Ok(finalize_result(
            "backup_active_drivers",
            exp.ok,
            msg,
            steps,
            started,
            Some(exp.dest),
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sao lưu driver: {}", e))?
}

#[tauri::command]
pub async fn restore_drivers_from_folder(folder_path: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let trimmed = folder_path.trim().trim_matches('"').to_string();
    if trimmed.is_empty() {
        return Err("Vui lòng chọn hoặc kéo thả thư mục chứa driver (.inf).".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "restore_drivers_from_folder",
            false,
            "Cần quyền Administrator để cài đặt driver từ thư mục.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let script = r#"
$ErrorActionPreference = 'Continue'
$folder = $env:QA_DRV_FOLDER
if (-not (Test-Path -LiteralPath $folder -PathType Container)) {
  [PSCustomObject]@{ ok = $false; inf_count = 0; message = "Thư mục không tồn tại: $folder"; detail = '' } | ConvertTo-Json -Compress
  exit 0
}

$infFiles = @(Get-ChildItem -LiteralPath $folder -Recurse -Filter '*.inf' -ErrorAction SilentlyContinue)
if ($infFiles.Count -eq 0) {
  [PSCustomObject]@{ ok = $false; inf_count = 0; message = 'Không tìm thấy file driver (.inf) nào trong thư mục này.'; detail = '' } | ConvertTo-Json -Compress
  exit 0
}

$pattern = Join-Path $folder '*.inf'
$pnpOut = (& pnputil.exe /add-driver "$pattern" /subdirs /install 2>&1) -join "`n"
$exitCode = $LASTEXITCODE
$null = & pnputil.exe /scan-devices 2>&1

# pnputil returns 0 (success), 259 (no better match / already installed), or 3010 (reboot required)
$ok = ($exitCode -eq 0 -or $exitCode -eq 259 -or $exitCode -eq 3010)
$msg = if ($exitCode -eq 3010) {
  "Đã cài driver từ $($infFiles.Count) file .inf — vui lòng khởi động lại máy để hoàn tất."
} elseif ($exitCode -eq 259) {
  "Đã quét $($infFiles.Count) file .inf — các driver phù hợp đều đã được cài bản mới hơn hoặc tương đương."
} elseif ($ok) {
  "Đã cài đặt & nhận diện lại thiết bị từ $($infFiles.Count) file .inf thành công!"
} else {
  "Cài đặt hoàn tất với mã $exitCode — kiểm tra chi tiết bên dưới."
}

[PSCustomObject]@{
  ok = $ok
  inf_count = $infFiles.Count
  exit_code = $exitCode
  message = $msg
  detail = ($pnpOut | Out-String).Trim()
} | ConvertTo-Json -Compress
"#;

        let out = shell::run_powershell_with_env(script, &[("QA_DRV_FOLDER", &trimmed)])?;
        if out.stdout.trim().is_empty() {
            return Ok(finalize_result(
                "restore_drivers_from_folder",
                false,
                format!("Không thể cài driver từ thư mục: {}", out.stderr),
                vec![StepResult {
                    label: "Cài đặt driver (.inf)".to_string(),
                    status: "error".to_string(),
                    detail: out.stderr,
                }],
                started,
                None,
            ));
        }

        #[derive(Deserialize)]
        struct RawRestore {
            ok: bool,
            inf_count: usize,
            message: String,
            detail: String,
        }
        let res: RawRestore = serde_json::from_str(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc kết quả cài driver: {}", e))?;

        let short_detail: String = res.detail.chars().take(1200).collect();
        let steps = vec![StepResult {
            label: format!("Quét & cài {} file driver (.inf) bằng pnputil", res.inf_count),
            status: if res.ok { "success" } else { "error" }.to_string(),
            detail: if short_detail.is_empty() {
                res.message.clone()
            } else {
                short_detail
            },
        }];

        Ok(finalize_result(
            "restore_drivers_from_folder",
            res.ok,
            res.message,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ cài driver offline: {}", e))?
}

#[tauri::command]
pub async fn scan_cleanup_candidates() -> Result<DriverCleanupOverview, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'

# 1. Collect active oemXX.inf names currently bound to devices
$activeInfs = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($d in (Get-CimInstance -ClassName Win32_PnPSignedDriver -ErrorAction SilentlyContinue)) {
  if ($d.InfName -and $d.InfName -match '^oem\d+\.inf$') {
    [void]$activeInfs.Add(([string]$d.InfName).Trim())
  }
}

# 2. Parse pnputil /enum-drivers to find unused third-party packages
$enumLines = & pnputil.exe /enum-drivers 2>$null
$oldDrivers = @()
$cur = $null
foreach ($rawLine in $enumLines) {
  $line = ([string]$rawLine).Trim()
  if ($line -match '^Published Name\s*:\s*(oem\d+\.inf)$') {
    if ($cur -and -not $activeInfs.Contains($cur.published_name)) {
      $oldDrivers += [PSCustomObject]$cur
    }
    $cur = @{
      published_name = $Matches[1].Trim()
      original_name = ''
      provider = ''
      class_name = ''
      version_date = ''
    }
  } elseif ($cur) {
    if ($line -match '^Original Name\s*:\s*(.+)$') { $cur.original_name = $Matches[1].Trim() }
    elseif ($line -match '^Provider Name\s*:\s*(.+)$') { $cur.provider = $Matches[1].Trim() }
    elseif ($line -match '^Class Name\s*:\s*(.+)$') { $cur.class_name = $Matches[1].Trim() }
    elseif ($line -match '^Driver Version\s*:\s*(.+)$') { $cur.version_date = $Matches[1].Trim() }
  }
}
if ($cur -and -not $activeInfs.Contains($cur.published_name)) {
  $oldDrivers += [PSCustomObject]$cur
}

# 3. Ghost / disconnected devices
$ghosts = @()
foreach ($g in (Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object { -not $_.Present -and $_.FriendlyName -and $_.InstanceId } | Select-Object -First 80)) {
  $ghosts += [PSCustomObject]@{
    instance_id = [string]$g.InstanceId
    friendly_name = [string]$g.FriendlyName
    class_name = if ($g.Class) { [string]$g.Class } else { 'Other' }
    manufacturer = if ($g.Manufacturer) { [string]$g.Manufacturer } else { '' }
  }
}

# 4. Read Windows Update driver overwrite policy
$blockAll = $false
$wuPol = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate' -Name 'ExcludeWUDriversInQualityUpdate' -ErrorAction SilentlyContinue
if ($wuPol -and $wuPol.ExcludeWUDriversInQualityUpdate -eq 1) { $blockAll = $true }

$blockVga = $false
$denyPath = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeviceInstall\Restrictions\DenyDeviceClasses'
if (Test-Path $denyPath) {
  $props = Get-ItemProperty -Path $denyPath -ErrorAction SilentlyContinue
  if ($props) {
    foreach ($p in $props.PSObject.Properties) {
      if ([string]$p.Value -ieq '{4d36e968-e325-11ce-bfc1-08002be10318}') {
        $blockVga = $true
        break
      }
    }
  }
}

[PSCustomObject]@{
  old_drivers = @($oldDrivers)
  ghost_devices = @($ghosts)
  policy = [PSCustomObject]@{
    block_vga_wu_drivers = $blockVga
    block_all_wu_drivers = $blockAll
  }
  active_inf_count = $activeInfs.Count
} | ConvertTo-Json -Depth 5 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if out.stdout.trim().is_empty() {
            return Err(format!("Không thể quét driver cũ & thiết bị ẩn: {}", out.stderr));
        }

        serde_json::from_str::<DriverCleanupOverview>(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc danh sách dọn dẹp driver: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ quét dọn dẹp driver: {}", e))?
}

#[tauri::command]
pub async fn cleanup_old_drivers(published_names: Vec<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    let valid_names: Vec<String> = published_names
        .into_iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| {
            s.starts_with("oem")
                && s.ends_with(".inf")
                && s[3..s.len() - 4].chars().all(|c| c.is_ascii_digit())
        })
        .collect();

    if valid_names.is_empty() {
        return Err("Vui lòng chọn ít nhất 1 gói driver cũ (oemXX.inf).".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "cleanup_old_drivers",
            false,
            "Cần quyền Administrator để xóa gói driver cũ khỏi Driver Store.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let mut removed = 0usize;
        let mut failed = 0usize;

        for name in &valid_names {
            let out = shell::run_hidden("pnputil.exe", &["/delete-driver", name])?;
            if out.success {
                removed += 1;
                steps.push(StepResult {
                    label: format!("Xóa gói cũ {}", name),
                    status: "success".to_string(),
                    detail: "Đã gỡ an toàn khỏi Driver Store.".to_string(),
                });
            } else {
                failed += 1;
                steps.push(StepResult {
                    label: format!("Giữ lại {}", name),
                    status: "warning".to_string(),
                    detail: if out.stdout.is_empty() {
                        out.stderr
                    } else {
                        out.stdout
                    },
                });
            }
        }

        let msg = if failed == 0 {
            format!("Đã dọn dẹp an toàn {} gói driver cũ tồn đọng.", removed)
        } else {
            format!(
                "Đã dọn {} gói driver cũ, giữ lại {} gói đang được hệ thống tham chiếu.",
                removed, failed
            )
        };

        Ok(finalize_result(
            "cleanup_old_drivers",
            removed > 0 || failed == 0,
            msg,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ dọn dẹp driver cũ: {}", e))?
}

#[tauri::command]
pub async fn remove_ghost_devices(instance_ids: Vec<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    let cleaned: Vec<String> = instance_ids
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() < 300)
        .collect();

    if cleaned.is_empty() {
        return Err("Vui lòng chọn ít nhất 1 thiết bị ẩn cần gỡ.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "remove_ghost_devices",
            false,
            "Cần quyền Administrator để gỡ thiết bị ẩn.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let mut removed = 0usize;
        let mut failed = 0usize;

        for id in &cleaned {
            let out = shell::run_hidden("pnputil.exe", &["/remove-device", id])?;
            if out.success {
                removed += 1;
            } else {
                failed += 1;
                steps.push(StepResult {
                    label: format!("Không gỡ được {}", id),
                    status: "warning".to_string(),
                    detail: if out.stdout.is_empty() {
                        out.stderr
                    } else {
                        out.stdout
                    },
                });
            }
        }

        steps.insert(
            0,
            StepResult {
                label: format!("Gỡ {} thiết bị ẩn đã ngắt kết nối", removed),
                status: if removed > 0 { "success" } else { "warning" }.to_string(),
                detail: format!("Thành công: {} · Bỏ qua: {}", removed, failed),
            },
        );

        let msg = format!(
            "Đã gỡ {} thiết bị ẩn an toàn{}.",
            removed,
            if failed > 0 {
                format!(" ({} thiết bị bỏ qua)", failed)
            } else {
                String::new()
            }
        );

        Ok(finalize_result(
            "remove_ghost_devices",
            removed > 0 || failed == 0,
            msg,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ gỡ thiết bị ẩn: {}", e))?
}

#[tauri::command]
pub async fn set_driver_update_policy(
    block_vga: bool,
    block_all: bool,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    if !shell::is_elevated() {
        return Ok(finalize_result(
            "set_driver_update_policy",
            false,
            "Cần quyền Administrator để thay đổi chính sách Windows Update Driver.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let block_all_val = if block_all { "1" } else { "0" };
        let block_vga_val = if block_vga { "1" } else { "0" };

        let script = r#"
$ErrorActionPreference = 'Stop'
$wuPath = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate'
if (-not (Test-Path $wuPath)) { New-Item -Path $wuPath -Force | Out-Null }
Set-ItemProperty -Path $wuPath -Name 'ExcludeWUDriversInQualityUpdate' -Type DWord -Value ([int]$env:QA_BLOCK_ALL)

$restrictPath = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeviceInstall\Restrictions'
$denyPath = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DeviceInstall\Restrictions\DenyDeviceClasses'
if (-not (Test-Path $restrictPath)) { New-Item -Path $restrictPath -Force | Out-Null }

if ($env:QA_BLOCK_VGA -eq '1') {
  Set-ItemProperty -Path $restrictPath -Name 'DenyDeviceClasses' -Type DWord -Value 1
  if (-not (Test-Path $denyPath)) { New-Item -Path $denyPath -Force | Out-Null }
  Set-ItemProperty -Path $denyPath -Name '1' -Type String -Value $env:QA_DISPLAY_GUID
} else {
  if (Test-Path $denyPath) {
    $props = Get-ItemProperty -Path $denyPath -ErrorAction SilentlyContinue
    foreach ($p in $props.PSObject.Properties) {
      if ([string]$p.Value -ieq $env:QA_DISPLAY_GUID) {
        Remove-ItemProperty -Path $denyPath -Name $p.Name -ErrorAction SilentlyContinue
      }
    }
    $remaining = @(Get-ItemProperty -Path $denyPath -ErrorAction SilentlyContinue |
      ForEach-Object { $_.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' } })
    if ($remaining.Count -eq 0) {
      Set-ItemProperty -Path $restrictPath -Name 'DenyDeviceClasses' -Type DWord -Value 0
    }
  }
}
'OK'
"#;

        let out = shell::run_powershell_with_env(
            script,
            &[
                ("QA_BLOCK_ALL", block_all_val),
                ("QA_BLOCK_VGA", block_vga_val),
                ("QA_DISPLAY_GUID", DISPLAY_CLASS_GUID),
            ],
        )?;

        let ok = out.success;
        let steps = vec![
            StepResult {
                label: if block_vga {
                    "Bật chặn Windows Update ghi đè driver VGA/GPU".to_string()
                } else {
                    "Mở lại cập nhật driver VGA qua Windows Update".to_string()
                },
                status: if ok { "success" } else { "error" }.to_string(),
                detail: format!("GUID Display Class: {}", DISPLAY_CLASS_GUID),
            },
            StepResult {
                label: if block_all {
                    "Bật chặn Windows Update tự cập nhật tất cả driver".to_string()
                } else {
                    "Cho phép Windows Update cập nhật các driver khác".to_string()
                },
                status: if ok { "success" } else { "error" }.to_string(),
                detail: "ExcludeWUDriversInQualityUpdate".to_string(),
            },
        ];

        let msg = if ok {
            "Đã cập nhật chính sách bảo vệ driver trên Windows Update.".to_string()
        } else {
            format!("Không thể lưu chính sách driver: {}", out.stderr)
        };

        Ok(finalize_result(
            "set_driver_update_policy",
            ok,
            msg,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ cập nhật chính sách driver: {}", e))?
}

#[tauri::command]
pub fn open_driver_utility(utility: String) -> Result<(), String> {
    let result = match utility.as_str() {
        "devmgmt" => Command::new("mmc.exe").arg("devmgmt.msc").spawn(),
        "wu_optional" => Command::new("explorer.exe")
            .arg("ms-settings:windowsupdate-optionalupdates")
            .spawn(),
        "wu_main" => Command::new("explorer.exe")
            .arg("ms-settings:windowsupdate")
            .spawn(),
        other => {
            if other.starts_with("https://") || Path::new(other).exists() {
                Command::new("explorer.exe").arg(other).spawn()
            } else {
                return Err(format!("Tiện ích hoặc đường dẫn không hợp lệ: {}", other));
            }
        }
    };

    result
        .map(|_| ())
        .map_err(|e| format!("Không thể mở tiện ích `{}`: {}", utility, e))
}

#[tauri::command]
pub async fn restart_pnp_device(instance_id: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let inst = instance_id.trim().to_string();
    if inst.is_empty() {
        return Err("Không xác định được Instance ID của thiết bị.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "restart_pnp_device",
            false,
            "Cần quyền Administrator để khởi động lại thiết bị.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let restart_out = shell::run_hidden("pnputil.exe", &["/restart-device", &inst])?;
        let scan_out = shell::run_hidden("pnputil.exe", &["/scan-devices"]).ok();

        let ok = restart_out.success;
        let detail = if restart_out.stdout.is_empty() {
            restart_out.stderr.clone()
        } else {
            restart_out.stdout.clone()
        };
        steps.push(StepResult {
            label: "Khởi động lại thiết bị (pnputil /restart-device)".to_string(),
            status: if ok { "success" } else { "error" }.to_string(),
            detail: detail.clone(),
        });
        if let Some(sc) = scan_out {
            steps.push(StepResult {
                label: "Quét lại phần cứng (pnputil /scan-devices)".to_string(),
                status: if sc.success { "success" } else { "warning" }.to_string(),
                detail: if sc.stdout.is_empty() { sc.stderr } else { sc.stdout },
            });
        }

        let msg = if ok {
            "Đã khởi động lại và quét lại thiết bị thành công.".to_string()
        } else {
            format!(
                "Không thể khởi động lại thiết bị ({}). Nếu đây là card mạng ảo VPN (VD: Fortinet/OpenVPN), hãy cài lại hoặc mở phần mềm VPN tương ứng.",
                detail
            )
        };
        Ok(finalize_result("restart_pnp_device", ok, msg, steps, started, None))
    })
    .await
    .map_err(|e| format!("Lỗi khởi động lại thiết bị: {}", e))?
}

#[tauri::command]
pub async fn update_driver_via_catalog(
    device_name: String,
    hardware_id: String,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let hw = hardware_id.trim().to_string();
    let name = device_name.trim().to_string();
    if hw.is_empty() {
        return Err("Thiết bị không có Hardware ID để tìm trên Microsoft Update Catalog.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "update_driver_via_catalog",
            false,
            "Cần quyền Administrator để tải và cài đặt driver.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
            None,
        ));
    }

    let catalog_url = build_catalog_url(&hw);

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$hw = $env:QA_HW_ID
$encoded = [System.Uri]::EscapeDataString($hw)
$searchUrl = "https://www.catalog.update.microsoft.com/Search.aspx?q=$encoded"
$tmpDir = Join-Path $env:TEMP ("qa_drv_" + [guid]::NewGuid().ToString('N'))
New-Item -Path $tmpDir -ItemType Directory -Force | Out-Null

try {
  $resp = Invoke-WebRequest -Uri $searchUrl -UseBasicParsing -TimeoutSec 25
  $html = [string]$resp.Content
  $m = [regex]::Match($html, 'id="([a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})_R')
  if (-not $m.Success) {
    $m = [regex]::Match($html, '([a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})')
  }
  if (-not $m.Success) {
    throw "NOT_FOUND"
  }
  $updateId = $m.Groups[1].Value

  $payload = "[{`"size`":0,`"languages`":`"`",`"uidInfo`":`"$updateId`",`"updateID`":`"$updateId`"}]"
  $dlResp = Invoke-WebRequest -Uri 'https://www.catalog.update.microsoft.com/DownloadDialog.aspx' `
    -Method Post `
    -Body @{ updateIDs = $payload } `
    -UseBasicParsing `
    -TimeoutSec 25
  $dlHtml = [string]$dlResp.Content
  $cabMatch = [regex]::Match($dlHtml, 'https?://[^''"\s]+\.cab')
  if (-not $cabMatch.Success) {
    throw "NO_CAB"
  }
  $cabUrl = $cabMatch.Value
  $cabFile = Join-Path $tmpDir 'driver.cab'
  $extDir = Join-Path $tmpDir 'extract'
  New-Item -Path $extDir -ItemType Directory -Force | Out-Null

  Invoke-WebRequest -Uri $cabUrl -OutFile $cabFile -UseBasicParsing -TimeoutSec 120
  & expand.exe -F:* $cabFile $extDir | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "EXPAND_FAIL:$LASTEXITCODE"
  }
  $infs = @(Get-ChildItem -Path $extDir -Filter '*.inf' -Recurse -File -ErrorAction SilentlyContinue)
  if ($infs.Count -eq 0) {
    throw "NO_INF"
  }
  $pnpOut = (& pnputil.exe /add-driver (Join-Path $extDir '*.inf') /subdirs /install 2>&1) -join "`n"
  $pnpCode = $LASTEXITCODE
  & pnputil.exe /scan-devices | Out-Null

  [PSCustomObject]@{
    ok = ($pnpCode -eq 0 -or $pnpCode -eq 3010)
    code = $pnpCode
    update_id = $updateId
    cab_url = $cabUrl
    inf_count = $infs.Count
    output = if ($pnpOut.Length -gt 600) { $pnpOut.Substring(0, 600) } else { $pnpOut }
  } | ConvertTo-Json -Compress
} finally {
  Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
"#;

        let out = shell::run_powershell_with_env(script, &[("QA_HW_ID", &hw)])?;
        if !out.success || out.stdout.trim().is_empty() {
            let err_raw = if out.stderr.is_empty() { &out.stdout } else { &out.stderr };
            let friendly = if err_raw.contains("NOT_FOUND") {
                format!(
                    "Không tìm thấy gói driver WHQL tự động trên Microsoft Update Catalog cho \"{}\" ({}). Bạn có thể bấm nút 'Catalog' để kiểm tra thủ công hoặc cài từ bộ cài phần mềm hãng.",
                    name, hw
                )
            } else if err_raw.contains("NO_CAB") {
                format!(
                    "Tìm thấy mã cập nhật nhưng không trích xuất được link tải .cab tự động. Hãy bấm 'Catalog' để tải trực tiếp: {}",
                    catalog_url
                )
            } else {
                format!("Không thể cập nhật tự động \"{}\": {}", name, err_raw)
            };
            steps.push(StepResult {
                label: format!("Tìm & cài driver WHQL cho {}", name),
                status: "error".to_string(),
                detail: friendly.clone(),
            });
            return Ok(finalize_result(
                "update_driver_via_catalog",
                false,
                friendly,
                steps,
                started,
                None,
            ));
        }

        #[derive(Deserialize)]
        struct CatRes {
            ok: bool,
            code: i32,
            update_id: String,
            inf_count: usize,
            output: String,
        }
        let parsed: CatRes = serde_json::from_str(extract_json_object(&out.stdout))
            .map_err(|e| format!("Lỗi đọc kết quả cập nhật Catalog: {}", e))?;

        steps.push(StepResult {
            label: format!("Tải & cài gói WHQL ({} file .inf)", parsed.inf_count),
            status: if parsed.ok { "success" } else { "error" }.to_string(),
            detail: format!("UpdateID: {} · Mã: {}\n{}", parsed.update_id, parsed.code, parsed.output),
        });

        let msg = if parsed.ok && parsed.code == 3010 {
            format!("Đã cài đặt driver WHQL mới cho \"{}\". Vui lòng khởi động lại máy để hoàn tất!", name)
        } else if parsed.ok {
            format!("Đã cập nhật trực tiếp driver WHQL cho \"{}\" thành công!", name)
        } else {
            format!("Cài đặt driver cho \"{}\" trả về mã {}.", name, parsed.code)
        };

        Ok(finalize_result(
            "update_driver_via_catalog",
            parsed.ok,
            msg,
            steps,
            started,
            None,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ cập nhật driver qua Catalog: {}", e))?
}
