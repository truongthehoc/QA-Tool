use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

fn finalize_result(
    action_name: &str,
    ok: bool,
    message: String,
    steps: Vec<StepResult>,
    started: Instant,
) -> ActionResult {
    let duration_ms = started.elapsed().as_millis() as u64;
    let level = if ok { "success" } else { "error" };
    logger::write_log(level, "network_fix", action_name, &message);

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
pub fn flush_dns() -> ActionResult {
    let started = Instant::now();
    match shell::run_hidden("ipconfig.exe", &["/flushdns"]) {
        Ok(out) if out.success => finalize_result(
            "flush_dns",
            true,
            "Đã xoá bộ nhớ đệm DNS (Flush DNS thành công).".to_string(),
            vec![StepResult {
                label: "Chạy ipconfig /flushdns".to_string(),
                status: "success".to_string(),
                detail: if out.stdout.is_empty() {
                    "DNS Resolver Cache đã được làm mới.".to_string()
                } else {
                    out.stdout
                },
            }],
            started,
        ),
        Ok(out) => finalize_result(
            "flush_dns",
            false,
            "Flush DNS thất bại.".to_string(),
            vec![StepResult {
                label: "Chạy ipconfig /flushdns".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            }],
            started,
        ),
        Err(e) => finalize_result(
            "flush_dns",
            false,
            format!("Không thể chạy ipconfig: {}", e),
            vec![StepResult {
                label: "Chạy ipconfig /flushdns".to_string(),
                status: "error".to_string(),
                detail: e,
            }],
            started,
        ),
    }
}

#[tauri::command]
pub fn renew_dhcp() -> ActionResult {
    let started = Instant::now();
    let mut steps = Vec::new();
    let mut all_ok = true;

    match shell::run_hidden("ipconfig.exe", &["/release"]) {
        Ok(out) => {
            steps.push(StepResult {
                label: "Giải phóng IP cũ (ipconfig /release)".to_string(),
                status: if out.success { "success" } else { "warning" }.to_string(),
                detail: if out.stdout.is_empty() { out.stderr } else { out.stdout },
            });
        }
        Err(e) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Giải phóng IP cũ (ipconfig /release)".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    match shell::run_hidden("ipconfig.exe", &["/renew"]) {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Cấp lại IP mới (ipconfig /renew)".to_string(),
                status: "success".to_string(),
                detail: if out.stdout.is_empty() {
                    "Đã nhận lại cấu hình DHCP.".to_string()
                } else {
                    out.stdout
                },
            });
        }
        Ok(out) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Cấp lại IP mới (ipconfig /renew)".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
        }
        Err(e) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Cấp lại IP mới (ipconfig /renew)".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    finalize_result(
        "renew_dhcp",
        all_ok,
        if all_ok {
            "Đã gia hạn địa chỉ IP từ DHCP thành công.".to_string()
        } else {
            "Gia hạn DHCP gặp lỗi — hãy kiểm tra cáp mạng/Wi-Fi.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn reset_winsock_tcpip() -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "reset_winsock_tcpip",
            false,
            "Thiếu quyền Administrator.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Cần quyền Administrator để chạy netsh winsock / int ip reset.".to_string(),
            }],
            started,
        );
    }

    let mut steps = Vec::new();
    let mut all_ok = true;

    for (label, args) in [
        ("Reset Winsock (netsh winsock reset)", ["winsock", "reset"].as_slice()),
        ("Reset TCP/IP (netsh int ip reset)", ["int", "ip", "reset"].as_slice()),
    ] {
        match shell::run_hidden("netsh.exe", args) {
            Ok(out) if out.success => {
                steps.push(StepResult {
                    label: label.to_string(),
                    status: "success".to_string(),
                    detail: if out.stdout.is_empty() { "Hoàn tất.".to_string() } else { out.stdout },
                });
            }
            Ok(out) => {
                all_ok = false;
                steps.push(StepResult {
                    label: label.to_string(),
                    status: "warning".to_string(),
                    detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
                });
            }
            Err(e) => {
                all_ok = false;
                steps.push(StepResult {
                    label: label.to_string(),
                    status: "error".to_string(),
                    detail: e,
                });
            }
        }
    }

    steps.push(StepResult {
        label: "Yêu cầu khởi động lại máy (Reboot)".to_string(),
        status: "warning".to_string(),
        detail: "Vui lòng khởi động lại Windows để cấu hình Winsock & TCP/IP mới có hiệu lực đầy đủ.".to_string(),
    });

    finalize_result(
        "reset_winsock_tcpip",
        all_ok,
        if all_ok {
            "Đã reset Winsock & TCP/IP. BẮT BUỘC khởi động lại máy (reboot) để áp dụng.".to_string()
        } else {
            "Đã thực hiện reset Winsock & TCP/IP (một số bước cảnh báo). Vui lòng khởi động lại máy.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn check_network_connectivity(api_host: Option<String>) -> ActionResult {
    let started = Instant::now();
    let mut steps = Vec::new();
    let mut ok_count = 0usize;

    // 1. Default gateway
    let gw_script = "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1).NextHop";
    if let Ok(out) = shell::run_powershell(gw_script) {
        let gw = out.stdout.trim();
        if !gw.is_empty() {
            let ping = shell::run_hidden("ping.exe", &["-n", "2", "-w", "1000", gw]);
            let ok = ping.as_ref().map(|p| p.success).unwrap_or(false);
            if ok {
                ok_count += 1;
            }
            steps.push(StepResult {
                label: format!("Ping Default Gateway ({})", gw),
                status: if ok { "success" } else { "error" }.to_string(),
                detail: if ok {
                    "Kết nối mạng LAN ổn định.".to_string()
                } else {
                    "Không phản hồi từ router/gateway nội bộ.".to_string()
                },
            });
        } else {
            steps.push(StepResult {
                label: "Default Gateway".to_string(),
                status: "error".to_string(),
                detail: "Máy chưa có Default Gateway (kiểm tra dây LAN / Wi-Fi).".to_string(),
            });
        }
    }

    // 2. Internet DNS (8.8.8.8)
    let inet_ok = shell::run_hidden("ping.exe", &["-n", "2", "-w", "1000", "8.8.8.8"])
        .map(|p| p.success)
        .unwrap_or(false);
    if inet_ok {
        ok_count += 1;
    }
    steps.push(StepResult {
        label: "Ping Internet (8.8.8.8)".to_string(),
        status: if inet_ok { "success" } else { "error" }.to_string(),
        detail: if inet_ok {
            "Có kết nối Internet ra ngoài.".to_string()
        } else {
            "Không đi được Internet (có thể chỉ có LAN hoặc lỗi DNS/Gateway).".to_string()
        },
    });

    // 3. Optional API host
    if let Some(host) = api_host.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let api_ok = shell::run_hidden("ping.exe", &["-n", "2", "-w", "1000", host])
            .map(|p| p.success)
            .unwrap_or(false);
        steps.push(StepResult {
            label: format!("Ping máy chủ API ({})", host),
            status: if api_ok { "success" } else { "warning" }.to_string(),
            detail: if api_ok {
                "Kết nối được máy chủ API.".to_string()
            } else {
                "Không ping được ICMP (server có thể chặn ping hoặc mất kết nối).".to_string()
            },
        });
    }

    let ok = ok_count > 0;
    finalize_result(
        "check_network_connectivity",
        ok,
        if inet_ok {
            "Kết nối LAN & Internet hoạt động bình thường.".to_string()
        } else if ok_count > 0 {
            "Kết nối LAN OK nhưng chưa ra được Internet.".to_string()
        } else {
            "Mất kết nối mạng LAN và Internet.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn open_network_connections() -> Result<(), String> {
    Command::new("control.exe")
        .arg("ncpa.cpl")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở Network Connections: {}", e))
}
