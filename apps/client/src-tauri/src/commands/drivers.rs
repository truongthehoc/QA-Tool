use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareVendorInfo {
    pub manufacturer: String,
    pub model: String,
    pub serial_number: String,
    pub motherboard: String,
    pub vendor_key: String,
    pub vendor_label: String,
    pub support_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledDriverItem {
    pub device_name: String,
    pub device_class: String,
    pub manufacturer: String,
    pub driver_version: String,
    pub driver_date: Option<String>,
    pub is_signed: bool,
    pub status: String, // "OK" | "Error" | "Unknown"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriverScanResult {
    pub vendor: HardwareVendorInfo,
    pub problem_devices: Vec<InstalledDriverItem>,
    pub key_drivers: Vec<InstalledDriverItem>,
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
}

fn detect_vendor_support(manufacturer: &str, model: &str, serial: &str) -> (String, String, String) {
    let m = manufacturer.to_lowercase();
    let mdl = model.to_lowercase();
    let sn = serial.trim();

    if m.contains("dell") {
        let url = if !sn.is_empty() && !sn.eq_ignore_ascii_case("To be filled by O.E.M.") {
            format!("https://www.dell.com/support/home/vi-vn/product-support/servicetag/{}/drivers", sn)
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
            "https://support.microsoft.com/surface/download-drivers-and-firmware-for-surface".to_string(),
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

fn finalize_result(
    action_name: &str,
    ok: bool,
    message: String,
    steps: Vec<StepResult>,
    started: Instant,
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
        backup_path: None,
    }
}

#[tauri::command]
pub async fn scan_system_drivers() -> Result<DriverScanResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction SilentlyContinue
$bios = Get-CimInstance -ClassName Win32_BIOS -ErrorAction SilentlyContinue
$bb = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue

$vendorObj = [PSCustomObject]@{
  manufacturer = if ($cs -and $cs.Manufacturer) { [string]$cs.Manufacturer } else { 'Unknown' }
  model = if ($cs -and $cs.Model) { [string]$cs.Model } else { 'Unknown' }
  serial_number = if ($bios -and $bios.SerialNumber) { ([string]$bios.SerialNumber).Trim() } else { '' }
  motherboard = if ($bb) { ("$($bb.Manufacturer) $($bb.Product)").Trim() } else { '' }
}

$problemRaw = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' -and $_.FriendlyName })
$problems = @()
foreach ($p in ($problemRaw | Select-Object -First 25)) {
  $problems += [PSCustomObject]@{
    device_name = [string]$p.FriendlyName
    device_class = if ($p.Class) { [string]$p.Class } else { 'Other' }
    manufacturer = if ($p.Manufacturer) { [string]$p.Manufacturer } else { '' }
    driver_version = ''
    driver_date = $null
    is_signed = $false
    status = [string]$p.Status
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
  }
}

[PSCustomObject]@{
  vendor = $vendorObj
  problem_devices = $problems
  key_drivers = ($drivers | Select-Object -First 40)
  scanned_at = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
} | ConvertTo-Json -Depth 5 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể quét thông tin driver: {}", out.stderr));
        }

        #[derive(Deserialize)]
        struct RawVendor {
            manufacturer: String,
            model: String,
            serial_number: String,
            motherboard: String,
        }
        #[derive(Deserialize)]
        struct RawScan {
            vendor: RawVendor,
            problem_devices: Vec<InstalledDriverItem>,
            key_drivers: Vec<InstalledDriverItem>,
            scanned_at: String,
        }

        let raw: RawScan = serde_json::from_str(&out.stdout)
            .map_err(|e| format!("Lỗi đọc dữ liệu driver: {}", e))?;

        let (vendor_key, vendor_label, support_url) = detect_vendor_support(
            &raw.vendor.manufacturer,
            &raw.vendor.model,
            &raw.vendor.serial_number,
        );

        Ok(DriverScanResult {
            vendor: HardwareVendorInfo {
                manufacturer: raw.vendor.manufacturer,
                model: raw.vendor.model,
                serial_number: raw.vendor.serial_number,
                motherboard: raw.vendor.motherboard,
                vendor_key,
                vendor_label,
                support_url,
            },
            problem_devices: raw.problem_devices,
            key_drivers: raw.key_drivers,
            scanned_at: raw.scanned_at,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ quét driver: {}", e))?
}

#[tauri::command]
pub async fn check_driver_updates() -> Result<Vec<AvailableDriverUpdate>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$session = New-Object -ComObject Microsoft.Update.Session
$searcher = $session.CreateUpdateSearcher()
$result = $searcher.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")

$items = @()
foreach ($u in $result.Updates) {
  $sizeBytes = 0
  if ($u.MaxDownloadSize) { $sizeBytes = [double]$u.MaxDownloadSize }
  $verDate = $null
  if ($u.DriverVerDate) {
    try { $verDate = ([datetime]$u.DriverVerDate).ToString('yyyy-MM-dd') } catch { $verDate = $null }
  }
  $items += [PSCustomObject]@{
    update_id = [string]$u.Identity.UpdateID
    title = [string]$u.Title
    driver_class = if ($u.DriverClass) { [string]$u.DriverClass } else { 'Driver' }
    manufacturer = if ($u.DriverManufacturer) { [string]$u.DriverManufacturer } else { '' }
    model = if ($u.DriverModel) { [string]$u.DriverModel } else { '' }
    version_date = $verDate
    size_mb = [math]::Round($sizeBytes / 1MB, 1)
    is_downloaded = [bool]$u.IsDownloaded
  }
}

if ($items.Count -eq 0) {
  '[]'
} elseif ($items.Count -eq 1) {
  '[' + ($items[0] | ConvertTo-Json -Depth 3 -Compress) + ']'
} else {
  $items | ConvertTo-Json -Depth 3 -Compress
}
"#;

        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!(
                "Không thể kiểm tra bản cập nhật driver từ Windows Update: {}",
                if out.stderr.is_empty() { out.stdout } else { out.stderr }
            ));
        }

        let text = out.stdout.trim();
        if text.is_empty() || text == "null" {
            return Ok(Vec::new());
        }

        let updates: Vec<AvailableDriverUpdate> = serde_json::from_str(text)
            .map_err(|e| format!("Lỗi đọc danh sách bản cập nhật driver: {}", e))?;

        Ok(updates)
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

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let ids_array = cleaned_ids
            .iter()
            .map(|id| format!("'{}'", id))
            .collect::<Vec<_>>()
            .join(",");

        let script = format!(
            r#"
$targetIds = @({ids})
$session = New-Object -ComObject Microsoft.Update.Session
$searcher = $session.CreateUpdateSearcher()
$search = $searcher.Search("IsInstalled=0 and Type='Driver' and IsHidden=0")

$toInstall = New-Object -ComObject Microsoft.Update.UpdateColl
foreach ($u in $search.Updates) {{
  if ($targetIds -contains [string]$u.Identity.UpdateID) {{
    if (-not $u.EulaAccepted) {{ $u.AcceptEula() }}
    [void]$toInstall.Add($u)
  }}
}}

if ($toInstall.Count -eq 0) {{
  [PSCustomObject]@{{ ok = $false; downloaded = 0; installed = 0; reboot = $false; message = 'Không tìm thấy driver đã chọn trong Windows Update (có thể đã được cài).' }} | ConvertTo-Json -Compress
  exit 0
}}

$downloader = $session.CreateUpdateDownloader()
$downloader.Updates = $toInstall
$dlRes = $downloader.Download()

$installer = $session.CreateUpdateInstaller()
$installer.Updates = $toInstall
$instRes = $installer.Install()

[PSCustomObject]@{{
  ok = ($instRes.ResultCode -eq 2 -or $instRes.ResultCode -eq 3)
  downloaded = $toInstall.Count
  installed = $toInstall.Count
  result_code = [int]$instRes.ResultCode
  reboot = [bool]$instRes.RebootRequired
  message = "ResultCode=$($instRes.ResultCode); RebootRequired=$($instRes.RebootRequired)"
}} | ConvertTo-Json -Compress
"#,
            ids = ids_array
        );

        let out = shell::run_powershell(&script)?;
        if !out.success {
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
            ));
        }

        #[derive(Deserialize)]
        struct InstallSummary {
            ok: bool,
            downloaded: usize,
            reboot: bool,
            message: String,
        }

        let summary: InstallSummary = serde_json::from_str(&out.stdout)
            .map_err(|e| format!("Lỗi đọc kết quả cài driver: {} ({})", e, out.stdout))?;

        steps.push(StepResult {
            label: format!("Tải & cài {} driver chính hãng (Windows Update)", summary.downloaded),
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

        Ok(finalize_result("install_driver_updates", summary.ok, msg, steps, started))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ cài driver: {}", e))?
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
            if other.starts_with("https://") {
                Command::new("explorer.exe").arg(other).spawn()
            } else {
                return Err(format!("Tiện ích không hợp lệ: {}", other));
            }
        }
    };

    result
        .map(|_| ())
        .map_err(|e| format!("Không thể mở tiện ích `{}`: {}", utility, e))
}
