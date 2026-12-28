use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrivacyStatus {
    pub camera_allowed: bool,
    pub mic_allowed: bool,
    pub camera_detail: String,
    pub mic_detail: String,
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
    logger::write_log(level, "windows_fixes", action_name, &message);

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
pub async fn fix_explorer_and_icon_cache() -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

$deleted = 0
$iconCache = Join-Path $env:LOCALAPPDATA 'IconCache.db'
if (Test-Path $iconCache) {
  Remove-Item -Path $iconCache -Force -ErrorAction SilentlyContinue
  $deleted++
}
$explorerDir = Join-Path $env:LOCALAPPDATA 'Microsoft\Windows\Explorer'
if (Test-Path $explorerDir) {
  Get-ChildItem -Path $explorerDir -Include 'iconcache*.db','thumbcache*.db' -File -ErrorAction SilentlyContinue | ForEach-Object {
    try {
      Remove-Item -Path $_.FullName -Force -ErrorAction Stop
      $deleted++
    } catch {}
  }
}

Start-Process explorer.exe
Write-Output $deleted
"#;
        let out = shell::run_powershell(script)?;
        let count = out.stdout.trim().parse::<usize>().unwrap_or(0);
        steps.push(StepResult {
            label: "Khởi động lại File Explorer & xóa cache icon/thumbnail".to_string(),
            status: if out.success { "success" } else { "error" }.to_string(),
            detail: if out.success {
                format!("Đã dọn {} file cache và mở lại thanh Taskbar/Explorer.", count)
            } else {
                out.stderr
            },
        });

        let msg = if out.success {
            format!(
                "Đã khởi động lại File Explorer / Taskbar và dọn {} file cache icon & thumbnail.",
                count
            )
        } else {
            "Không thể khởi động lại File Explorer.".to_string()
        };
        Ok(finalize_result("fix_explorer_and_icon_cache", out.success, msg, steps, started))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sửa Explorer: {}", e))?
}

#[tauri::command]
pub async fn fix_bluetooth_wifi() -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
$btMsg = 'Không tìm thấy dịch vụ Bluetooth.'
$btOk = $false
$btSvc = Get-Service -Name 'bthserv' -ErrorAction SilentlyContinue
if ($btSvc) {
  try {
    Set-Service -Name 'bthserv' -StartupType Automatic -ErrorAction SilentlyContinue
    Restart-Service -Name 'bthserv' -Force -ErrorAction Stop
    $btOk = $true
    $btMsg = 'Đã khởi động lại dịch vụ Bluetooth (bthserv).'
  } catch {
    $btMsg = $_.Exception.Message
  }
}

$wifiMsg = 'Không phát hiện card Wi-Fi đang hoạt động.'
$wifiOk = $true
$wifiAdapters = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-?Fi|Wireless|802\.11|WLAN' -or $_.Name -match 'Wi-?Fi|WLAN' })
if ($wifiAdapters.Count -gt 0) {
  $restarted = @()
  foreach ($ad in $wifiAdapters) {
    try {
      Restart-NetAdapter -Name $ad.Name -Confirm:$false -ErrorAction Stop
      $restarted += $ad.Name
    } catch {
      $wifiOk = $false
    }
  }
  if ($restarted.Count -gt 0) {
    $wifiMsg = "Đã làm mới card Wi-Fi: $($restarted -join ', ')."
  } elseif (-not $wifiOk) {
    $wifiMsg = 'Không thể khởi động lại card Wi-Fi (cần quyền Admin).'
  }
}

