use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;

use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseInfo {
    pub activated: bool,
    pub status_text: String,
    pub channel: String,          // e.g. "OEM", "RETAIL", "VOLUME_KMSCLIENT", "Unknown"
    pub product_name: String,
    pub partial_key: Option<String>,
    pub oem_key: Option<String>,
    pub cid_or_id: Option<String>,
    pub windows_edition: String,
    pub windows_version: String,
    pub windows_build: String,
    pub architecture: String,
    pub install_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseActionResult {
    pub ok: bool,
    pub message: String,
    pub detail: Option<String>,
}

#[tauri::command]
pub async fn get_windows_license_info() -> Result<LicenseInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction SilentlyContinue
$cv = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction SilentlyContinue
$sls = Get-CimInstance -ClassName SoftwareLicensingService -ErrorAction SilentlyContinue
$lic = Get-CimInstance -ClassName SoftwareLicensingProduct -Filter "ApplicationID='55c92734-d682-4d71-983e-d6ec3f16059f' AND PartialProductKey IS NOT NULL" -ErrorAction SilentlyContinue | Select-Object -First 1

$statusNum = if ($lic) { [int]$lic.LicenseStatus } else { 0 }
$statusText = switch ($statusNum) {
  1 { 'Đã kích hoạt' }
  2 { 'Thời gian ân hạn ban đầu' }
  3 { 'Thời gian ân hạn bổ sung' }
  4 { 'Bản quyền không hợp lệ' }
  5 { 'Thông báo (chưa kích hoạt)' }
  6 { 'Gia hạn mở rộng' }
  default { 'Chưa kích hoạt' }
}

$desc = if ($lic -and $lic.Description) { [string]$lic.Description } else { '' }
$channel = if ($desc -match 'OEM') { 'OEM' }
  elseif ($desc -match 'VOLUME_KMS') { 'Volume KMS' }
  elseif ($desc -match 'VOLUME_MAK') { 'Volume MAK' }
  elseif ($desc -match 'RETAIL') { 'Retail' }
  elseif ($desc) { $desc }
  else { 'Không xác định' }

$displayVer = if ($cv -and $cv.DisplayVersion) { [string]$cv.DisplayVersion } else { '' }
$ubr = if ($cv -and $null -ne $cv.UBR) { ".$($cv.UBR)" } else { '' }
$installDate = if ($os -and $os.InstallDate) { $os.InstallDate.ToString('dd/MM/yyyy') } else { $null }
$oemKey = if ($sls -and $sls.OA3xOriginalProductKey) { [string]$sls.OA3xOriginalProductKey } else { $null }

[PSCustomObject]@{
  activated = [bool]($statusNum -eq 1)
  status_text = $statusText
  channel = $channel
  product_name = if ($lic -and $lic.Name) { [string]$lic.Name } else { [string]$os.Caption }
  partial_key = if ($lic -and $lic.PartialProductKey) { [string]$lic.PartialProductKey } else { $null }
  oem_key = if ($oemKey -and $oemKey.Trim() -ne '') { $oemKey.Trim() } else { $null }
  cid_or_id = if ($os -and $os.SerialNumber) { [string]$os.SerialNumber } else { $null }
  windows_edition = if ($cv -and $cv.EditionID) { [string]$cv.EditionID } else { 'Windows' }
  windows_version = if ($displayVer) { "$($os.Caption) $displayVer" } else { [string]$os.Caption }
  windows_build = if ($os) { "$($os.BuildNumber)$ubr" } else { '' }
  architecture = if ($os -and $os.OSArchitecture) { [string]$os.OSArchitecture } else { '64-bit' }
  install_date = $installDate
} | ConvertTo-Json -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success || out.stdout.trim().is_empty() {
            return Err("Không thể đọc thông tin bản quyền Windows.".to_string());
        }
        serde_json::from_str::<LicenseInfo>(&out.stdout)
            .map_err(|e| format!("Lỗi phân tích thông tin bản quyền: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi luồng đọc bản quyền: {}", e))?
}

fn is_valid_product_key(key: &str) -> bool {
    let parts: Vec<&str> = key.split('-').collect();
    parts.len() == 5
        && parts
            .iter()
            .all(|p| p.len() == 5 && p.chars().all(|c| c.is_ascii_alphanumeric()))
}

