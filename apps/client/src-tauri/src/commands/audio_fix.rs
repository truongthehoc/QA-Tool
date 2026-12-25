use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, ServiceStatusItem, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioHealthResponse {
    pub services: Vec<ServiceStatusItem>,
    pub is_admin: bool,
}

fn require_admin_step() -> StepResult {
    StepResult {
        label: "Kiểm tra quyền Administrator".to_string(),
        status: "error".to_string(),
        detail: "Ứng dụng chưa chạy với quyền Administrator. Hãy khởi chạy lại bằng 'Run as administrator'.".to_string(),
    }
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
    logger::write_log(level, "audio_fix", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path: None,
    }
}

fn query_audio_services() -> Vec<ServiceStatusItem> {
    let script = "@(Get-Service -Name 'AudioEndpointBuilder','Audiosrv','RtkAudioUniversalService' -ErrorAction SilentlyContinue | ForEach-Object { \
        [PSCustomObject]@{ \
            name = $_.Name; \
            display_name = $_.DisplayName; \
            status = [string]$_.Status; \
            start_type = [string]$_.StartType \
        } \
    }) | ConvertTo-Json -Compress";

    let output = match shell::run_powershell(script) {
        Ok(out) if out.success => out.stdout,
        _ => return Vec::new(),
    };

    let trimmed = output.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Vec::new();
    }

    if trimmed.starts_with('[') {
        serde_json::from_str::<Vec<ServiceStatusItem>>(trimmed).unwrap_or_default()
    } else {
        serde_json::from_str::<ServiceStatusItem>(trimmed)
            .map(|item| vec![item])
            .unwrap_or_default()
    }
}

#[tauri::command]
pub fn get_audio_service_status() -> AudioHealthResponse {
    AudioHealthResponse {
        services: query_audio_services(),
        is_admin: shell::is_elevated(),
    }
}

#[tauri::command]
pub fn restart_audio_services() -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "restart_audio_services",
            false,
            "Thiếu quyền Administrator.".to_string(),
            vec![require_admin_step()],
            started,
        );
    }

    let mut steps = Vec::new();
    let mut all_ok = true;

    for svc in ["AudioEndpointBuilder", "Audiosrv"] {
        let script = format!(
            "Set-Service -Name '{}' -StartupType Automatic -ErrorAction Stop; \
             Restart-Service -Name '{}' -Force -ErrorAction Stop; \
             (Get-Service -Name '{}').Status",
            svc, svc, svc
        );

        match shell::run_powershell(&script) {
            Ok(out) if out.success => {
                steps.push(StepResult {
                    label: format!("Đặt Automatic & restart dịch vụ {}", svc),
                    status: "success".to_string(),
                    detail: format!("Trạng thái hiện tại: {}", out.stdout.trim()),
                });
            }
            Ok(out) => {
                all_ok = false;
                steps.push(StepResult {
                    label: format!("Restart dịch vụ {}", svc),
                    status: "error".to_string(),
                    detail: if out.stderr.is_empty() {
                        format!("Mã lỗi: {:?}", out.code)
                    } else {
                        out.stderr
                    },
                });
            }
            Err(err) => {
                all_ok = false;
                steps.push(StepResult {
                    label: format!("Restart dịch vụ {}", svc),
                    status: "error".to_string(),
                    detail: err,
                });
            }
        }
    }

    let msg = if all_ok {
        "Đã khởi động lại dịch vụ âm thanh Windows (AudioEndpointBuilder & Audiosrv).".to_string()
    } else {
        "Một số dịch vụ âm thanh không thể khởi động lại.".to_string()
    };

    finalize_result("restart_audio_services", all_ok, msg, steps, started)
}

