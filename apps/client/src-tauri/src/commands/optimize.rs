use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowsToggleItem {
    pub key: String,
    pub label: String,
    pub description: String,
    pub enabled: bool,
    pub requires_reboot: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToggleResult {
    pub ok: bool,
    pub key: String,
    pub enabled: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupItem {
    pub id: String,
    pub name: String,
    pub command: String,
    pub scope: String, // "HKCU" | "HKLM"
    pub enabled: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CleanupRequest {
    pub temp_files: bool,
    pub update_cache: bool,
    pub minidumps: bool,
    pub error_reports: bool,
    pub recycle_bin: bool,
    pub dns_cache: bool,
    pub browser: String, // "none" | "chrome" | "edge" | "brave" | "firefox"
    pub browser_cache: bool,
    pub browser_cookies: bool,
    pub browser_history: bool,
    pub browser_sessions: bool,
    pub browser_passwords: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CleanupStep {
    pub label: String,
    pub status: String, // "success" | "warning" | "error" | "skipped"
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CleanupResult {
    pub ok: bool,
    pub freed_mb: f64,
    pub message: String,
    pub steps: Vec<CleanupStep>,
}

#[derive(Debug, Deserialize, Default)]
struct WindowsToggleStates {
    disable_windows_update: bool,
    disable_firewall: bool,
    vn_time_format: bool,
    disable_bitlocker: bool,
    disable_screen_sleep: bool,
    enable_long_paths: bool,
    enable_taskbar_end_task: bool,
    disable_uac: bool,
    disable_telemetry: bool,
    disable_hibernation: bool,
}

#[tauri::command]
pub async fn get_windows_toggles() -> Result<Vec<WindowsToggleItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        // Query all 10 states in ONE single PowerShell invocation (~10x faster than spawning 10 processes).
        let script = r#"
$wu = Get-Service -Name 'wuauserv' -ErrorAction SilentlyContinue
$fwProfiles = Get-NetFirewallProfile -ErrorAction SilentlyContinue
$fwOff = $false
if ($fwProfiles -and ($fwProfiles | Where-Object { $_.Enabled -eq $true }).Count -eq 0) { $fwOff = $true }
$tz = (Get-TimeZone).Id
$sShortDate = (Get-ItemProperty -Path 'HKCU:\Control Panel\International' -Name 'sShortDate' -ErrorAction SilentlyContinue).sShortDate
$bl = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\BitLocker' -Name 'PreventDeviceEncryption' -ErrorAction SilentlyContinue).PreventDeviceEncryption
$sleepOut = powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE 2>$null
$lp = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -ErrorAction SilentlyContinue).LongPathsEnabled
$et = (Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\TaskbarDeveloperSettings' -Name 'TaskbarEndTask' -ErrorAction SilentlyContinue).TaskbarEndTask
$uac = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name 'EnableLUA' -ErrorAction SilentlyContinue).EnableLUA
$tel = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\DataCollection' -Name 'AllowTelemetry' -ErrorAction SilentlyContinue).AllowTelemetry
$hib = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Power' -Name 'HibernateEnabled' -ErrorAction SilentlyContinue).HibernateEnabled

[PSCustomObject]@{
  disable_windows_update  = [bool]($wu -and $wu.StartType -eq 'Disabled')
  disable_firewall        = [bool]$fwOff
  vn_time_format          = [bool]($tz -eq 'SE Asia Standard Time' -and $sShortDate -eq 'dd/MM/yyyy')
  disable_bitlocker       = [bool]($bl -eq 1)
  disable_screen_sleep    = [bool]($sleepOut -match 'Current AC Power Setting Index:\s*0x00000000')
  enable_long_paths       = [bool]($lp -eq 1)
  enable_taskbar_end_task = [bool]($et -eq 1)
  disable_uac             = [bool]($uac -eq 0)
  disable_telemetry       = [bool]($tel -eq 0)
  disable_hibernation     = [bool]($hib -eq 0)
} | ConvertTo-Json -Compress
"#;

        let states = shell::run_powershell(script)
            .ok()
            .filter(|o| o.success && !o.stdout.is_empty())
            .and_then(|o| serde_json::from_str::<WindowsToggleStates>(&o.stdout).ok())
            .unwrap_or_default();

        let items = vec![
            WindowsToggleItem {
                key: "disable_windows_update".to_string(),
                label: "Tắt Windows Update".to_string(),
                description: "Dừng & vô hiệu hóa dịch vụ wuauserv, UsoSvc".to_string(),
                enabled: states.disable_windows_update,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "disable_firewall".to_string(),
                label: "Tắt Windows Firewall".to_string(),
                description: "Tắt tường lửa cho mọi profile mạng".to_string(),
                enabled: states.disable_firewall,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "vn_time_format".to_string(),
                label: "Định dạng giờ Việt Nam".to_string(),
                description: "Múi giờ UTC+7, ngày dd/MM/yyyy, 24h".to_string(),
                enabled: states.vn_time_format,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "disable_bitlocker".to_string(),
                label: "Tắt BitLocker".to_string(),
                description: "Ngăn tự động mã hóa ổ đĩa mới".to_string(),
                enabled: states.disable_bitlocker,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "disable_screen_sleep".to_string(),
                label: "Tắt tự động tắt màn & ngủ".to_string(),
                description: "Giữ máy luôn bật (AC & DC = Never)".to_string(),
                enabled: states.disable_screen_sleep,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "enable_long_paths".to_string(),
                label: "Bật đường dẫn dài (Long Paths)".to_string(),
                description: "Hỗ trợ path Windows vượt 260 ký tự".to_string(),
                enabled: states.enable_long_paths,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "enable_taskbar_end_task".to_string(),
                label: "Bật End Task trên Taskbar".to_string(),
                description: "Chuột phải icon trên Taskbar để tắt nhanh (Win11)".to_string(),
                enabled: states.enable_taskbar_end_task,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "disable_uac".to_string(),
                label: "Tắt UAC".to_string(),
                description: "Tắt hộp thoại xác nhận quyền Admin (cần reboot)".to_string(),
                enabled: states.disable_uac,
                requires_reboot: true,
            },
            WindowsToggleItem {
                key: "disable_telemetry".to_string(),
                label: "Tắt thu thập dữ liệu (Telemetry)".to_string(),
                description: "Đặt AllowTelemetry = 0 & tắt DiagTrack".to_string(),
                enabled: states.disable_telemetry,
                requires_reboot: false,
            },
            WindowsToggleItem {
                key: "disable_hibernation".to_string(),
                label: "Tắt chế độ ngủ đông (Hibernate)".to_string(),
                description: "Xóa hiberfil.sys để tiết kiệm dung lượng ổ C".to_string(),
                enabled: states.disable_hibernation,
                requires_reboot: false,
            },
        ];
        Ok(items)
    })
    .await
    .map_err(|e| format!("Lỗi đọc cấu hình Windows: {}", e))?
}

fn set_reg_dword(key: &str, name: &str, val: &str) -> Result<(), String> {
    let out = shell::run_hidden("reg.exe", &["add", key, "/v", name, "/t", "REG_DWORD", "/d", val, "/f"])?;
    if out.success {
        Ok(())
    } else {
        Err(if out.stderr.is_empty() { out.stdout } else { out.stderr })
    }
}

#[tauri::command]
pub async fn set_windows_toggle(key: String, enabled: bool) -> Result<ToggleResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !shell::is_elevated() {
            return Ok(ToggleResult {
                ok: false,
                key,
                enabled: !enabled,
                message: "Cần chạy ứng dụng với quyền Administrator để thay đổi cấu hình hệ thống.".to_string(),
            });
        }

        let res: Result<String, String> = match key.as_str() {
            "disable_windows_update" => {
                if enabled {
                    let _ = shell::run_powershell(
                        "Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue; \
                         Set-Service -Name wuauserv -StartupType Disabled -ErrorAction SilentlyContinue; \
                         Stop-Service -Name UsoSvc -Force -ErrorAction SilentlyContinue; \
                         Set-Service -Name UsoSvc -StartupType Disabled -ErrorAction SilentlyContinue",
                    );
                    let _ = set_reg_dword(
                        r"HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU",
                        "NoAutoUpdate",
                        "1",
                    );
                    Ok("Đã tắt Windows Update.".to_string())
                } else {
                    let _ = shell::run_powershell(
                        "Set-Service -Name wuauserv -StartupType Manual -ErrorAction SilentlyContinue; \
                         Set-Service -Name UsoSvc -StartupType AutomaticDelayedStart -ErrorAction SilentlyContinue",
                    );
                    let _ = set_reg_dword(
                        r"HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU",
                        "NoAutoUpdate",
                        "0",
                    );
                    Ok("Đã bật lại Windows Update.".to_string())
                }
            }
            "disable_firewall" => {
                let state = if enabled { "off" } else { "on" };
                let out = shell::run_hidden("netsh.exe", &["advfirewall", "set", "allprofiles", "state", state])?;
                if out.success {
                    Ok(if enabled {
                        "Đã tắt Windows Firewall cho mọi profile."
                    } else {
                        "Đã bật lại Windows Firewall."
                    }
                    .to_string())
                } else {
                    Err(if out.stderr.is_empty() { out.stdout } else { out.stderr })
                }
            }
            "vn_time_format" => {
                if enabled {
                    let out = shell::run_powershell(
                        "Set-TimeZone -Id 'SE Asia Standard Time'; \
                         $intl = 'HKCU:\\Control Panel\\International'; \
                         Set-ItemProperty -Path $intl -Name 'sShortDate' -Value 'dd/MM/yyyy'; \
                         Set-ItemProperty -Path $intl -Name 'sLongDate' -Value 'dd MMMM yyyy'; \
                         Set-ItemProperty -Path $intl -Name 'sTimeFormat' -Value 'HH:mm:ss'; \
                         Set-ItemProperty -Path $intl -Name 'sShortTime' -Value 'HH:mm'; \
                         Set-ItemProperty -Path $intl -Name 'sDate' -Value '/'; \
                         Set-ItemProperty -Path $intl -Name 'sTime' -Value ':'; \
                         Set-ItemProperty -Path $intl -Name 'iDate' -Value '1'; \
                         Set-ItemProperty -Path $intl -Name 'iTime' -Value '1'; \
                         Set-ItemProperty -Path $intl -Name 's1159' -Value ''; \
                         Set-ItemProperty -Path $intl -Name 's2359' -Value ''; \
                         Set-ItemProperty -Path $intl -Name 'iFirstDayOfWeek' -Value '0'; \
                         Add-Type -Namespace Win32 -Name NativeMethods -MemberDefinition '[DllImport(\"user32.dll\", SetLastError = true, CharSet = CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);' -ErrorAction SilentlyContinue; \
                         $res = [UIntPtr]::Zero; \
                         [Win32.NativeMethods]::SendMessageTimeout([IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'intl', 2, 1000, [ref]$res) | Out-Null",
                    )?;
                    if out.success {
                        Ok("Đã áp dụng múi giờ UTC+7, ngày dd/MM/yyyy, 24h và làm mới cài đặt vùng.".to_string())
                    } else {
                        Err(out.stderr)
                    }
                } else {
                    let out = shell::run_powershell(
                        "$intl = 'HKCU:\\Control Panel\\International'; \
                         Set-ItemProperty -Path $intl -Name 'sShortDate' -Value 'M/d/yyyy'; \
                         Set-ItemProperty -Path $intl -Name 'sLongDate' -Value 'dddd, MMMM d, yyyy'; \
                         Set-ItemProperty -Path $intl -Name 'sTimeFormat' -Value 'h:mm:ss tt'; \
                         Set-ItemProperty -Path $intl -Name 'sShortTime' -Value 'h:mm tt'; \
                         Set-ItemProperty -Path $intl -Name 'iDate' -Value '0'; \
                         Set-ItemProperty -Path $intl -Name 'iTime' -Value '0'; \
                         Set-ItemProperty -Path $intl -Name 's1159' -Value 'AM'; \
                         Set-ItemProperty -Path $intl -Name 's2359' -Value 'PM'; \
                         Add-Type -Namespace Win32 -Name NativeMethods -MemberDefinition '[DllImport(\"user32.dll\", SetLastError = true, CharSet = CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);' -ErrorAction SilentlyContinue; \
                         $res = [UIntPtr]::Zero; \
                         [Win32.NativeMethods]::SendMessageTimeout([IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'intl', 2, 1000, [ref]$res) | Out-Null",
                    )?;
                    if out.success {
                        Ok("Đã đặt lại định dạng ngày/giờ mặc định (M/d/yyyy, 12h).".to_string())
                    } else {
                        Err(out.stderr)
                    }
                }
            }
            "disable_bitlocker" => {
                if enabled {
                    set_reg_dword(
                        r"HKLM\SYSTEM\CurrentControlSet\Control\BitLocker",
                        "PreventDeviceEncryption",
                        "1",
                    )?;
                    let _ = shell::run_hidden("manage-bde.exe", &["-off", "C:"]);
                    Ok("Đã tắt tự động mã hóa BitLocker (đang gửi lệnh giải mã ổ C nếu có).".to_string())
                } else {
                    set_reg_dword(
                        r"HKLM\SYSTEM\CurrentControlSet\Control\BitLocker",
                        "PreventDeviceEncryption",
                        "0",
                    )?;
                    Ok("Đã cho phép lại BitLocker tự động.".to_string())
                }
            }
            "disable_screen_sleep" => {
                let (mon, sleep) = if enabled { ("0", "0") } else { ("15", "30") };
                let _ = shell::run_hidden("powercfg.exe", &["/change", "monitor-timeout-ac", mon]);
                let _ = shell::run_hidden("powercfg.exe", &["/change", "monitor-timeout-dc", mon]);
                let _ = shell::run_hidden("powercfg.exe", &["/change", "standby-timeout-ac", sleep]);
                let _ = shell::run_hidden("powercfg.exe", &["/change", "standby-timeout-dc", sleep]);
                Ok(if enabled {
                    "Đã tắt tự động tắt màn hình và chế độ ngủ (Never)."
                } else {
                    "Đã khôi phục tắt màn hình (15 phút) và ngủ (30 phút)."
                }
                .to_string())
            }
            "enable_long_paths" => {
                set_reg_dword(
                    r"HKLM\SYSTEM\CurrentControlSet\Control\FileSystem",
                    "LongPathsEnabled",
                    if enabled { "1" } else { "0" },
                )?;
                Ok(if enabled { "Đã bật Long Paths." } else { "Đã tắt Long Paths." }.to_string())
            }
            "enable_taskbar_end_task" => {
                set_reg_dword(
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\TaskbarDeveloperSettings",
                    "TaskbarEndTask",
                    if enabled { "1" } else { "0" },
                )?;
                Ok(if enabled {
                    "Đã bật End Task trên Taskbar."
                } else {
                    "Đã tắt End Task trên Taskbar."
                }
                .to_string())
            }
            "disable_uac" => {
                set_reg_dword(
                    r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System",
                    "EnableLUA",
                    if enabled { "0" } else { "1" },
                )?;
                Ok(if enabled {
                    "Đã tắt UAC (cần khởi động lại máy để áp dụng)."
                } else {
                    "Đã bật lại UAC (cần khởi động lại máy để áp dụng)."
                }
                .to_string())
            }
            "disable_telemetry" => {
                set_reg_dword(
                    r"HKLM\SOFTWARE\Policies\Microsoft\Windows\DataCollection",
                    "AllowTelemetry",
                    if enabled { "0" } else { "3" },
                )?;
                let script = if enabled {
                    "Stop-Service -Name DiagTrack -Force -ErrorAction SilentlyContinue; Set-Service -Name DiagTrack -StartupType Disabled -ErrorAction SilentlyContinue"
                } else {
                    "Set-Service -Name DiagTrack -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service -Name DiagTrack -ErrorAction SilentlyContinue"
                };
                let _ = shell::run_powershell(script);
                Ok(if enabled {
                    "Đã tắt Telemetry & dịch vụ DiagTrack."
                } else {
                    "Đã bật lại Telemetry mặc định."
                }
                .to_string())
            }
            "disable_hibernation" => {
                let flag = if enabled { "off" } else { "on" };
                let out = shell::run_hidden("powercfg.exe", &["/hibernate", flag])?;
                if out.success {
                    Ok(if enabled {
                        "Đã tắt chế độ ngủ đông (Hibernate)."
                    } else {
                        "Đã bật lại chế độ ngủ đông (Hibernate)."
                    }
                    .to_string())
                } else {
                    Err(if out.stderr.is_empty() { out.stdout } else { out.stderr })
                }
            }
            _ => Err(format!("Không hỗ trợ tùy chọn: {}", key)),
        };

        match res {
            Ok(msg) => {
                logger::write_log("success", "optimize", &key, &msg);
                Ok(ToggleResult {
                    ok: true,
                    key,
                    enabled,
                    message: msg,
                })
            }
            Err(err) => {
                logger::write_log("error", "optimize", &key, &err);
                Ok(ToggleResult {
                    ok: false,
                    key,
                    enabled: !enabled,
                    message: err,
                })
            }
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tối ưu Windows: {}", e))?
}

/// Reads HKCU and HKLM Run startup items along with Windows StartupApproved enabled flags.
#[tauri::command]
pub async fn get_startup_items() -> Result<Vec<StartupItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$items = @()
$scopes = @(
  @{ Scope = 'HKCU'; Run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' },
  @{ Scope = 'HKLM'; Run = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'; Approved = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run' }
)
foreach ($s in $scopes) {
  $runProps = Get-ItemProperty -Path $s.Run -ErrorAction SilentlyContinue
  if (-not $runProps) { continue }
  $appProps = Get-ItemProperty -Path $s.Approved -ErrorAction SilentlyContinue
  foreach ($p in $runProps.PSObject.Properties) {
    if ($p.Name -like 'PS*') { continue }
    $enabled = $true
    if ($appProps -and $appProps.PSObject.Properties.Name -contains $p.Name) {
      $bytes = $appProps.($p.Name)
      if ($bytes -is [byte[]] -and $bytes.Length -ge 1) {
        $enabled = (($bytes[0] -band 1) -eq 0)
      }
    }
    $items += [PSCustomObject]@{
      id = "$($s.Scope)::$($p.Name)"
      name = [string]$p.Name
      command = [string]$p.Value
      scope = $s.Scope
      enabled = [bool]$enabled
    }
  }
}
@($items) | ConvertTo-Json -Compress
"#;
        let out = shell::run_powershell(script)?;
        if !out.success || out.stdout.trim().is_empty() {
            return Ok(Vec::new());
        }
        if let Ok(list) = serde_json::from_str::<Vec<StartupItem>>(&out.stdout) {
            return Ok(list);
        }
        if let Ok(single) = serde_json::from_str::<StartupItem>(&out.stdout) {
            return Ok(vec![single]);
        }
        Ok(Vec::new())
    })
    .await
    .map_err(|e| format!("Lỗi đọc danh sách khởi động: {}", e))?
}

