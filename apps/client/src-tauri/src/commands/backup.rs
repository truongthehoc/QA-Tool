use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;
use tauri::{AppHandle, Emitter};

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

pub const WINDOWS_BACKUP_PROGRESS_EVENT: &str = "windows-backup-progress";
pub const QA_WINDOWS_BACKUP_DIR_NAME: &str = "QA_WindowsBackups";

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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowsImageBackupItem {
    pub name: String,
    pub path: String,
    pub kind: String, // "vhdx" | "wim" | "esd"
    pub size_gb: f64,
    pub created_at: String,
    pub drive: String,
    pub has_metadata: bool,
    pub motherboard: Option<String>,
    pub windows_version: Option<String>,
    pub hostname: Option<String>,
    pub apps_count: Option<u32>,
    pub metadata_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowsImageOverview {
    pub system_used_gb: f64,
    pub motherboard_code: String,
    pub windows_short: String,
    pub hostname: String,
    pub suggested_vhdx_name: String,
    pub suggested_wim_name: String,
    pub disk2vhd_found: bool,
    pub disk2vhd_path: Option<String>,
    pub backups: Vec<WindowsImageBackupItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupProgressEvent {
    pub step: u8,
    pub total_steps: u8,
    pub percent: u8,
    pub label: String,
    pub status: String, // "running" | "success" | "error"
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct BackupMetadataFile {
    hostname: String,
    motherboard: String,
    windows_version: String,
    created_at: String,
    backup_file: String,
    kind: String,
    size_gb: f64,
    installed_apps: Vec<String>,
}

fn emit_backup_progress(
    app: &AppHandle,
    step: u8,
    total_steps: u8,
    percent: u8,
    label: &str,
    status: &str,
    detail: &str,
) {
    let _ = app.emit(
        WINDOWS_BACKUP_PROGRESS_EVENT,
        BackupProgressEvent {
            step,
            total_steps,
            percent,
            label: label.to_string(),
            status: status.to_string(),
            detail: detail.to_string(),
        },
    );
}

fn sanitize_backup_stem(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .trim()
        .trim_end_matches(".vhdx")
        .trim_end_matches(".VHDX")
        .trim_end_matches(".wim")
        .trim_end_matches(".WIM")
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.chars().take(72).collect()
    }
}

fn default_tools_dir() -> PathBuf {
    let base = std::env::var("ProgramData").unwrap_or_else(|_| "C:\\ProgramData".to_string());
    PathBuf::from(base).join("QA_AIO_Tool").join("tools")
}

fn find_local_disk2vhd() -> Option<PathBuf> {
    let mut candidates = vec![
        default_tools_dir().join("disk2vhd64.exe"),
        default_tools_dir().join("disk2vhd.exe"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("tools").join("disk2vhd64.exe"));
            candidates.push(dir.join("disk2vhd64.exe"));
        }
    }
    candidates.into_iter().find(|p| p.exists())
}

fn collect_installed_apps_and_info() -> (String, String, String, Vec<String>) {
    let script = r#"
$ErrorActionPreference = 'Continue'
$mb = ''
try {
  $bb = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue
  $mb = if ($bb.Product) { [string]$bb.Product } else { '' }
} catch {}
if (-not $mb) { $mb = 'UnknownMB' }
$mb = ($mb -replace '[^A-Za-z0-9_-]', '_').Trim('_')
if (-not $mb) { $mb = 'UnknownMB' }

$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
$build = if ($os.BuildNumber) { [int]$os.BuildNumber } else { 0 }
$winShort = if ($build -ge 22000) { 'Win11' } elseif ($build -ge 10240) { 'Win10' } else { 'Windows' }
$winVer = if ($os.Caption) { "$($os.Caption) (Build $build)" } else { "$winShort (Build $build)" }

$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = @(Get-ItemProperty $paths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and $_.DisplayName.Trim() -ne '' } |
  Select-Object -ExpandProperty DisplayName |
  Sort-Object -Unique)

[PSCustomObject]@{
  motherboard = $mb
  win_short = $winShort
  win_ver = $winVer
  apps = $apps
} | ConvertTo-Json -Depth 3 -Compress
"#;

    let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string());
    if let Ok(out) = shell::run_powershell(script) {
        if out.success && !out.stdout.trim().is_empty() {
            #[derive(Deserialize)]
            struct SysSnap {
                motherboard: String,
                win_short: String,
                win_ver: String,
                apps: Vec<String>,
            }
            if let Ok(snap) = serde_json::from_str::<SysSnap>(out.stdout.trim()) {
                return (snap.motherboard, snap.win_short, snap.win_ver, snap.apps);
            }
        }
    }
    ("UnknownMB".to_string(), "Windows".to_string(), hostname, Vec::new())
}