#[tauri::command]
pub fn scan_audio_devices() -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "scan_audio_devices",
            false,
            "Thiếu quyền Administrator.".to_string(),
            vec![require_admin_step()],
            started,
        );
    }

    let mut steps = Vec::new();
    let output = Command::new("pnputil.exe")
        .arg("/scan-devices")
        .output();

    match output {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            steps.push(StepResult {
                label: "Quét lại thiết bị phần cứng (pnputil /scan-devices)".to_string(),
                status: "success".to_string(),
                detail: if stdout.is_empty() {
                    "Đã hoàn tất quét thiết bị âm thanh.".to_string()
                } else {
                    stdout
                },
            });
            finalize_result(
                "scan_audio_devices",
                true,
                "Đã quét lại thiết bị phần cứng âm thanh.".to_string(),
                steps,
                started,
            )
        }
        Ok(out) => {
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            steps.push(StepResult {
                label: "Quét lại thiết bị phần cứng".to_string(),
                status: "error".to_string(),
                detail: if stderr.is_empty() {
                    format!("Mã lỗi: {:?}", out.status.code())
                } else {
                    stderr
                },
            });
            finalize_result(
                "scan_audio_devices",
                false,
                "Không thể quét lại thiết bị phần cứng.".to_string(),
                steps,
                started,
            )
        }
        Err(e) => {
            steps.push(StepResult {
                label: "Quét lại thiết bị phần cứng".to_string(),
                status: "error".to_string(),
                detail: e.to_string(),
            });
            finalize_result(
                "scan_audio_devices",
                false,
                "Lỗi khi gọi pnputil.exe.".to_string(),
                steps,
                started,
            )
        }
    }
}

#[tauri::command]
pub fn run_audio_troubleshooter() -> ActionResult {
    let started = Instant::now();
    let res = Command::new("msdt.exe")
        .args(["/id", "AudioPlaybackDiagnostic"])
        .spawn();

    match res {
        Ok(_) => finalize_result(
            "run_audio_troubleshooter",
            true,
            "Đã mở Windows Audio Playback Troubleshooter.".to_string(),
            vec![StepResult {
                label: "Khởi chạy Audio Troubleshooter".to_string(),
                status: "success".to_string(),
                detail: "Đã gọi msdt.exe /id AudioPlaybackDiagnostic.".to_string(),
            }],
            started,
        ),
        Err(e) => finalize_result(
            "run_audio_troubleshooter",
            false,
            format!("Không thể mở Audio Troubleshooter: {}", e),
            vec![StepResult {
                label: "Khởi chạy Audio Troubleshooter".to_string(),
                status: "error".to_string(),
                detail: e.to_string(),
            }],
            started,
        ),
    }
}

#[tauri::command]
pub fn open_audio_utility(target: String) -> ActionResult {
    let started = Instant::now();
    let (label, spawn_res) = match target.as_str() {
        "settings" => (
            "Sound Settings",
            Command::new("cmd.exe").args(["/C", "start", "", "ms-settings:sound"]).spawn(),
        ),
        "control" => (
            "Sound Control Panel (mmsys.cpl)",
            Command::new("control.exe").arg("mmsys.cpl").spawn(),
        ),
        "mixer" => (
            "Volume Mixer",
            Command::new("cmd.exe")
                .args(["/C", "start", "", "ms-settings:apps-volume"])
                .spawn(),
        ),
        "devmgmt" => (
            "Device Manager",
            Command::new("mmc.exe").arg("devmgmt.msc").spawn(),
        ),
        _ => {
            return finalize_result(
                "open_audio_utility",
                false,
                format!("Tiện ích không hợp lệ: {}", target),
                vec![StepResult {
                    label: "Mở tiện ích âm thanh".to_string(),
                    status: "error".to_string(),
                    detail: "Chỉ hỗ trợ: settings, control, mixer, devmgmt.".to_string(),
                }],
                started,
            );
        }
    };

    match spawn_res {
        Ok(_) => finalize_result(
            &format!("open_audio_{}", target),
            true,
            format!("Đã mở {}.", label),
            vec![StepResult {
                label: format!("Mở {}", label),
                status: "success".to_string(),
                detail: "Đã khởi chạy thành công.".to_string(),
            }],
            started,
        ),
        Err(e) => finalize_result(
            &format!("open_audio_{}", target),
            false,
            format!("Không thể mở {}: {}", label, e),
            vec![StepResult {
                label: format!("Mở {}", label),
                status: "error".to_string(),
                detail: e.to_string(),
            }],
            started,
        ),
    }
}