#[tauri::command]
pub async fn set_startup_item_enabled(
    scope: String,
    name: String,
    enabled: bool,
) -> Result<ToggleResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if scope == "HKLM" && !shell::is_elevated() {
            return Ok(ToggleResult {
                ok: false,
                key: format!("{}::{}", scope, name),
                enabled: !enabled,
                message: "Cần quyền Administrator để bật/tắt mục khởi động HKLM.".to_string(),
            });
        }

        let path = if scope == "HKLM" {
            r"HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"
        } else {
            r"HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run"
        };
        let safe_name = name.replace('\'', "''");
        let first_byte = if enabled { "0x02" } else { "0x03" };
        let script = format!(
            "if (-not (Test-Path '{}')) {{ New-Item -Path '{}' -Force | Out-Null }}; \
             $val = [byte[]]({},0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00); \
             Set-ItemProperty -Path '{}' -Name '{}' -Value $val -Type Binary -ErrorAction Stop",
            path, path, first_byte, path, safe_name
        );

        match shell::run_powershell(&script) {
            Ok(out) if out.success => {
                let msg = format!(
                    "Đã {} '{}' khởi động cùng Windows.",
                    if enabled { "bật" } else { "tắt" },
                    name
                );
                logger::write_log("success", "startup", &name, &msg);
                Ok(ToggleResult {
                    ok: true,
                    key: format!("{}::{}", scope, name),
                    enabled,
                    message: msg,
                })
            }
            Ok(out) => {
                let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
                logger::write_log("error", "startup", &name, &err);
                Ok(ToggleResult {
                    ok: false,
                    key: format!("{}::{}", scope, name),
                    enabled: !enabled,
                    message: err,
                })
            }
            Err(e) => Ok(ToggleResult {
                ok: false,
                key: format!("{}::{}", scope, name),
                enabled: !enabled,
                message: e,
            }),
        }
    })
    .await
    .map_err(|e| format!("Lỗi cập nhật mục khởi động: {}", e))?
}