[PSCustomObject]@{
  bt_ok = $btOk
  bt_msg = $btMsg
  wifi_ok = $wifiOk
  wifi_msg = $wifiMsg
} | ConvertTo-Json -Compress
"#;
        let out = shell::run_powershell(script)?;
        if !out.success {
            steps.push(StepResult {
                label: "Khởi động lại Bluetooth & Wi-Fi".to_string(),
                status: "error".to_string(),
                detail: out.stderr.clone(),
            });
            return Ok(finalize_result(
                "fix_bluetooth_wifi",
                false,
                format!("Lỗi khi làm mới Bluetooth/Wi-Fi: {}", out.stderr),
                steps,
                started,
            ));
        }

        #[derive(Deserialize)]
        struct BtWifiRes {
            bt_ok: bool,
            bt_msg: String,
            wifi_ok: bool,
            wifi_msg: String,
        }
        let parsed: BtWifiRes = serde_json::from_str(&out.stdout)
            .map_err(|e| format!("Lỗi đọc kết quả Bluetooth/Wi-Fi: {}", e))?;

        steps.push(StepResult {
            label: "Dịch vụ Bluetooth (bthserv)".to_string(),
            status: if parsed.bt_ok { "success" } else { "warning" }.to_string(),
            detail: parsed.bt_msg,
        });
        steps.push(StepResult {
            label: "Card mạng Wi-Fi".to_string(),
            status: if parsed.wifi_ok { "success" } else { "warning" }.to_string(),
            detail: parsed.wifi_msg,
        });

        let ok = parsed.bt_ok || parsed.wifi_ok;
        let msg = if ok {
            "Đã làm mới dịch vụ Bluetooth và card Wi-Fi. Nếu mất mạng vài giây, máy sẽ tự kết nối lại."
        } else {
            "Không thể làm mới Bluetooth/Wi-Fi."
        };
        Ok(finalize_result("fix_bluetooth_wifi", ok, msg.to_string(), steps, started))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sửa Bluetooth/Wi-Fi: {}", e))?
}

#[tauri::command]
pub async fn check_and_fix_camera_mic() -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
function Check-Consent($cap) {
  $val = 'Allow'
  $path = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$cap"
  if (Test-Path $path) {
    $p = (Get-ItemProperty -Path $path -Name Value -ErrorAction SilentlyContinue).Value
    if ($p) { $val = [string]$p }
  }
  $userPath = "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$cap"
  if (Test-Path $userPath) {
    $u = (Get-ItemProperty -Path $userPath -Name Value -ErrorAction SilentlyContinue).Value
    if ($u -eq 'Deny') { $val = 'Deny' }
  }
  return $val
}

$cam = Check-Consent 'webcam'
$mic = Check-Consent 'microphone'

$camSvcOk = $false
try {
  $fs = Get-Service -Name 'FrameServer' -ErrorAction SilentlyContinue
  if ($fs) {
    Restart-Service -Name 'FrameServer' -Force -ErrorAction Stop
    $camSvcOk = $true
  }
} catch {}

$audioOk = $false
try {
  $au = Get-Service -Name 'Audiosrv' -ErrorAction SilentlyContinue
  if ($au) {
    Restart-Service -Name 'Audiosrv' -Force -ErrorAction Stop
    $audioOk = $true
  }
} catch {}