fn current_date_stamp() -> String {
    if let Ok(out) = shell::run_powershell("(Get-Date).ToString('yyyyMMdd')") {
        if out.success && !out.stdout.trim().is_empty() {
            return out.stdout.trim().to_string();
        }
    }
    "backup".to_string()
}

fn current_datetime_label() -> String {
    if let Ok(out) = shell::run_powershell("(Get-Date).ToString('yyyy-MM-dd HH:mm')") {
        if out.success && !out.stdout.trim().is_empty() {
            return out.stdout.trim().to_string();
        }
    }
    "".to_string()
}

#[tauri::command]
pub async fn get_windows_image_overview() -> Result<WindowsImageOverview, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string());
        let (mb, win_short, _win_ver, _) = collect_installed_apps_and_info();
        let date_stamp = current_date_stamp();
        let base_stem = format!("QA_WinBackup_{}_{}_{}", mb, win_short, date_stamp);
        let disk2vhd = find_local_disk2vhd();

        let script = r#"
$ErrorActionPreference = 'Continue'
$sysDrive = if ($env:SystemDrive) { $env:SystemDrive.TrimEnd('\').ToUpper() } else { 'C:' }
$sysDisk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$sysDrive'" -ErrorAction SilentlyContinue
$usedGb = 0
if ($sysDisk -and $sysDisk.Size) {
  $usedGb = [math]::Round(([double]$sysDisk.Size - [double]$sysDisk.FreeSpace) / 1GB, 1)
}

$items = @()
$drives = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=2 OR DriveType=3" -ErrorAction SilentlyContinue)
foreach ($d in $drives) {
  $letter = ([string]$d.DeviceID).ToUpper()
  if ($letter -eq $sysDrive) { continue }
  $dir = Join-Path "$letter\" 'QA_WindowsBackups'
  if (-not (Test-Path -LiteralPath $dir -PathType Container)) { continue }
  $files = @(Get-ChildItem -LiteralPath $dir -File -Recurse -ErrorAction SilentlyContinue |
    Where-Object { $_.Extension -in '.vhdx', '.wim', '.esd' } |
    Sort-Object LastWriteTime -Descending)
  foreach ($f in $files) {
    $stem = [System.IO.Path]::GetFileNameWithoutExtension($f.Name)
    $metaPath = Join-Path $f.DirectoryName "$stem.meta.json"
    $hasMeta = Test-Path -LiteralPath $metaPath -PathType Leaf
    $items += [PSCustomObject]@{
      name = [string]$f.Name
      path = [string]$f.FullName
      kind = $f.Extension.TrimStart('.').ToLower()
      size_gb = [math]::Round($f.Length / 1GB, 2)
      created_at = $f.LastWriteTime.ToString('yyyy-MM-dd HH:mm')
      drive = $letter
      has_metadata = [bool]$hasMeta
      metadata_path = if ($hasMeta) { $metaPath } else { $null }
    }
  }
}

[PSCustomObject]@{
  system_used_gb = $usedGb
  items = $items
} | ConvertTo-Json -Depth 4 -Compress
"#;

        let out = shell::run_powershell(script)?;
        #[derive(Deserialize)]
        struct RawScanItem {
            name: String,
            path: String,
            kind: String,
            size_gb: f64,
            created_at: String,
            drive: String,
            has_metadata: bool,
            metadata_path: Option<String>,
        }
        #[derive(Deserialize)]
        struct RawScan {
            system_used_gb: f64,
            items: Vec<RawScanItem>,
        }

        let scan: RawScan = if out.success && !out.stdout.trim().is_empty() {
            serde_json::from_str(out.stdout.trim()).unwrap_or(RawScan {
                system_used_gb: 0.0,
                items: Vec::new(),
            })
        } else {
            RawScan {
                system_used_gb: 0.0,
                items: Vec::new(),
            }
        };

        let backups = scan
            .items
            .into_iter()
            .map(|it| {
                let mut motherboard = None;
                let mut windows_version = None;
                let mut host = None;
                let mut apps_count = None;
                if let Some(ref mp) = it.metadata_path {
                    if let Ok(content) = fs::read_to_string(mp) {
                        if let Ok(meta) = serde_json::from_str::<BackupMetadataFile>(&content) {
                            motherboard = Some(meta.motherboard);
                            windows_version = Some(meta.windows_version);
                            host = Some(meta.hostname);
                            apps_count = Some(meta.installed_apps.len() as u32);
                        }
                    }
                }
                WindowsImageBackupItem {
                    name: it.name,
                    path: it.path,
                    kind: it.kind,
                    size_gb: it.size_gb,
                    created_at: it.created_at,
                    drive: it.drive,
                    has_metadata: it.has_metadata,
                    motherboard,
                    windows_version,
                    hostname: host,
                    apps_count,
                    metadata_path: it.metadata_path,
                }
            })
            .collect();

        Ok(WindowsImageOverview {
            system_used_gb: scan.system_used_gb,
            motherboard_code: mb,
            windows_short: win_short,
            hostname,
            suggested_vhdx_name: format!("{}.vhdx", base_stem),
            suggested_wim_name: format!("{}.wim", base_stem),
            disk2vhd_found: disk2vhd.is_some(),
            disk2vhd_path: disk2vhd.map(|p| p.to_string_lossy().to_string()),
            backups,
        })
    })
    .await
    .map_err(|e| format!("Lỗi quét thông tin backup Windows: {}", e))?
}