fn clean_dir_contents(dir: &Path) -> u64 {
    let mut freed = 0u64;
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            let size = p.metadata().map(|m| m.len()).unwrap_or(0);
            if fs::remove_file(&p).is_ok() {
                freed += size;
            }
        } else if p.is_dir() {
            freed += clean_dir_contents(&p);
            let _ = fs::remove_dir(&p);
        }
    }
    freed
}

fn bytes_to_mb(bytes: u64) -> f64 {
    ((bytes as f64 / 1_048_576.0) * 100.0).round() / 100.0
}

fn remove_path_size(path: &Path) -> u64 {
    if !path.exists() {
        return 0;
    }
    if path.is_file() {
        let sz = path.metadata().map(|m| m.len()).unwrap_or(0);
        return if fs::remove_file(path).is_ok() { sz } else { 0 };
    }
    let freed = clean_dir_contents(path);
    let _ = fs::remove_dir(path);
    freed
}

#[tauri::command]
pub async fn run_cleanup(req: CleanupRequest) -> Result<CleanupResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut steps: Vec<CleanupStep> = Vec::new();
        let mut total_freed: u64 = 0;

        if req.temp_files {
            let mut f = clean_dir_contents(&std::env::temp_dir());
            f += clean_dir_contents(Path::new(r"C:\Windows\Temp"));
            total_freed += f;
            steps.push(CleanupStep {
                label: "Tệp tạm thời (%TEMP% & Windows\\Temp)".to_string(),
                status: "success".to_string(),
                detail: format!("Đã giải phóng {:.1} MB.", bytes_to_mb(f)),
            });
        }

        if req.update_cache {
            let _ = shell::run_powershell("Stop-Service -Name wuauserv -Force -ErrorAction SilentlyContinue");
            let f = clean_dir_contents(Path::new(r"C:\Windows\SoftwareDistribution\Download"));
            let _ = shell::run_powershell("Start-Service -Name wuauserv -ErrorAction SilentlyContinue");
            total_freed += f;
            steps.push(CleanupStep {
                label: "Cache Windows Update".to_string(),
                status: "success".to_string(),
                detail: format!("Đã giải phóng {:.1} MB.", bytes_to_mb(f)),
            });
        }

        if req.minidumps {
            let f = clean_dir_contents(Path::new(r"C:\Windows\Minidump"));
            total_freed += f;
            steps.push(CleanupStep {
                label: "BSOD Minidumps".to_string(),
                status: "success".to_string(),
                detail: format!("Đã giải phóng {:.1} MB.", bytes_to_mb(f)),
            });
        }

        if req.error_reports {
            let f = clean_dir_contents(Path::new(r"C:\ProgramData\Microsoft\Windows\WER"));
            total_freed += f;
            steps.push(CleanupStep {
                label: "Báo cáo lỗi Windows (WER)".to_string(),
                status: "success".to_string(),
                detail: format!("Đã giải phóng {:.1} MB.", bytes_to_mb(f)),
            });
        }

        if req.recycle_bin {
            let _ = shell::run_powershell("Clear-RecycleBin -Force -ErrorAction SilentlyContinue");
            steps.push(CleanupStep {
                label: "Dọn thùng rác".to_string(),
                status: "success".to_string(),
                detail: "Đã thực hiện dọn sạch thùng rác.".to_string(),
            });
        }

        if req.dns_cache {
            let _ = shell::run_hidden("ipconfig.exe", &["/flushdns"]);
            steps.push(CleanupStep {
                label: "Xóa bộ nhớ đệm DNS".to_string(),
                status: "success".to_string(),
                detail: "Đã thực thi ipconfig /flushdns.".to_string(),
            });
        }

        // Browser cleanup
        let any_browser_opt = req.browser_cache
            || req.browser_cookies
            || req.browser_history
            || req.browser_sessions
            || req.browser_passwords;

        if req.browser != "none" && any_browser_opt {
            let local_app = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
            let roaming_app = std::env::var_os("APPDATA").map(PathBuf::from);
            let mut browser_freed: u64 = 0;

            match req.browser.as_str() {
                "chrome" | "edge" | "brave" => {
                    if let Some(local) = local_app {
                        let base = match req.browser.as_str() {
                            "chrome" => local.join(r"Google\Chrome\User Data\Default"),
                            "edge" => local.join(r"Microsoft\Edge\User Data\Default"),
                            _ => local.join(r"BraveSoftware\Brave-Browser\User Data\Default"),
                        };
                        if req.browser_cache {
                            browser_freed += remove_path_size(&base.join("Cache"));
                            browser_freed += remove_path_size(&base.join("Code Cache"));
                            browser_freed += remove_path_size(&base.join("GPUCache"));
                        }
                        if req.browser_cookies {
                            browser_freed += remove_path_size(&base.join("Network").join("Cookies"));
                        }
                        if req.browser_history {
                            browser_freed += remove_path_size(&base.join("History"));
                        }
                        if req.browser_sessions {
                            browser_freed += remove_path_size(&base.join("Sessions"));
                        }
                        if req.browser_passwords {
                            browser_freed += remove_path_size(&base.join("Login Data"));
                        }
                    }
                }
                "firefox" => {
                    if let Some(roaming) = roaming_app {
                        let profiles_dir = roaming.join(r"Mozilla\Firefox\Profiles");
                        if let Ok(entries) = fs::read_dir(profiles_dir) {
                            for entry in entries.flatten() {
                                let p = entry.path();
                                if !p.is_dir() {
                                    continue;
                                }
                                if req.browser_cache {
                                    browser_freed += remove_path_size(&p.join("cache2"));
                                }
                                if req.browser_cookies {
                                    browser_freed += remove_path_size(&p.join("cookies.sqlite"));
                                }
                                if req.browser_history {
                                    browser_freed += remove_path_size(&p.join("places.sqlite"));
                                }
                                if req.browser_sessions {
                                    browser_freed += remove_path_size(&p.join("sessionstore-backups"));
                                }
                                if req.browser_passwords {
                                    browser_freed += remove_path_size(&p.join("logins.json"));
                                }
                            }
                        }
                    }
                }
                _ => {}
            }

            total_freed += browser_freed;
            steps.push(CleanupStep {
                label: format!("Dọn dẹp trình duyệt ({})", req.browser),
                status: "success".to_string(),
                detail: format!(
                    "Đã giải phóng {:.1} MB (các file đang bị khóa nếu trình duyệt đang mở sẽ được bỏ qua).",
                    bytes_to_mb(browser_freed)
                ),
            });
        }

        let freed_mb = bytes_to_mb(total_freed);
        let msg = if steps.is_empty() {
            "Chưa chọn hạng mục dọn dẹp nào.".to_string()
        } else {
            format!("Đã dọn dẹp xong — giải phóng tổng cộng {:.1} MB.", freed_mb)
        };
        logger::write_log("success", "cleanup", "run", &msg);

        Ok(CleanupResult {
            ok: true,
            freed_mb,
            message: msg,
            steps,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ dọn dẹp: {}", e))?
}

#[tauri::command]
pub fn open_disk_cleanup() -> Result<(), String> {
    Command::new("cleanmgr.exe")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở Disk Cleanup: {}", e))
}

#[tauri::command]
pub fn open_defrag_gui() -> Result<(), String> {
    Command::new("dfrgui.exe")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở công cụ tối ưu ổ đĩa: {}", e))
}