[PSCustomObject]@{
  cam = $cam
  mic = $mic
  cam_svc = $camSvcOk
  audio_svc = $audioOk
} | ConvertTo-Json -Compress
"#;
        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể kiểm tra Webcam/Micro: {}", out.stderr));
        }

        #[derive(Deserialize)]
        struct CamMicRes {
            cam: String,
            mic: String,
            cam_svc: bool,
            audio_svc: bool,
        }
        let parsed: CamMicRes = serde_json::from_str(&out.stdout)
            .map_err(|e| format!("Lỗi đọc trạng thái Webcam/Micro: {}", e))?;

        let cam_allowed = parsed.cam.eq_ignore_ascii_case("Allow");
        let mic_allowed = parsed.mic.eq_ignore_ascii_case("Allow");

        steps.push(StepResult {
            label: "Quyền truy cập Webcam".to_string(),
            status: if cam_allowed { "success" } else { "warning" }.to_string(),
            detail: if cam_allowed {
                "Đã cho phép ứng dụng dùng Camera.".to_string()
            } else {
                "Camera đang bị chặn trong Settings > Privacy > Camera.".to_string()
            },
        });
        steps.push(StepResult {
            label: "Quyền truy cập Micro".to_string(),
            status: if mic_allowed { "success" } else { "warning" }.to_string(),
            detail: if mic_allowed {
                "Đã cho phép ứng dụng dùng Microphone.".to_string()
            } else {
                "Micro đang bị chặn trong Settings > Privacy > Microphone.".to_string()
            },
        });
        steps.push(StepResult {
            label: "Khởi động lại dịch vụ Camera & Audio".to_string(),
            status: if parsed.cam_svc || parsed.audio_svc {
                "success"
            } else {
                "warning"
            }
            .to_string(),
            detail: format!(
                "FrameServer: {} | Audiosrv: {}",
                if parsed.cam_svc { "OK" } else { "Không có/Bỏ qua" },
                if parsed.audio_svc { "OK" } else { "Không có/Bỏ qua" }
            ),
        });

        let msg = if cam_allowed && mic_allowed {
            "Webcam và Micro đều đang được phép truy cập và dịch vụ đã được làm mới."
        } else {
            "Phát hiện Camera hoặc Micro đang bị tắt quyền riêng tư — bấm nút mở cài đặt bên dưới để bật lại."
        };
        Ok(finalize_result(
            "check_and_fix_camera_mic",
            cam_allowed && mic_allowed,
            msg.to_string(),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ kiểm tra Webcam/Micro: {}", e))?
}

#[tauri::command]
pub async fn reset_microsoft_store() -> Result<ActionResult, String> {
    let started = Instant::now();
    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let _ = Command::new("wsreset.exe").spawn();
        steps.push(StepResult {
            label: "Xóa bộ nhớ đệm Microsoft Store (wsreset.exe)".to_string(),
            status: "success".to_string(),
            detail: "Đã chạy wsreset.exe — cửa sổ Store sẽ tự mở lại sau vài giây.".to_string(),
        });

        let re_reg = shell::run_powershell(
            "Get-AppxPackage -Name Microsoft.WindowsStore -ErrorAction SilentlyContinue | ForEach-Object { Add-AppxPackage -DisableDevelopmentMode -Register \"$($_.InstallLocation)\\AppXManifest.xml\" -ErrorAction SilentlyContinue }",
        );
        match re_reg {
            Ok(out) => steps.push(StepResult {
                label: "Đăng ký lại gói Microsoft Store".to_string(),
                status: if out.success { "success" } else { "warning" }.to_string(),
                detail: if out.success {
                    "Đã kiểm tra và đăng ký lại ứng dụng Microsoft Store.".to_string()
                } else {
                    "Bỏ qua bước đăng ký lại (wsreset vẫn đã chạy).".to_string()
                },
            }),
            Err(e) => steps.push(StepResult {
                label: "Đăng ký lại gói Microsoft Store".to_string(),
                status: "warning".to_string(),
                detail: e,
            }),
        }

        Ok(finalize_result(
            "reset_microsoft_store",
            true,
            "Đã đặt lại cache và làm mới Microsoft Store.".to_string(),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ reset Store: {}", e))?
}

#[tauri::command]
pub fn open_windows_utility(target: String) -> Result<(), String> {
    let uri = match target.as_str() {
        "camera_privacy" => "ms-settings:privacy-webcam",
        "mic_privacy" => "ms-settings:privacy-microphone",
        "bluetooth" => "ms-settings:bluetooth",
        "wifi" => "ms-settings:network-wifi",
        "apps" => "ms-settings:appsfeatures",
        "storage" => "ms-settings:storagesense",
        "power" => "ms-settings:powersleep",
        _ => return Err(format!("Tiện ích không hợp lệ: {}", target)),
    };
    Command::new("explorer.exe")
        .arg(uri)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở {}: {}", uri, e))
}
