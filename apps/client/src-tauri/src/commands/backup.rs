use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupDriveItem {
    pub letter: String,
    pub label: String,
    pub file_system: String,
    pub free_gb: f64,
    pub total_gb: f64,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestorePointItem {
    pub sequence_number: i64,
    pub description: String,
    pub creation_time: String,
    pub restore_point_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupOverview {
    pub drives: Vec<BackupDriveItem>,
    pub restore_points: Vec<RestorePointItem>,
    pub default_backup_dir: String,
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
    logger::write_log(level, "backup", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path,
    }
}

fn normalize_drive_letter(drive: &str) -> Result<String, String> {
    let cleaned = drive.trim().trim_end_matches(['\\', '/']).to_uppercase();
    if cleaned.len() == 2 && cleaned.ends_with(':') && cleaned.chars().next().unwrap().is_ascii_alphabetic() {
        Ok(cleaned)
    } else if cleaned.len() == 1 && cleaned.chars().next().unwrap().is_ascii_alphabetic() {
        Ok(format!("{}:", cleaned))
    } else {
        Err(format!("Ổ đĩa không hợp lệ: {}", drive))
    }
}

fn restore_guide_text(folder_name: &str) -> String {
    format!(
        "=========================================================\r\n\
         HUONG DAN KHOI PHUC BACKUP WINDOWS (QA AIO Tool)\r\n\
         Thu muc backup: {folder}\r\n\
         =========================================================\r\n\r\n\
         1. KHOI PHUC TOAN BO DRIVER:\r\n\
            Mo PowerShell / CMD voi quyen Administrator tai thu muc nay va chay:\r\n\
            pnputil /add-driver \".\\Drivers\\*.inf\" /subdirs /install\r\n\r\n\
         2. KHOI PHUC CAU HINH WI-FI (ke ca mat khau):\r\n\
            Mo PowerShell voi quyen Administrator tai thu muc nay va chay:\r\n\
            Get-ChildItem \".\\WiFi\\*.xml\" | ForEach-Object {{ netsh wlan add profile filename=\"$($_.FullName)\" }}\r\n\r\n\
         3. XEM LAI BAN QUYEN WINDOWS & DANH SACH PHAN MEM:\r\n\
            - Ban quyen / OEM Key: mo file License_Info.txt\r\n\
            - IP / DNS / Route cu: mo file Network_Info.txt\r\n\
            - Danh sach phan mem da cai: mo file Installed_Apps.csv (bang Excel)\r\n\r\n\
         4. KHOI PHUC BANG SYSTEM RESTORE POINT:\r\n\
            - Bam Win + R -> go: rstrui.exe -> Enter\r\n\
            - Chon diem khoi phuc (Restore Point) -> Next -> Finish\r\n\r\n\
         5. KHOI PHUC FULL SYSTEM IMAGE (WindowsImageBackup):\r\n\
            - Vao Settings -> System -> Recovery -> Restart now (hoac giu Shift + Restart)\r\n\
            - Chon Troubleshoot -> Advanced options -> System Image Recovery\r\n\
            - Chon thu muc WindowsImageBackup tren o dia ngoai -> lam theo huong dan.\r\n",
        folder = folder_name
    )
}

#[tauri::command]
pub async fn get_backup_overview() -> Result<BackupOverview, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$sysDrive = if ($env:SystemDrive) { $env:SystemDrive.TrimEnd('\').ToUpper() } else { 'C:' }
$drives = @()
foreach ($d in (Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DriveType=2 OR DriveType=3" -ErrorAction SilentlyContinue)) {
  $letter = ([string]$d.DeviceID).ToUpper()
  $totalGb = if ($d.Size) { [math]::Round([double]$d.Size / 1GB, 1) } else { 0 }
  $freeGb = if ($d.FreeSpace) { [math]::Round([double]$d.FreeSpace / 1GB, 1) } else { 0 }
  $drives += [PSCustomObject]@{
    letter = $letter
    label = if ($d.VolumeName) { [string]$d.VolumeName } else { 'Local Disk' }
    file_system = if ($d.FileSystem) { [string]$d.FileSystem } else { 'Unknown' }
    free_gb = $freeGb
    total_gb = $totalGb
    is_system = ($letter -eq $sysDrive)
  }
}

$rps = @()
try {
  foreach ($rp in (Get-ComputerRestorePoint -ErrorAction Stop | Sort-Object SequenceNumber -Descending | Select-Object -First 10)) {
    $created = ''
    try {
      $created = [System.Management.ManagementDateTimeConverter]::ToDateTime($rp.CreationTime).ToString('yyyy-MM-dd HH:mm')
    } catch {
      $created = [string]$rp.CreationTime
    }
    $rpType = switch ([int]$rp.RestorePointType) {
      0 { 'Cài ứng dụng' }
      1 { 'Gỡ ứng dụng' }
      10 { 'Cài driver' }
      12 { 'Thay đổi cấu hình' }
      default { 'Khác' }
    }
    $rps += [PSCustomObject]@{
      sequence_number = [int64]$rp.SequenceNumber
      description = [string]$rp.Description
      creation_time = $created
      restore_point_type = $rpType
    }
  }
} catch {
  $rps = @()
}

[PSCustomObject]@{
  drives = $drives
  restore_points = $rps
} | ConvertTo-Json -Depth 4 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể lấy thông tin ổ đĩa / Restore Point: {}", out.stderr));
        }

        #[derive(Deserialize)]
        struct RawOverview {
            drives: Vec<BackupDriveItem>,
            restore_points: Vec<RestorePointItem>,
        }

        let raw: RawOverview = serde_json::from_str(&out.stdout)
            .map_err(|e| format!("Lỗi đọc thông tin backup: {}", e))?;

        Ok(BackupOverview {
            drives: raw.drives,
            restore_points: raw.restore_points,
            default_backup_dir: shell::backups_dir().to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc thông tin backup: {}", e))?
}

#[tauri::command]
pub async fn create_restore_point(description: Option<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    let desc = description
        .unwrap_or_else(|| "QA AIO Tool Backup".to_string())
        .trim()
        .replace('\'', "''");
    let safe_desc = if desc.is_empty() {
        "QA AIO Tool Backup".to_string()
    } else {
        desc.chars().take(80).collect()
    };

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = format!(
            r#"
$sysDrive = if ($env:SystemDrive) {{ "$env:SystemDrive\" }} else {{ 'C:\' }}
try {{ Enable-ComputerRestore -Drive $sysDrive -ErrorAction SilentlyContinue }} catch {{}}
$srKey = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
if (Test-Path $srKey) {{
  Set-ItemProperty -Path $srKey -Name 'SystemRestorePointCreationFrequency' -Type DWord -Value 0 -ErrorAction SilentlyContinue
}}
Checkpoint-Computer -Description '{desc}' -RestorePointType 'MODIFY_SETTINGS'
"#,
            desc = safe_desc
        );

        let out = shell::run_powershell(&script)?;
        if out.success {
            steps.push(StepResult {
                label: "Bật System Protection & tạo Restore Point".to_string(),
                status: "success".to_string(),
                detail: format!("Đã tạo điểm khôi phục: {}", safe_desc),
            });
            Ok(finalize_result(
                "create_restore_point",
                true,
                format!("Đã tạo System Restore Point \"{}\" thành công.", safe_desc),
                steps,
                started,
                None,
            ))
        } else {
            let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
            steps.push(StepResult {
                label: "Tạo System Restore Point".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            Ok(finalize_result(
                "create_restore_point",
                false,
                format!("Không thể tạo System Restore Point: {}", err),
                steps,
                started,
                None,
            ))
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tạo Restore Point: {}", e))?
}

#[tauri::command]
pub async fn create_standard_backup(
    target_drive: String,
    include_drivers: bool,
    include_wifi: bool,
    include_license: bool,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let drive = normalize_drive_letter(&target_drive)?;

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string());
        let ts_out = shell::run_powershell("(Get-Date).ToString('yyyyMMdd_HHmm')")?;
        let ts = if ts_out.success && !ts_out.stdout.is_empty() {
            ts_out.stdout
        } else {
            "backup".to_string()
        };

        let folder_name = format!("QA_Windows_Backup_{}_{}", hostname, ts);
        let root_dir = PathBuf::from(format!("{}\\{}", drive, folder_name));
        fs::create_dir_all(&root_dir)
            .map_err(|e| format!("Không thể tạo thư mục backup `{}`: {}", root_dir.display(), e))?;

        // 1. Installed Apps + Network Info
        let apps_script = format!(
            r#"
$dest = '{dest}'
ipconfig /all > (Join-Path $dest 'Network_Info.txt')
route print >> (Join-Path $dest 'Network_Info.txt')
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = Get-ItemProperty $paths -ErrorAction SilentlyContinue |
  Where-Object {{ $_.DisplayName }} |
  Select-Object DisplayName, DisplayVersion, Publisher, InstallDate |
  Sort-Object DisplayName -Unique
$apps | Export-Csv -Path (Join-Path $dest 'Installed_Apps.csv') -NoTypeInformation -Encoding UTF8
"#,
            dest = root_dir.to_string_lossy().replace('\'', "''")
        );
        let apps_out = shell::run_powershell(&apps_script)?;
        steps.push(StepResult {
            label: "Sao lưu danh sách phần mềm & cấu hình mạng".to_string(),
            status: if apps_out.success { "success" } else { "error" }.to_string(),
            detail: if apps_out.success {
                "Đã lưu Installed_Apps.csv và Network_Info.txt".to_string()
            } else {
                apps_out.stderr
            },
        });

        // 2. License Info
        if include_license {
            let lic_script = format!(
                r#"
$dest = '{dest}'
$oem = (Get-CimInstance -ClassName SoftwareLicensingService -ErrorAction SilentlyContinue).OA3xOriginalProductKey
$dli = cscript //nologo "$env:SystemRoot\System32\slmgr.vbs" /dli
$content = @("OEM BIOS Key: $(if ($oem) {{ $oem }} else {{ 'Không có' }})", "", ($dli -join "`r`n"))
Set-Content -Path (Join-Path $dest 'License_Info.txt') -Value $content -Encoding UTF8
"#,
                dest = root_dir.to_string_lossy().replace('\'', "''")
            );
            let lic_out = shell::run_powershell(&lic_script)?;
            steps.push(StepResult {
                label: "Sao lưu thông tin bản quyền Windows".to_string(),
                status: if lic_out.success { "success" } else { "error" }.to_string(),
                detail: if lic_out.success {
                    "Đã lưu License_Info.txt".to_string()
                } else {
                    lic_out.stderr
                },
            });
        }

        // 3. Wi-Fi Profiles
        if include_wifi {
            let wifi_dir = root_dir.join("WiFi");
            let _ = fs::create_dir_all(&wifi_dir);
            let wifi_arg = format!("folder={}", wifi_dir.to_string_lossy());
            let wifi_out = shell::run_hidden("netsh.exe", &["wlan", "export", "profile", "key=clear", &wifi_arg]);
            match wifi_out {
                Ok(out) => steps.push(StepResult {
                    label: "Sao lưu hồ sơ Wi-Fi & mật khẩu".to_string(),
                    status: if out.success { "success" } else { "warning" }.to_string(),
                    detail: if out.success {
                        "Đã xuất file XML Wi-Fi vào thư mục \\WiFi".to_string()
                    } else {
                        "Máy không có Wi-Fi hoặc chưa có hồ sơ đã lưu.".to_string()
                    },
                }),
                Err(e) => steps.push(StepResult {
                    label: "Sao lưu hồ sơ Wi-Fi & mật khẩu".to_string(),
                    status: "error".to_string(),
                    detail: e,
                }),
            }
        }

        // 4. Drivers
        if include_drivers {
            let drv_dir = root_dir.join("Drivers");
            let _ = fs::create_dir_all(&drv_dir);
            let drv_str = drv_dir.to_string_lossy().to_string();
            let drv_out = shell::run_hidden("pnputil.exe", &["/export-driver", "*", &drv_str]);
            match drv_out {
                Ok(out) => steps.push(StepResult {
                    label: "Xuất toàn bộ Driver bên thứ 3 (pnputil)".to_string(),
                    status: if out.success { "success" } else { "error" }.to_string(),
                    detail: if out.success {
                        format!("Đã xuất driver vào {}", drv_str)
                    } else {
                        if out.stderr.is_empty() { out.stdout } else { out.stderr }
                    },
                }),
                Err(e) => steps.push(StepResult {
                    label: "Xuất toàn bộ Driver bên thứ 3 (pnputil)".to_string(),
                    status: "error".to_string(),
                    detail: e,
                }),
            }
        }

        // 5. Restore Guide TXT
        let guide_path = root_dir.join("HUONG_DAN_KHOI_PHUC.txt");
        let _ = fs::write(&guide_path, restore_guide_text(&root_dir.to_string_lossy()));
        steps.push(StepResult {
            label: "Tạo file hướng dẫn khôi phục".to_string(),
            status: "success".to_string(),
            detail: guide_path.to_string_lossy().to_string(),
        });

        let ok_count = steps.iter().filter(|s| s.status == "success").count();
        let all_ok = ok_count >= steps.len().saturating_sub(1);
        let msg = format!(
            "Đã tạo bản backup Windows chuẩn ({}/{} bước thành công) tại {}",
            ok_count,
            steps.len(),
            root_dir.display()
        );

        Ok(finalize_result(
            "create_standard_backup",
            all_ok,
            msg,
            steps,
            started,
            Some(root_dir.to_string_lossy().to_string()),
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tạo backup chuẩn: {}", e))?
}

#[tauri::command]
pub async fn create_system_image_backup(target_drive: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let drive = normalize_drive_letter(&target_drive)?;
    let sys_drive = std::env::var("SystemDrive")
        .unwrap_or_else(|_| "C:".to_string())
        .to_uppercase();

    if drive == sys_drive {
        return Err(format!(
            "Không thể lưu Full System Image trực tiếp lên ổ hệ thống ({}). Vui lòng chọn ổ D:, E: hoặc ổ cứng gắn ngoài.",
            sys_drive
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let target_arg = format!("-backupTarget:{}", drive);
        let include_arg = format!("-include:{}", sys_drive);

        let out = shell::run_hidden(
            "wbadmin.exe",
            &["start", "backup", &target_arg, &include_arg, "-allCritical", "-quiet"],
        )?;

        let detail = if out.stdout.is_empty() {
            out.stderr.clone()
        } else {
            out.stdout.clone()
        };
        let short_detail = if detail.len() > 800 {
            format!("{}...", &detail[..800])
        } else {
            detail
        };

        steps.push(StepResult {
            label: format!("Tạo Full System Image ({} → {})", sys_drive, drive),
            status: if out.success { "success" } else { "error" }.to_string(),
            detail: short_detail.clone(),
        });

        let msg = if out.success {
            format!(
                "Đã tạo Full System Image (WindowsImageBackup) thành công trên ổ {}.",
                drive
            )
        } else {
            format!(
                "Không thể tạo Full System Image (mã lỗi {:?}). Kiểm tra dung lượng trống và định dạng NTFS trên ổ {}.",
                out.code, drive
            )
        };

        Ok(finalize_result(
            "create_system_image_backup",
            out.success,
            msg,
            steps,
            started,
            if out.success {
                Some(format!("{}\\WindowsImageBackup", drive))
            } else {
                None
            },
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tạo System Image: {}", e))?
}

#[tauri::command]
pub fn open_backup_utility(target: String) -> Result<(), String> {
    let result = match target.as_str() {
        "rstrui" => Command::new("rstrui.exe").spawn(),
        "sdclt" => Command::new("sdclt.exe").spawn(),
        "recovery" => Command::new("explorer.exe").arg("ms-settings:recovery").spawn(),
        path => Command::new("explorer.exe").arg(path).spawn(),
    };
    result
        .map(|_| ())
        .map_err(|e| format!("Không thể mở `{}`: {}", target, e))
}