#[tauri::command]
pub async fn create_vhdx_backup(
    app: AppHandle,
    target_drive: String,
    custom_name: Option<String>,
    disk2vhd_exe: Option<String>,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let total_steps: u8 = 4;
    let drive = normalize_drive_letter(&target_drive)?;
    let sys_drive = std::env::var("SystemDrive")
        .unwrap_or_else(|_| "C:".to_string())
        .to_uppercase();

    if drive == sys_drive {
        return Err(format!(
            "Không thể lưu file backup Windows lên ổ hệ thống ({}). Vui lòng chọn ổ khác (D:, E:, ổ cứng gắn ngoài).",
            sys_drive
        ));
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "create_vhdx_backup",
            false,
            "Cần quyền Administrator để chụp ảnh nóng ổ C: (VSS / Disk2VHD).".to_string(),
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
        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string());

        // Step 1: Validate target drive filesystem & free space
        emit_backup_progress(&app, 1, total_steps, 10, "Kiểm tra ổ đĩa đích & dung lượng trống", "running", "");
        let check_script = format!(
            r#"
$ErrorActionPreference = 'Stop'
$sys = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='{sys}'" -ErrorAction Stop
$dst = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='{dst}'" -ErrorAction Stop
$usedGb = [math]::Round(([double]$sys.Size - [double]$sys.FreeSpace) / 1GB, 1)
$freeGb = [math]::Round([double]$dst.FreeSpace / 1GB, 1)
$fs = [string]$dst.FileSystem
if ($fs -ine 'NTFS') {{
  throw "Ổ {dst} đang định dạng $fs (không hỗ trợ file > 4 GB). Vui lòng chọn ổ NTFS."
}}
$needGb = [math]::Round($usedGb * 1.05, 1)
if ($freeGb -lt $needGb) {{
  throw "Ổ {dst} không đủ dung lượng trống (còn $freeGb GB, cần tối thiểu ~ $needGb GB theo dung lượng ổ {sys})."
}}
"OK|$usedGb|$freeGb"
"#,
            sys = sys_drive,
            dst = drive
        );
        let check_out = shell::run_powershell(&check_script)?;
        if !check_out.success {
            let err = if check_out.stderr.is_empty() { check_out.stdout } else { check_out.stderr };
            emit_backup_progress(&app, 1, total_steps, 10, "Kiểm tra ổ đĩa thất bại", "error", &err);
            steps.push(StepResult {
                label: "Kiểm tra dung lượng & định dạng NTFS".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            return Ok(finalize_result("create_vhdx_backup", false, err, steps, started, None));
        }
        emit_backup_progress(&app, 1, total_steps, 20, "Ổ đĩa đích hợp lệ (NTFS)", "success", &check_out.stdout);
        steps.push(StepResult {
            label: format!("Kiểm tra ổ {} (NTFS & dung lượng trống)", drive),
            status: "success".to_string(),
            detail: check_out.stdout,
        });

        // Step 2: Locate or download official Microsoft Sysinternals Disk2VHD
        emit_backup_progress(&app, 2, total_steps, 30, "Chuẩn bị công cụ Microsoft Disk2VHD", "running", "");
        let custom_exe = disk2vhd_exe
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty())
            .map(PathBuf::from);

        let tool_path = if let Some(p) = custom_exe.filter(|p| p.exists()) {
            p
        } else if let Some(p) = find_local_disk2vhd() {
            p
        } else {
            let tools_dir = default_tools_dir();
            let _ = fs::create_dir_all(&tools_dir);
            let dl_script = r#"
$ErrorActionPreference = 'Stop'
$dir = $env:QA_TOOLS_DIR
$zip = Join-Path $dir 'Disk2vhd.zip'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Invoke-WebRequest -Uri 'https://download.sysinternals.com/files/Disk2vhd.zip' -OutFile $zip -UseBasicParsing
Expand-Archive -Path $zip -DestinationPath $dir -Force
Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
$exe = Join-Path $dir 'disk2vhd64.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  $exe = Join-Path $dir 'disk2vhd.exe'
}
if (-not (Test-Path -LiteralPath $exe)) {
  throw 'Không tìm thấy disk2vhd64.exe sau khi giải nén.'
}
$exe
"#;
            let dl_out = shell::run_powershell_with_env(
                dl_script,
                &[("QA_TOOLS_DIR", &tools_dir.to_string_lossy())],
            )?;
            if !dl_out.success || dl_out.stdout.trim().is_empty() {
                let err = format!(
                    "Không thể tải tự động Disk2VHD từ Microsoft (có thể máy chưa có mạng). Bạn có thể tải thủ công và chọn đường dẫn file disk2vhd64.exe. Chi tiết: {}",
                    if dl_out.stderr.is_empty() { dl_out.stdout } else { dl_out.stderr }
                );
                emit_backup_progress(&app, 2, total_steps, 35, "Thiếu công cụ Disk2VHD", "error", &err);
                steps.push(StepResult {
                    label: "Tải Microsoft Sysinternals Disk2VHD".to_string(),
                    status: "error".to_string(),
                    detail: err.clone(),
                });
                return Ok(finalize_result("create_vhdx_backup", false, err, steps, started, None));
            }
            PathBuf::from(dl_out.stdout.trim())
        };
        steps.push(StepResult {
            label: "Chuẩn bị Microsoft Disk2VHD".to_string(),
            status: "success".to_string(),
            detail: tool_path.to_string_lossy().to_string(),
        });

        // Step 3: Capture C: into single .vhdx file
        let (mb, win_short, win_ver, apps) = collect_installed_apps_and_info();
        let date_stamp = current_date_stamp();
        let default_stem = format!("QA_WinBackup_{}_{}_{}", mb, win_short, date_stamp);
        let stem = sanitize_backup_stem(
            custom_name.as_deref().unwrap_or(""),
            &default_stem,
        );

        let backup_dir = PathBuf::from(format!("{}\\{}", drive, QA_WINDOWS_BACKUP_DIR_NAME));
        fs::create_dir_all(&backup_dir)
            .map_err(|e| format!("Không thể tạo thư mục `{}`: {}", backup_dir.display(), e))?;
        let vhdx_path = backup_dir.join(format!("{}.vhdx", stem));
        let vhdx_str = vhdx_path.to_string_lossy().to_string();

        emit_backup_progress(
            &app,
            3,
            total_steps,
            55,
            "Đang chụp nóng ổ C: sang 1 file .vhdx (mất 5–20 phút, vui lòng không tắt máy)",
            "running",
            &vhdx_str,
        );

        let cap_script = r#"
$ErrorActionPreference = 'Stop'
$exe = $env:QA_D2V_EXE
$src = $env:QA_SYS_DRIVE
$dst = $env:QA_VHDX_PATH
$proc = Start-Process -FilePath $exe -ArgumentList @('/accepteula', $src, $dst) -Wait -PassThru -NoNewWindow
if ($proc.ExitCode -ne 0 -and -not (Test-Path -LiteralPath $dst -PathType Leaf)) {
  throw "Disk2VHD lỗi (mã thoát $($proc.ExitCode))."
}
if (-not (Test-Path -LiteralPath $dst -PathType Leaf)) {
  throw "Không thấy file backup đầu ra: $dst"
}
[math]::Round((Get-Item -LiteralPath $dst).Length / 1GB, 2)
"#;
        let cap_out = shell::run_powershell_with_env(
            cap_script,
            &[
                ("QA_D2V_EXE", &tool_path.to_string_lossy()),
                ("QA_SYS_DRIVE", &sys_drive),
                ("QA_VHDX_PATH", &vhdx_str),
            ],
        )?;
        if !cap_out.success {
            let err = if cap_out.stderr.is_empty() { cap_out.stdout } else { cap_out.stderr };
            let _ = fs::remove_file(&vhdx_path);
            emit_backup_progress(&app, 3, total_steps, 70, "Tạo file .vhdx thất bại", "error", &err);
            steps.push(StepResult {
                label: "Chụp nóng Windows sang file .vhdx".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            return Ok(finalize_result("create_vhdx_backup", false, err, steps, started, None));
        }

        let size_gb: f64 = cap_out.stdout.trim().parse().unwrap_or(0.0);
        steps.push(StepResult {
            label: format!("Tạo file backup {}.vhdx ({} GB)", stem, size_gb),
            status: "success".to_string(),
            detail: vhdx_str.clone(),
        });

        // Step 4: Save companion metadata JSON + restore guide
        emit_backup_progress(&app, 4, total_steps, 92, "Đang lưu thông tin bản backup & hướng dẫn khôi phục", "running", "");
        let meta = BackupMetadataFile {
            hostname,
            motherboard: mb,
            windows_version: win_ver,
            created_at: current_datetime_label(),
            backup_file: format!("{}.vhdx", stem),
            kind: "vhdx".to_string(),
            size_gb,
            installed_apps: apps,
        };
        let meta_path = backup_dir.join(format!("{}.meta.json", stem));
        if let Ok(json) = serde_json::to_string_pretty(&meta) {
            let _ = fs::write(&meta_path, json.as_bytes());
        }

        let guide_path = backup_dir.join("HUONG_DAN_KHOI_PHUC_VHDX.txt");
        let guide_text = format!(
            "=========================================================\r\n\
             HUONG DAN SU DUNG & KHOI PHUC FILE BACKUP .VHDX (QA AIO Tool)\r\n\
             File backup: {vhdx}\r\n\
             =========================================================\r\n\r\n\
             1. LAY LAI DU LIEU / FILE LE:\r\n\
                - Nhan dup chuot truc tiep vao file .vhdx tren Windows 10/11\r\n\
                - Windows se gan (mount) no thanh 1 o dia ao de ban copy du lieu.\r\n\
                - Khi xong: chuot phai vao o dia ao -> chon Eject.\r\n\r\n\
             2. KHOI PHUC NGUYEN HE DIEU HANH (WINPE):\r\n\
                - Khoi dong may bang USB Boot / WinPE.\r\n\
                - Dung Disk Management / Diskpart gan file .vhdx hoac clone sang o cung C:.\r\n\
                - Cap nhat boot bang lenh: bcdboot C:\\Windows\r\n\r\n\
             3. XEM DANH SACH PHAN MEM DA CAI TRONG BAN BACKUP:\r\n\
                - Mo tab Backup Windows trong QA AIO Tool -> bam 'Xem App'.\r\n",
            vhdx = vhdx_str
        );
        let _ = fs::write(&guide_path, guide_text.as_bytes());

        let ok_msg = format!(
            "Đã sao lưu Windows thành 1 file duy nhất ({} GB) tại {}",
            size_gb, vhdx_str
        );
        emit_backup_progress(&app, 4, total_steps, 100, "Hoàn tất sao lưu Windows (.vhdx)!", "success", &ok_msg);
        steps.push(StepResult {
            label: "Lưu metadata danh sách app & hướng dẫn khôi phục".to_string(),
            status: "success".to_string(),
            detail: meta_path.to_string_lossy().to_string(),
        });

        Ok(finalize_result(
            "create_vhdx_backup",
            true,
            ok_msg,
            steps,
            started,
            Some(backup_dir.to_string_lossy().to_string()),
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sao lưu .vhdx: {}", e))?
}

#[tauri::command]
pub async fn export_wim_winpe_kit(
    target_drive: String,
    custom_name: Option<String>,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let drive = normalize_drive_letter(&target_drive)?;
    let sys_drive = std::env::var("SystemDrive")
        .unwrap_or_else(|_| "C:".to_string())
        .to_uppercase();

    if drive == sys_drive {
        return Err(format!(
            "Không thể tạo bộ công cụ backup .wim lên ổ hệ thống ({}). Vui lòng chọn ổ khác (D:, E:, USB/HDD ngoài).",
            sys_drive
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "PC".to_string());
        let (mb, win_short, win_ver, apps) = collect_installed_apps_and_info();
        let date_stamp = current_date_stamp();
        let default_stem = format!("QA_WinBackup_{}_{}_{}", mb, win_short, date_stamp);
        let stem = sanitize_backup_stem(custom_name.as_deref().unwrap_or(""), &default_stem);

        let kit_dir = PathBuf::from(format!("{}\\{}\\WinPE_Kit_{}", drive, QA_WINDOWS_BACKUP_DIR_NAME, stem));
        fs::create_dir_all(&kit_dir)
            .map_err(|e| format!("Không thể tạo thư mục `{}`: {}", kit_dir.display(), e))?;

        let capture_bat = format!(
            "@echo off\r\n\
             chcp 65001 >nul\r\n\
             echo =========================================================\r\n\
             echo   QA AIO Tool - Chup o Windows sang 1 file .WIM (WinPE)\r\n\
             echo =========================================================\r\n\
             echo LUU Y: Hay chay file nay trong moi truong WinPE / USB Boot!\r\n\
             set /p SRC=Nhap ky tu o chua Windows can backup (mac dinh C): \r\n\
             if \"%SRC%\"==\"\" set SRC=C\r\n\
             set OUT=%~dp0{stem}.wim\r\n\
             echo Dang chup %SRC%:\\ sang \"%OUT%\" ...\r\n\
             dism /Capture-Image /ImageFile:\"%OUT%\" /CaptureDir:%SRC%:\\ /Name:\"{stem}\" /Compress:max /CheckIntegrity /Verify\r\n\
             echo.\r\n\
             echo Hoan tat! File backup: %OUT%\r\n\
             pause\r\n",
            stem = stem
        );
        let restore_bat = format!(
            "@echo off\r\n\
             chcp 65001 >nul\r\n\
             echo =========================================================\r\n\
             echo   QA AIO Tool - Bung lai Windows tu file .WIM (WinPE)\r\n\
             echo =========================================================\r\n\
             set WIM=%~dp0{stem}.wim\r\n\
             if not exist \"%WIM%\" (\r\n\
               set /p WIM=Nhap duong dan file .wim can khoi phuc: \r\n\
             )\r\n\
             set /p DST=Nhap ky tu o dich de bung Windows (mac dinh C): \r\n\
             if \"%DST%\"==\"\" set DST=C\r\n\
             echo CANH BAO: Hay format o %DST%:\\ truoc khi bung Windows sach!\r\n\
             set /p OK=Go YES de tiep tuc bung anh vao %DST%:\\ : \r\n\
             if /I not \"%OK%\"==\"YES\" exit /b 0\r\n\
             dism /Apply-Image /ImageFile:\"%WIM%\" /Index:1 /ApplyDir:%DST%:\\\r\n\
             bcdboot %DST%:\\Windows\r\n\
             echo.\r\n\
             echo Hoan tat! Khoi dong lai may de vao Windows da khoi phuc.\r\n\
             pause\r\n",
            stem = stem
        );
        let guide_txt = format!(
            "=========================================================\r\n\
             HUONG DAN CHUP & BUNG FILE .WIM (QA AIO Tool)\r\n\
             Thu muc: {dir}\r\n\
             =========================================================\r\n\r\n\
             1. CHUP (BACKUP) O WINDOWS SANG 1 FILE .WIM:\r\n\
                - Khoi dong may bang USB Boot / WinPE.\r\n\
                - Mo thu muc nay va chay file: CAPTURE_WIN_WINPE.bat\r\n\
                - Nhap ky tu o Windows (thuong la C hoac D tuy WinPE).\r\n\
                - Cho 5-15 phut de DISM nen thanh 1 file {stem}.wim gon nhat.\r\n\r\n\
             2. KHOI PHUC (RESTORE) KHI WINDOWS LOI:\r\n\
                - Vao USB Boot / WinPE -> format o C:\\ -> chay RESTORE_WIN_WINPE.bat\r\n\
                - DISM se bung lai toan bo Windows + phan mem sach trong 5-10 phut.\r\n\r\n\
             3. TICH HOP VAO USB BOOT CAI WIN:\r\n\
                - Chep file {stem}.wim thay cho sources\\install.wim tren USB Boot Windows.\r\n\
                - (Neu file > 4GB va USB dung FAT32, hay dung che do Dual-Boot trong QA AIO Tool.)\r\n",
            dir = kit_dir.display(),
            stem = stem
        );

        fs::write(kit_dir.join("CAPTURE_WIN_WINPE.bat"), capture_bat.as_bytes())
            .map_err(|e| format!("Không thể ghi CAPTURE_WIN_WINPE.bat: {}", e))?;
        fs::write(kit_dir.join("RESTORE_WIN_WINPE.bat"), restore_bat.as_bytes())
            .map_err(|e| format!("Không thể ghi RESTORE_WIN_WINPE.bat: {}", e))?;
        fs::write(kit_dir.join("HUONG_DAN_CHUP_VA_BUNG_WIM.txt"), guide_txt.as_bytes())
            .map_err(|e| format!("Không thể ghi file hướng dẫn: {}", e))?;

        let meta = BackupMetadataFile {
            hostname,
            motherboard: mb,
            windows_version: win_ver,
            created_at: current_datetime_label(),
            backup_file: format!("{}.wim", stem),
            kind: "wim".to_string(),
            size_gb: 0.0,
            installed_apps: apps,
        };
        if let Ok(json) = serde_json::to_string_pretty(&meta) {
            let _ = fs::write(kit_dir.join(format!("{}.meta.json", stem)), json.as_bytes());
        }

        steps.push(StepResult {
            label: "Tạo bộ script WinPE chụp & bung file .wim".to_string(),
            status: "success".to_string(),
            detail: format!("Đã lưu tại {}", kit_dir.display()),
        });

        let msg = format!(
            "Đã tạo bộ công cụ chụp/bung .wim tại {}. Khởi động vào WinPE / USB Boot và chạy CAPTURE_WIN_WINPE.bat!",
            kit_dir.display()
        );
        Ok(finalize_result(
            "export_wim_winpe_kit",
            true,
            msg,
            steps,
            started,
            Some(kit_dir.to_string_lossy().to_string()),
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tạo bộ công cụ WIM WinPE: {}", e))?
}

#[tauri::command]
pub async fn delete_windows_backup_file(file_path: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let target = PathBuf::from(file_path.trim().trim_matches('"'));

    let target_upper = target.to_string_lossy().to_uppercase();
    if !target_upper.contains(&format!("\\{}\\", QA_WINDOWS_BACKUP_DIR_NAME.to_uppercase())) {
        return Err("Chỉ cho phép xóa file backup nằm trong thư mục QA_WindowsBackups để đảm bảo an toàn.".to_string());
    }
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "vhdx" | "wim" | "esd") {
        return Err("Chỉ hỗ trợ xóa file .vhdx, .wim hoặc .esd.".to_string());
    }

    if !target.exists() {
        return Err("Không tìm thấy file backup cần xóa.".to_string());
    }

    fs::remove_file(&target)
        .map_err(|e| format!("Không thể xóa file `{}`: {}", target.display(), e))?;

    if let (Some(parent), Some(stem)) = (target.parent(), target.file_stem()) {
        let meta = Path::new(parent).join(format!("{}.meta.json", stem.to_string_lossy()));
        let _ = fs::remove_file(meta);
    }

    let msg = format!("Đã xóa file backup {}", target.display());
    Ok(finalize_result(
        "delete_windows_backup_file",
        true,
        msg,
        vec![StepResult {
            label: "Xóa file backup & metadata".to_string(),
            status: "success".to_string(),
            detail: target.to_string_lossy().to_string(),
        }],
        started,
        None,
    ))
}

#[tauri::command]
pub fn read_backup_metadata_apps(metadata_path: String) -> Result<Vec<String>, String> {
    let content = fs::read_to_string(metadata_path.trim().trim_matches('"'))
        .map_err(|e| format!("Không thể đọc file metadata: {}", e))?;
    let meta: BackupMetadataFile = serde_json::from_str(&content)
        .map_err(|e| format!("File metadata không hợp lệ: {}", e))?;
    Ok(meta.installed_apps)
}

#[tauri::command]
pub fn open_disk2vhd_download() -> Result<(), String> {
    Command::new("explorer.exe")
        .arg("https://learn.microsoft.com/en-us/sysinternals/downloads/disk2vhd")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở trang tải Disk2VHD: {}", e))
}