#[tauri::command]
pub async fn activate_windows_key(product_key: String) -> Result<LicenseActionResult, String> {
    let key = product_key.trim().to_ascii_uppercase();
    if !is_valid_product_key(&key) {
        return Ok(LicenseActionResult {
            ok: false,
            message: "Định dạng Product Key không hợp lệ (cần đúng 25 ký tự dạng XXXXX-XXXXX-XXXXX-XXXXX-XXXXX).".to_string(),
            detail: None,
        });
    }

    tauri::async_runtime::spawn_blocking(move || {
        if !shell::is_elevated() {
            return Ok(LicenseActionResult {
                ok: false,
                message: "Cần chạy ứng dụng với quyền Administrator để kích hoạt Windows.".to_string(),
                detail: None,
            });
        }

        let ipk = shell::run_hidden("cscript.exe", &["//Nologo", r"C:\Windows\System32\slmgr.vbs", "/ipk", &key])?;
        if !ipk.success {
            let err = format!("{} {}", ipk.stdout, ipk.stderr).trim().to_string();
            logger::write_log("error", "license", "activate_ipk", &err);
            return Ok(LicenseActionResult {
                ok: false,
                message: "Không thể nạp Product Key vào hệ thống.".to_string(),
                detail: Some(err),
            });
        }

        let ato = shell::run_hidden("cscript.exe", &["//Nologo", r"C:\Windows\System32\slmgr.vbs", "/ato"])?;
        let combined = format!("{} {}", ato.stdout, ato.stderr).trim().to_string();
        let ok = ato.success && !combined.to_ascii_lowercase().contains("error");
        let msg = if ok {
            "Đã nạp khóa và kích hoạt bản quyền Windows thành công.".to_string()
        } else {
            "Đã nạp Product Key nhưng kích hoạt chưa thành công — hãy kiểm tra kết nối mạng hoặc tính hợp lệ của key.".to_string()
        };
        logger::write_log(if ok { "success" } else { "warning" }, "license", "activate", &msg);

        Ok(LicenseActionResult {
            ok,
            message: msg,
            detail: if combined.is_empty() { None } else { Some(combined) },
        })
    })
    .await
    .map_err(|e| format!("Lỗi kích hoạt Windows: {}", e))?
}

#[tauri::command]
pub async fn backup_license_info() -> Result<LicenseActionResult, String> {
    let info = get_windows_license_info().await?;
    tauri::async_runtime::spawn_blocking(move || {
        let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
        let dir = shell::backups_dir().join("license");
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Không thể tạo thư mục sao lưu bản quyền: {}", e))?;
        let file_path = dir.join(format!("license_info_{}.json", stamp));
        let json = serde_json::to_string_pretty(&info)
            .map_err(|e| format!("Lỗi xuất JSON bản quyền: {}", e))?;
        fs::write(&file_path, json)
            .map_err(|e| format!("Không thể ghi file sao lưu bản quyền: {}", e))?;

        let path_str = file_path.to_string_lossy().to_string();
        logger::write_log("success", "license", "backup", &format!("Đã sao lưu tại {}", path_str));
        Ok(LicenseActionResult {
            ok: true,
            message: "Đã sao lưu thông tin bản quyền Windows.".to_string(),
            detail: Some(path_str),
        })
    })
    .await
    .map_err(|e| format!("Lỗi luồng sao lưu bản quyền: {}", e))?
}

#[tauri::command]
pub async fn clear_current_product_key() -> Result<LicenseActionResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if !shell::is_elevated() {
            return Ok(LicenseActionResult {
                ok: false,
                message: "Cần chạy ứng dụng với quyền Administrator để gỡ Product Key.".to_string(),
                detail: None,
            });
        }

        let upk = shell::run_hidden("cscript.exe", &["//Nologo", r"C:\Windows\System32\slmgr.vbs", "/upk"])?;
        let _ = shell::run_hidden("cscript.exe", &["//Nologo", r"C:\Windows\System32\slmgr.vbs", "/cpky"]);
        let msg = if upk.success {
            "Đã gỡ Product Key hiện tại khỏi hệ thống và xóa cache Registry."
        } else {
            "Không thể gỡ Product Key hiện tại (có thể máy chưa nạp key)."
        };
        logger::write_log(if upk.success { "success" } else { "warning" }, "license", "clear_key", msg);
        Ok(LicenseActionResult {
            ok: upk.success,
            message: msg.to_string(),
            detail: None,
        })
    })
    .await
    .map_err(|e| format!("Lỗi gỡ Product Key: {}", e))?
}

#[tauri::command]
pub fn open_activation_settings() -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg("ms-settings:activation")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở trang Activation Settings: {}", e))
}
