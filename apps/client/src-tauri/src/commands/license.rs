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
pub struct OfficeLicenseEntry {
    pub license_name: String,
    pub license_description: String,
    pub status: String,         // "licensed" | "grace" | "unlicensed" | "unknown"
    pub status_text: String,
    pub partial_key: Option<String>,
    pub remaining_grace: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficeLicenseInfo {
    pub installed: bool,
    pub product_release_ids: Option<String>,
    pub version: Option<String>,
    pub architecture: Option<String>,
    pub ospp_found: bool,
    pub entries: Vec<OfficeLicenseEntry>,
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

#[tauri::command]
pub async fn get_office_license_info() -> Result<OfficeLicenseInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$c2r = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Office\ClickToRun\Configuration' -ErrorAction SilentlyContinue
$releaseIds = if ($c2r -and $c2r.ProductReleaseIds) { [string]$c2r.ProductReleaseIds } else { $null }
$version = if ($c2r -and $c2r.VersionToReport) { [string]$c2r.VersionToReport } else { $null }
$arch = if ($c2r -and $c2r.Platform) { [string]$c2r.Platform } else { $null }

$osppCandidates = @(
  'C:\Program Files\Microsoft Office\Office16\ospp.vbs',
  'C:\Program Files (x86)\Microsoft Office\Office16\ospp.vbs',
  'C:\Program Files\Microsoft Office\Office15\ospp.vbs',
  'C:\Program Files (x86)\Microsoft Office\Office15\ospp.vbs',
  'C:\Program Files\Microsoft Office\Office14\ospp.vbs',
  'C:\Program Files (x86)\Microsoft Office\Office14\ospp.vbs'
)
$ospp = $osppCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

$entries = @()
if ($ospp) {
  $raw = & cscript.exe //Nologo $ospp /dstatus 2>$null
  $blocks = ($raw -join "`n") -split '-{10,}'
  foreach ($block in $blocks) {
    if ($block -match 'LICENSE NAME:\s*(.+)') {
      $licName = $matches[1].Trim()
      $licDesc = if ($block -match 'LICENSE DESCRIPTION:\s*(.+)') { $matches[1].Trim() } else { '' }
      $licStatRaw = if ($block -match 'LICENSE STATUS:\s*(.+)') { $matches[1].Trim() } else { '' }
      $partial = if ($block -match 'Last 5 characters of installed product key:\s*([A-Z0-9]{5})') { $matches[1].Trim() } else { $null }
      $grace = if ($block -match 'REMAINING GRACE:\s*(.+)') { $matches[1].Trim() } else { $null }

      $status = if ($licStatRaw -match 'LICENSED') { 'licensed' }
        elseif ($licStatRaw -match 'GRACE') { 'grace' }
        elseif ($licStatRaw -match 'NOTIFICATIONS|OOB_GRACE|UNLICENSED') { 'unlicensed' }
        else { 'unknown' }

      $statusText = switch ($status) {
        'licensed' { 'Đã kích hoạt' }
        'grace' { 'Thời gian ân hạn / Dùng thử' }
        'unlicensed' { 'Chưa kích hoạt / Hết hạn' }
        default { if ($licStatRaw) { $licStatRaw } else { 'Không xác định' } }
      }

      $entries += [PSCustomObject]@{
        license_name = $licName
        license_description = $licDesc
        status = $status
        status_text = $statusText
        partial_key = $partial
        remaining_grace = $grace
      }
    }
  }
}

$installed = [bool]($releaseIds -or $ospp -or ($entries.Count -gt 0))
[PSCustomObject]@{
  installed = $installed
  product_release_ids = $releaseIds
  version = $version
  architecture = $arch
  ospp_found = [bool]$ospp
  entries = $entries
} | ConvertTo-Json -Depth 4 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success || out.stdout.trim().is_empty() {
            return Err("Không thể đọc thông tin bản quyền Office.".to_string());
        }
        serde_json::from_str::<OfficeLicenseInfo>(out.stdout.trim())
            .map_err(|e| format!("Lỗi phân tích thông tin bản quyền Office: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi luồng đọc bản quyền Office: {}", e))?
}

/// Official Microsoft generic Pro upgrade-only key (switches edition Home -> Pro, does NOT activate illegally).
const MS_GENERIC_PRO_UPGRADE_KEY: &str = "VK7JG-NPHTM-C97JM-9MPGT-3V66T";

fn is_valid_product_key(key: &str) -> bool {
    let parts: Vec<&str> = key.split('-').collect();
    parts.len() == 5
        && parts
            .iter()
            .all(|p| p.len() == 5 && p.chars().all(|c| c.is_ascii_alphanumeric()))
}

#[tauri::command]
pub async fn upgrade_windows_home_to_pro(
    product_key: Option<String>,
    use_generic_upgrade_key: bool,
) -> Result<super::printer_fix::ActionResult, String> {
    let started = std::time::Instant::now();
    let chosen_key = if use_generic_upgrade_key {
        MS_GENERIC_PRO_UPGRADE_KEY.to_string()
    } else {
        let k = product_key.unwrap_or_default().trim().to_uppercase();
        if !is_valid_product_key(&k) {
            return Err(
                "Key không hợp lệ. Vui lòng nhập đúng định dạng XXXXX-XXXXX-XXXXX-XXXXX-XXXXX hoặc chọn dùng key chuyển phiên bản chính hãng của Microsoft.".to_string()
            );
        }
        k
    };

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();

        // 1. Check current edition
        let ed_out = shell::run_powershell(
            "(Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -Name EditionID -ErrorAction SilentlyContinue).EditionID",
        )?;
        let edition = ed_out.stdout.trim().to_string();
        if !edition.is_empty() && !edition.to_lowercase().contains("core") {
            steps.push(super::printer_fix::StepResult {
                name: "Kiểm tra phiên bản Windows hiện tại".to_string(),
                ok: true,
                detail: format!("Máy đang chạy phiên bản `{}` (không phải Home).", edition),
            });
            return Ok(super::printer_fix::ActionResult {
                ok: true,
                action_name: "upgrade_windows_home_to_pro".to_string(),
                message: format!(
                    "Máy đã ở phiên bản {} (không cần nâng cấp từ Home lên Pro).",
                    edition
                ),
                steps,
                duration_ms: started.elapsed().as_millis() as u64,
                backup_path: None,
            });
        }

        steps.push(super::printer_fix::StepResult {
            name: "Kiểm tra phiên bản Windows hiện tại".to_string(),
            ok: true,
            detail: format!("Phát hiện phiên bản Home (`{}`)", if edition.is_empty() { "Core" } else { &edition }),
        });

        // 2. Ensure LicenseManager service is started
        let _ = shell::run_powershell(
            "Start-Service -Name LicenseManager -ErrorAction SilentlyContinue; Set-Service -Name wuauserv -StartupType Manual -ErrorAction SilentlyContinue",
        );

        // 3. Run changepk.exe with chosen key (official Microsoft edition upgrade utility)
        let pk_arg = format!("/ProductKey");
        let spawn_res = std::process::Command::new("changepk.exe")
            .args([&pk_arg, &chosen_key])
            .spawn();

        match spawn_res {
            Ok(_) => {
                let note = if use_generic_upgrade_key {
                    "Đã khởi chạy nâng cấp bằng key chuyển phiên bản công khai của Microsoft (sau khi máy khởi động lại, vui lòng kích hoạt bằng bản quyền Pro hợp lệ của bạn)."
                } else {
                    "Đã khởi chạy nâng cấp Windows Home → Pro bằng key bạn cung cấp. Vui lòng lưu công việc và làm theo cửa sổ hệ thống."
                };
                steps.push(super::printer_fix::StepResult {
                    name: "Chạy changepk.exe để chuyển Edition sang Pro".to_string(),
                    ok: true,
                    detail: "Đã mở trình nâng cấp chính thức của Windows.".to_string(),
                });
                logger::write_log("success", "license", "upgrade_windows_home_to_pro", note);
                Ok(super::printer_fix::ActionResult {
                    ok: true,
                    action_name: "upgrade_windows_home_to_pro".to_string(),
                    message: note.to_string(),
                    steps,
                    duration_ms: started.elapsed().as_millis() as u64,
                    backup_path: None,
                })
            }
            Err(e) => {
                let msg = format!("Không thể khởi chạy changepk.exe: {}", e);
                steps.push(super::printer_fix::StepResult {
                    name: "Chạy changepk.exe để chuyển Edition sang Pro".to_string(),
                    ok: false,
                    detail: msg.clone(),
                });
                logger::write_log("error", "license", "upgrade_windows_home_to_pro", &msg);
                Ok(super::printer_fix::ActionResult {
                    ok: false,
                    action_name: "upgrade_windows_home_to_pro".to_string(),
                    message: msg,
                    steps,
                    duration_ms: started.elapsed().as_millis() as u64,
                    backup_path: None,
                })
            }
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ nâng cấp Windows: {}", e))?
}

#[tauri::command]
pub async fn export_home_to_pro_script() -> Result<super::printer_fix::ActionResult, String> {
    let started = std::time::Instant::now();
    let dir = shell::backups_dir();
    let file_path = dir.join("upgrade_windows_home_to_pro.bat");

    let script_content = format!(
        "@echo off\r\n\
         chcp 65001 >nul\r\n\
         title Upgrade Windows Home to Pro (QA AIO Tool)\r\n\
         echo ====================================================\r\n\
         echo   NANG CAP WINDOWS 10/11 HOME -> PRO (CHINH HANG)\r\n\
         echo ====================================================\r\n\
         echo.\r\n\
         echo Luu y: Chay file nay bang quyen Administrator.\r\n\
         echo Script dung changepk.exe voi key chuyen phien ban cong khai\r\n\
         echo cua Microsoft ({key}) - KHONG phai crack.\r\n\
         echo Sau khi khoi dong lai, hay kich hoat bang key Pro hop le.\r\n\
         echo.\r\n\
         pause\r\n\
         echo Dang kiem tra va bat dich vu LicenseManager...\r\n\
         sc config LicenseManager start= demand >nul 2>&1\r\n\
         net start LicenseManager >nul 2>&1\r\n\
         echo Dang khoi chay nang cap Edition...\r\n\
         changepk.exe /ProductKey {key}\r\n\
         echo.\r\n\
         echo Hoan tat lenh. Vui long theo doi cua so Windows Upgrade.\r\n\
         pause\r\n",
        key = MS_GENERIC_PRO_UPGRADE_KEY
    );

    std::fs::write(&file_path, script_content)
        .map_err(|e| format!("Không thể ghi file script: {}", e))?;

    let path_str = file_path.to_string_lossy().to_string();
    logger::write_log(
        "success",
        "license",
        "export_home_to_pro_script",
        &format!("Đã xuất script tại {}", path_str),
    );

    Ok(super::printer_fix::ActionResult {
        ok: true,
        action_name: "export_home_to_pro_script".to_string(),
        message: format!("Đã xuất file script nâng cấp tại {}", path_str),
        steps: vec![super::printer_fix::StepResult {
            name: "Xuất file upgrade_windows_home_to_pro.bat".to_string(),
            ok: true,
            detail: path_str.clone(),
        }],
        duration_ms: started.elapsed().as_millis() as u64,
        backup_path: Some(path_str),
    })
}

