use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedWifiProfile {
    pub ssid: String,
    pub security: String,
    pub password: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FolderSizeItem {
    pub name: String,
    pub path: String,
    pub size_mb: f64,
    pub size_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LargeFileItem {
    pub name: String,
    pub path: String,
    pub size_mb: f64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskUsageReport {
    pub folders: Vec<FolderSizeItem>,
    pub large_files: Vec<LargeFileItem>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledAppItem {
    pub display_name: String,
    pub version: String,
    pub publisher: String,
    pub size_mb: f64,
    pub uninstall_string: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PowerStatus {
    pub active_plan: String, // "saver" | "balanced" | "high" | "other"
    pub active_plan_name: String,
    pub hibernate_enabled: bool,
    pub hiberfil_gb: f64,
    pub fast_startup_enabled: bool,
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
    logger::write_log(level, "utilities", action_name, &message);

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
pub async fn get_saved_wifi_profiles() -> Result<Vec<SavedWifiProfile>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$out = & netsh.exe wlan show profiles 2>$null
if (-not $out) { '[]'; exit 0 }

$ssids = New-Object System.Collections.Generic.List[string]
foreach ($line in $out) {
  $text = [string]$line
  if ($text -match '^\s*(All User Profile|User Profile|Hồ sơ.*người dùng)\s*:\s*(.+)$') {
    $name = $Matches[2].Trim()
    if ($name -and -not $ssids.Contains($name)) {
      $ssids.Add($name)
    }
  }
}

$items = New-Object System.Collections.Generic.List[object]
foreach ($ssid in $ssids) {
  $detail = & netsh.exe wlan show profile "name=$ssid" key=clear 2>$null
  $pwd = ''
  $sec = 'Open'
  if ($detail) {
    foreach ($dl in $detail) {
      $dt = [string]$dl
      if ($dt -match '^\s*(Authentication|Xác thực)\s*:\s*(.+)$') {
        $sec = $Matches[2].Trim()
      }
      if ($dt -match '^\s*(Key Content|Nội dung khóa)\s*:\s*(.+)$') {
        $pwd = $Matches[2].Trim()
      }
    }
  }
  $items.Add([PSCustomObject]@{
    ssid = $ssid
    security = $sec
    password = $pwd
  })
}

if ($items.Count -eq 0) { '[]' }
elseif ($items.Count -eq 1) { '[' + ($items[0] | ConvertTo-Json -Compress) + ']' }
else { $items | ConvertTo-Json -Compress }
"#;
        let out = shell::run_powershell(script)?;
        let raw = out.stdout.trim();
        if raw.is_empty() || raw == "null" {
            return Ok(Vec::new());
        }
        serde_json::from_str::<Vec<SavedWifiProfile>>(raw)
            .map_err(|e| format!("Lỗi đọc danh sách Wi-Fi: {} ({})", e, raw))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc Wi-Fi: {}", e))?
}

#[tauri::command]
pub async fn scan_disk_usage() -> Result<DiskUsageReport, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
function Get-FolderSizeMb($path) {
  if (-not (Test-Path $path)) { return 0 }
  try {
    $sum = (Get-ChildItem -Path $path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
    if (-not $sum) { return 0 }
    return [math]::Round($sum / 1MB, 1)
  } catch {
    return 0
  }
}

function Format-Size($mb) {
  if ($mb -ge 1024) { return "$([math]::Round($mb / 1024, 2)) GB" }
  return "$mb MB"
}

$targets = @(
  @{ name = 'Downloads (Tải về)'; path = (Join-Path $env:USERPROFILE 'Downloads') },
  @{ name = 'Desktop (Màn hình nền)'; path = (Join-Path $env:USERPROFILE 'Desktop') },
  @{ name = 'Documents (Tài liệu)'; path = (Join-Path $env:USERPROFILE 'Documents') },
  @{ name = 'Videos (Video)'; path = (Join-Path $env:USERPROFILE 'Videos') },
  @{ name = 'Pictures (Hình ảnh)'; path = (Join-Path $env:USERPROFILE 'Pictures') },
  @{ name = 'File tạm (%TEMP%)'; path = $env:TEMP }
)

$folders = @()
foreach ($t in $targets) {
  $mb = Get-FolderSizeMb $t.path
  $folders += [PSCustomObject]@{
    name = $t.name
    path = $t.path
    size_mb = $mb
    size_label = (Format-Size $mb)
  }
}
$folders = @($folders | Sort-Object size_mb -Descending)

$scanPaths = @(
  (Join-Path $env:USERPROFILE 'Downloads'),
  (Join-Path $env:USERPROFILE 'Desktop'),
  (Join-Path $env:USERPROFILE 'Documents'),
  (Join-Path $env:USERPROFILE 'Videos')
) | Where-Object { Test-Path $_ }

$largeFiles = @()
if ($scanPaths.Count -gt 0) {
  $found = @(Get-ChildItem -Path $scanPaths -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Length -ge 50MB } |
    Sort-Object Length -Descending |
    Select-Object -First 12)

  foreach ($f in $found) {
    $largeFiles += [PSCustomObject]@{
      name = $f.Name
      path = $f.FullName
      size_mb = [math]::Round($f.Length / 1MB, 1)
      modified = $f.LastWriteTime.ToString('yyyy-MM-dd')
    }
  }
}

$top = $folders[0]
$summary = if ($top -and $top.size_mb -gt 0) {
  "Thư mục nặng nhất là '$($top.name)' ($($top.size_label)). Tìm thấy $($largeFiles.Count) file lớn hơn 50 MB."
} else {
  "Không có thư mục cá nhân nào chiếm nhiều dung lượng."
}

[PSCustomObject]@{
  folders = @($folders)
  large_files = @($largeFiles)
  summary = $summary
} | ConvertTo-Json -Depth 4 -Compress
"#;
        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể quét dung lượng thư mục: {}", out.stderr));
        }
        serde_json::from_str::<DiskUsageReport>(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc kết quả quét dung lượng: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ quét dung lượng: {}", e))?
}

#[tauri::command]
pub async fn get_installed_apps() -> Result<Vec<InstalledAppItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$paths = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$raw = Get-ItemProperty $paths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and $_.UninstallString -and -not $_.SystemComponent -and ($_.ReleaseType -ne 'Security Update') } |
  Sort-Object DisplayName -Unique

$items = @()
foreach ($a in ($raw | Select-Object -First 250)) {
  $kb = 0
  if ($a.EstimatedSize) { try { $kb = [double]$a.EstimatedSize } catch {} }
  $items += [PSCustomObject]@{
    display_name = [string]$a.DisplayName
    version = if ($a.DisplayVersion) { [string]$a.DisplayVersion } else { '' }
    publisher = if ($a.Publisher) { [string]$a.Publisher } else { '' }
    size_mb = [math]::Round($kb / 1024, 1)
    uninstall_string = [string]$a.UninstallString
  }
}

if ($items.Count -eq 0) { '[]' }
elseif ($items.Count -eq 1) { '[' + ($items[0] | ConvertTo-Json -Compress) + ']' }
else { $items | ConvertTo-Json -Compress }
"#;
        let out = shell::run_powershell(script)?;
        if !out.success || out.stdout.trim().is_empty() || out.stdout.trim() == "null" {
            return Ok(Vec::new());
        }
        serde_json::from_str::<Vec<InstalledAppItem>>(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc danh sách ứng dụng: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc danh sách ứng dụng: {}", e))?
}

#[tauri::command]
pub fn uninstall_app(uninstall_string: String) -> Result<(), String> {
    let trimmed = uninstall_string.trim();
    if trimmed.is_empty() {
        return Err("Không tìm thấy lệnh gỡ cài đặt của ứng dụng này.".to_string());
    }
    Command::new("cmd.exe")
        .args(["/C", trimmed])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể khởi chạy trình gỡ cài đặt: {}", e))
}

#[tauri::command]
pub fn open_folder_path(path: String) -> Result<(), String> {
    Command::new("explorer.exe")
        .arg(path.trim())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở thư mục: {}", e))
}

#[tauri::command]
pub async fn get_power_status() -> Result<PowerStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$schemeLine = (powercfg /getactivescheme 2>$null) -join ' '
$planKey = 'other'
$planName = 'Tùy chỉnh'
if ($schemeLine -match 'a1841308-3541-4fab-bc81-f71556f20b4a') {
  $planKey = 'saver'; $planName = 'Tiết kiệm pin (Power Saver)'
} elseif ($schemeLine -match '381b4222-f694-41f0-9685-ff5bb260df2e') {
  $planKey = 'balanced'; $planName = 'Cân bằng (Balanced)'
} elseif ($schemeLine -match '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c') {
  $planKey = 'high'; $planName = 'Hiệu năng cao (High Performance)'
} elseif ($schemeLine -match '\((.+)\)') {
  $planName = $Matches[1].Trim()
}

$hiberFile = 'C:\hiberfil.sys'
$hiberEnabled = Test-Path -Path $hiberFile -ErrorAction SilentlyContinue
$hiberGb = 0
if ($hiberEnabled) {
  try {
    $len = (Get-Item -Path $hiberFile -Force -ErrorAction Stop).Length
    $hiberGb = [math]::Round($len / 1GB, 2)
  } catch {}
}

$fastBoot = $false
try {
  $fbVal = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power' -Name HiberbootEnabled -ErrorAction SilentlyContinue).HiberbootEnabled
  $fastBoot = ($fbVal -eq 1)
} catch {}

[PSCustomObject]@{
  active_plan = $planKey
  active_plan_name = $planName
  hibernate_enabled = [bool]$hiberEnabled
  hiberfil_gb = $hiberGb
  fast_startup_enabled = [bool]$fastBoot
} | ConvertTo-Json -Compress
"#;
        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể đọc trạng thái Pin & Nguồn: {}", out.stderr));
        }
        serde_json::from_str::<PowerStatus>(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc trạng thái Pin & Nguồn: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc Pin & Nguồn: {}", e))?
}

#[tauri::command]
pub async fn set_power_plan(plan: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let (guid, label) = match plan.as_str() {
        "saver" => ("a1841308-3541-4fab-bc81-f71556f20b4a", "Tiết kiệm pin (Power Saver)"),
        "balanced" => ("381b4222-f694-41f0-9685-ff5bb260df2e", "Cân bằng (Balanced)"),
        "high" => ("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", "Hiệu năng cao (High Performance)"),
        _ => return Err("Chế độ nguồn không hợp lệ.".to_string()),
    };

    tauri::async_runtime::spawn_blocking(move || {
        let out = shell::run_hidden("powercfg.exe", &["/setactive", guid])?;
        let mut steps = Vec::new();
        if out.success {
            steps.push(StepResult {
                label: format!("Kích hoạt chế độ {}", label),
                status: "success".to_string(),
                detail: format!("GUID: {}", guid),
            });
            Ok(finalize_result(
                "set_power_plan",
                true,
                format!("Đã chuyển sang chế độ nguồn: {}.", label),
                steps,
                started,
            ))
        } else {
            // Try duplicating scheme if laptop hides High Performance / Power Saver
            let dup = shell::run_hidden("powercfg.exe", &["-duplicatescheme", guid]);
            let detail = match dup {
                Ok(d) if d.success => {
                    "Đã mở khóa Power Plan ẩn — hãy bấm chọn lại 1 lần nữa hoặc mở Power Options.".to_string()
                }
                _ => "Máy tính (Modern Standby) có thể giới hạn chế độ nguồn này.".to_string(),
            };
            steps.push(StepResult {
                label: format!("Chuyển sang chế độ {}", label),
                status: "warning".to_string(),
                detail: detail.clone(),
            });
            Ok(finalize_result("set_power_plan", false, detail, steps, started))
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đổi chế độ nguồn: {}", e))?
}

#[tauri::command]
pub async fn set_hibernate_enabled(enabled: bool) -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let flag = if enabled { "on" } else { "off" };
        let out = shell::run_hidden("powercfg.exe", &["/h", flag])?;
        let msg = if out.success {
            if enabled {
                "Đã bật lại chế độ Hibernate (Ngủ đông)."
            } else {
                "Đã tắt Hibernate (Ngủ đông) — đã giải phóng dung lượng hiberfil.sys trên ổ C:."
            }
        } else {
            "Không thể thay đổi Hibernate (cần quyền Administrator)."
        };
        let steps = vec![StepResult {
            label: if enabled {
                "Bật Hibernate (powercfg /h on)".to_string()
            } else {
                "Tắt Hibernate (powercfg /h off)".to_string()
            },
            status: if out.success { "success" } else { "error" }.to_string(),
            detail: if out.success {
                msg.to_string()
            } else {
                out.stderr
            },
        }];
        Ok(finalize_result(
            "set_hibernate_enabled",
            out.success,
            msg.to_string(),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ Hibernate: {}", e))?
}

#[tauri::command]
pub async fn set_fast_startup_enabled(enabled: bool) -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let val = if enabled { 1 } else { 0 };
        let script = format!(
            "Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' -Name HiberbootEnabled -Type DWord -Value {}",
            val
        );
        let out = shell::run_powershell(&script)?;
        let msg = if out.success {
            if enabled {
                "Đã bật Fast Startup (Khởi động nhanh)."
            } else {
                "Đã tắt Fast Startup (giúp hạn chế lỗi kẹt driver / Windows Update sau khi tắt máy)."
            }
        } else {
            "Không thể thay đổi Fast Startup (cần quyền Administrator)."
        };
        let steps = vec![StepResult {
            label: if enabled {
                "Bật Fast Startup".to_string()
            } else {
                "Tắt Fast Startup".to_string()
            },
            status: if out.success { "success" } else { "error" }.to_string(),
            detail: if out.success {
                msg.to_string()
            } else {
                out.stderr
            },
        }];
        Ok(finalize_result(
            "set_fast_startup_enabled",
            out.success,
            msg.to_string(),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ Fast Startup: {}", e))?
}
