use chrono::Local;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::Instant;

use crate::utils::{logger, shell};

const SPOOL_DIR: &str = r"C:\Windows\System32\spool\PRINTERS";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StepResult {
    pub label: String,
    pub status: String, // "success" | "warning" | "error" | "skipped"
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionResult {
    pub ok: bool,
    pub action_name: String,
    pub message: String,
    pub steps: Vec<StepResult>,
    pub duration_ms: u64,
    pub backup_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServiceStatusItem {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrinterHealthResponse {
    pub services: Vec<ServiceStatusItem>,
    pub stuck_files_count: usize,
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
    backup_path: Option<String>,
) -> ActionResult {
    let duration_ms = started.elapsed().as_millis() as u64;
    let level = if ok { "success" } else { "error" };
    logger::write_log(level, "printer_fix", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path,
    }
}

fn query_services(names: &[&str]) -> Vec<ServiceStatusItem> {
    let quoted = names
        .iter()
        .map(|n| format!("'{}'", n))
        .collect::<Vec<_>>()
        .join(",");
    let script = format!(
        "@(Get-Service -Name {} -ErrorAction SilentlyContinue | ForEach-Object {{ \
           [PSCustomObject]@{{ \
             name = $_.Name; \
             display_name = $_.DisplayName; \
             status = [string]$_.Status; \
             start_type = [string]$_.StartType \
           }} \
         }}) | ConvertTo-Json -Compress",
        quoted
    );

    if let Ok(out) = shell::run_powershell(&script) {
        if out.success && !out.stdout.is_empty() {
            if let Ok(list) = serde_json::from_str::<Vec<ServiceStatusItem>>(&out.stdout) {
                return list;
            }
            if let Ok(single) = serde_json::from_str::<ServiceStatusItem>(&out.stdout) {
                return vec![single];
            }
        }
    }
    Vec::new()
}

fn count_stuck_spool_files() -> usize {
    let dir = Path::new(SPOOL_DIR);
    if let Ok(entries) = fs::read_dir(dir) {
        return entries.filter_map(|e| e.ok()).filter(|e| e.path().is_file()).count();
    }
    0
}

#[tauri::command]
pub async fn get_printer_service_status() -> Result<PrinterHealthResponse, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let services = query_services(&["Spooler", "RPCSS"]);
        let stuck_files_count = count_stuck_spool_files();
        let is_admin = shell::is_elevated();
        Ok(PrinterHealthResponse {
            services,
            stuck_files_count,
            is_admin,
        })
    })
    .await
    .map_err(|e| format!("Lỗi kiểm tra dịch vụ máy in: {}", e))?
}

/// 1. Reset Print Spooler & delete stuck print jobs in C:\Windows\System32\spool\PRINTERS\*
#[tauri::command]
pub async fn reset_print_spooler() -> Result<ActionResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let started = Instant::now();
        let mut steps: Vec<StepResult> = Vec::new();

        if !shell::is_elevated() {
            steps.push(require_admin_step());
            return Ok(finalize_result(
                "reset_spooler",
                false,
                "Thiếu quyền Administrator để reset Print Spooler.".to_string(),
                steps,
                started,
                None,
            ));
        }

        // Step 1: Stop Spooler
        match shell::run_powershell("Stop-Service -Name Spooler -Force -ErrorAction Stop") {
            Ok(out) if out.success => steps.push(StepResult {
                label: "Dừng dịch vụ Print Spooler".to_string(),
                status: "success".to_string(),
                detail: "Đã dừng dịch vụ Spooler thành công.".to_string(),
            }),
            Ok(out) => {
                steps.push(StepResult {
                    label: "Dừng dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: if out.stderr.is_empty() {
                        "Không thể dừng dịch vụ Spooler.".to_string()
                    } else {
                        out.stderr
                    },
                });
                return Ok(finalize_result(
                    "reset_spooler",
                    false,
                    "Không thể dừng dịch vụ Print Spooler.".to_string(),
                    steps,
                    started,
                    None,
                ));
            }
            Err(e) => {
                steps.push(StepResult {
                    label: "Dừng dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: e.clone(),
                });
                return Ok(finalize_result("reset_spooler", false, e, steps, started, None));
            }
        }

        // Step 2: Delete stuck files in C:\Windows\System32\spool\PRINTERS\*
        let spool_path = Path::new(SPOOL_DIR);
        let mut deleted_count = 0usize;
        let mut failed_count = 0usize;
        if spool_path.exists() {
            match fs::read_dir(spool_path) {
                Ok(entries) => {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        if p.is_file() {
                            match fs::remove_file(&p) {
                                Ok(_) => deleted_count += 1,
                                Err(_) => failed_count += 1,
                            }
                        }
                    }
                    if failed_count == 0 {
                        steps.push(StepResult {
                            label: "Xóa file lệnh in bị kẹt".to_string(),
                            status: "success".to_string(),
                            detail: format!("Đã xóa {} file trong {}.", deleted_count, SPOOL_DIR),
                        });
                    } else {
                        steps.push(StepResult {
                            label: "Xóa file lệnh in bị kẹt".to_string(),
                            status: "warning".to_string(),
                            detail: format!(
                                "Đã xóa {} file, bỏ qua {} file đang bị khóa.",
                                deleted_count, failed_count
                            ),
                        });
                    }
                }
                Err(e) => {
                    steps.push(StepResult {
                        label: "Xóa file lệnh in bị kẹt".to_string(),
                        status: "warning".to_string(),
                        detail: format!("Không thể đọc thư mục spool: {}", e),
                    });
                }
            }
        } else {
            steps.push(StepResult {
                label: "Xóa file lệnh in bị kẹt".to_string(),
                status: "skipped".to_string(),
                detail: format!("Thư mục {} không tồn tại.", SPOOL_DIR),
            });
        }

        // Step 3: Start Spooler
        match shell::run_powershell("Start-Service -Name Spooler -ErrorAction Stop") {
            Ok(out) if out.success => {
                steps.push(StepResult {
                    label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                    status: "success".to_string(),
                    detail: "Dịch vụ Spooler đã chạy lại bình thường.".to_string(),
                });
                Ok(finalize_result(
                    "reset_spooler",
                    true,
                    format!(
                        "Đã reset Print Spooler và xóa {} file lệnh in kẹt.",
                        deleted_count
                    ),
                    steps,
                    started,
                    None,
                ))
            }
            Ok(out) => {
                let err = if out.stderr.is_empty() {
                    "Không thể khởi động lại dịch vụ Spooler.".to_string()
                } else {
                    out.stderr
                };
                steps.push(StepResult {
                    label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: err.clone(),
                });
                Ok(finalize_result("reset_spooler", false, err, steps, started, None))
            }
            Err(e) => {
                steps.push(StepResult {
                    label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: e.clone(),
                });
                Ok(finalize_result("reset_spooler", false, e, steps, started, None))
            }
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ Reset Spooler: {}", e))?
}

/// 2. Backup Registry & apply LAN printer sharing fixes (0x0000011b, 0x00000709, 0x0000007c)
#[tauri::command]
pub async fn fix_lan_printer_errors() -> Result<ActionResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let started = Instant::now();
        let mut steps: Vec<StepResult> = Vec::new();

        if !shell::is_elevated() {
            steps.push(require_admin_step());
            return Ok(finalize_result(
                "fix_lan_printer_errors",
                false,
                "Thiếu quyền Administrator để sao lưu và chỉnh sửa Registry.".to_string(),
                steps,
                started,
                None,
            ));
        }

        // Step 1: Backup Registry keys before editing
        let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
        let backup_dir = shell::backups_dir().join(format!("reg_{}", stamp));
        if let Err(e) = fs::create_dir_all(&backup_dir) {
            steps.push(StepResult {
                label: "Tạo thư mục backup Registry".to_string(),
                status: "error".to_string(),
                detail: format!("Không thể tạo thư mục backup: {}", e),
            });
            return Ok(finalize_result(
                "fix_lan_printer_errors",
                false,
                "Đã hủy thao tác vì không thể tạo thư mục backup Registry.".to_string(),
                steps,
                started,
                None,
            ));
        }

        let print_backup_file = backup_dir.join("print.reg");
        let print_backup_str = print_backup_file.to_string_lossy().to_string();
        match shell::run_hidden(
            "reg.exe",
            &[
                "export",
                r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
                &print_backup_str,
                "/y",
            ],
        ) {
            Ok(out) if out.success => steps.push(StepResult {
                label: "Backup Registry Control\\Print".to_string(),
                status: "success".to_string(),
                detail: format!("Đã lưu backup tại {}", print_backup_str),
            }),
            Ok(out) => {
                let err = if out.stderr.is_empty() {
                    out.stdout
                } else {
                    out.stderr
                };
                steps.push(StepResult {
                    label: "Backup Registry Control\\Print".to_string(),
                    status: "error".to_string(),
                    detail: format!("Backup thất bại: {}", err),
                });
                return Ok(finalize_result(
                    "fix_lan_printer_errors",
                    false,
                    "Đã dừng thao tác vì backup Registry Control\\Print thất bại.".to_string(),
                    steps,
                    started,
                    Some(backup_dir.to_string_lossy().to_string()),
                ));
            }
            Err(e) => {
                steps.push(StepResult {
                    label: "Backup Registry Control\\Print".to_string(),
                    status: "error".to_string(),
                    detail: e.clone(),
                });
                return Ok(finalize_result(
                    "fix_lan_printer_errors",
                    false,
                    "Đã dừng thao tác vì không thể chạy reg.exe export.".to_string(),
                    steps,
                    started,
                    Some(backup_dir.to_string_lossy().to_string()),
                ));
            }
        }

        let policy_backup_file = backup_dir.join("printers_policy.reg");
        let policy_backup_str = policy_backup_file.to_string_lossy().to_string();
        match shell::run_hidden(
            "reg.exe",
            &[
                "export",
                r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers",
                &policy_backup_str,
                "/y",
            ],
        ) {
            Ok(out) if out.success => steps.push(StepResult {
                label: "Backup Registry Policies\\Windows NT\\Printers".to_string(),
                status: "success".to_string(),
                detail: format!("Đã lưu backup tại {}", policy_backup_str),
            }),
            _ => steps.push(StepResult {
                label: "Backup Registry Policies\\Windows NT\\Printers".to_string(),
                status: "skipped".to_string(),
                detail: "Key policy chưa tồn tại trên máy — sẽ tạo mới khi áp dụng fix.".to_string(),
            }),
        }

        // Step 2: Apply Registry fixes
        let reg_fixes: [(&str, &str, &str, &str); 4] = [
            (
                "Fix lỗi 0x0000011b (RpcAuthnLevelPrivacyEnabled = 0)",
                r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
                "RpcAuthnLevelPrivacyEnabled",
                "0",
            ),
            (
                "Fix lỗi 0x0000007c / Driver prompt (RestrictDriverInstallationToAdministrators = 0)",
                r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
                "RestrictDriverInstallationToAdministrators",
                "0",
            ),
            (
                "Hỗ trợ chia sẻ máy in Win11 22H2+ (RpcUseNamedPipeProtocol = 1)",
                r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\RPC",
                "RpcUseNamedPipeProtocol",
                "1",
            ),
            (
                "Fix lỗi 0x00000709 qua hostname (DnsOnWire = 1)",
                r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
                "DnsOnWire",
                "1",
            ),
        ];

        let mut any_error = false;
        for (label, key, value_name, data) in reg_fixes {
            match shell::run_hidden(
                "reg.exe",
                &[
                    "add", key, "/v", value_name, "/t", "REG_DWORD", "/d", data, "/f",
                ],
            ) {
                Ok(out) if out.success => steps.push(StepResult {
                    label: label.to_string(),
                    status: "success".to_string(),
                    detail: format!("{}\\{} = {} (REG_DWORD)", key, value_name, data),
                }),
                Ok(out) => {
                    any_error = true;
                    steps.push(StepResult {
                        label: label.to_string(),
                        status: "error".to_string(),
                        detail: if out.stderr.is_empty() {
                            out.stdout
                        } else {
                            out.stderr
                        },
                    });
                }
                Err(e) => {
                    any_error = true;
                    steps.push(StepResult {
                        label: label.to_string(),
                        status: "error".to_string(),
                        detail: e,
                    });
                }
            }
        }

        // Step 3: Restart Spooler so Registry changes take effect
        match shell::run_powershell("Restart-Service -Name Spooler -Force -ErrorAction Stop") {
            Ok(out) if out.success => steps.push(StepResult {
                label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                status: "success".to_string(),
                detail: "Đã restart Spooler để áp dụng cấu hình Registry mới.".to_string(),
            }),
            Ok(out) => {
                any_error = true;
                steps.push(StepResult {
                    label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: if out.stderr.is_empty() {
                        "Không thể restart dịch vụ Spooler.".to_string()
                    } else {
                        out.stderr
                    },
                });
            }
            Err(e) => {
                any_error = true;
                steps.push(StepResult {
                    label: "Khởi động lại dịch vụ Print Spooler".to_string(),
                    status: "error".to_string(),
                    detail: e,
                });
            }
        }

        let backup_path = Some(backup_dir.to_string_lossy().to_string());
        let message = if any_error {
            "Đã hoàn tất với một số lỗi — xem chi tiết từng bước và bản backup Registry.".to_string()
        } else {
            "Đã sao lưu Registry và áp dụng thành công fix lỗi chia sẻ máy in LAN (0x0000011b, 0x00000709, 0x0000007c).".to_string()
        };

        Ok(finalize_result(
            "fix_lan_printer_errors",
            !any_error,
            message,
            steps,
            started,
            backup_path,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sửa lỗi máy in LAN: {}", e))?
}

/// 3. Check & repair Spooler and RPCSS services
#[tauri::command]
pub async fn check_repair_services() -> Result<ActionResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let started = Instant::now();
        let mut steps: Vec<StepResult> = Vec::new();

        if !shell::is_elevated() {
            steps.push(require_admin_step());
            return Ok(finalize_result(
                "check_repair_services",
                false,
                "Thiếu quyền Administrator để kiểm tra và sửa dịch vụ hệ thống.".to_string(),
                steps,
                started,
                None,
            ));
        }

        let mut ok = true;

        // Spooler: set Automatic + ensure Running
        let spooler_script = r#"
$svc = Get-Service -Name 'Spooler' -ErrorAction Stop
$actions = @()
if ($svc.StartType -ne 'Automatic') {
  Set-Service -Name 'Spooler' -StartupType Automatic -ErrorAction Stop
  $actions += 'Set Automatic'
}
if ($svc.Status -ne 'Running') {
  Start-Service -Name 'Spooler' -ErrorAction Stop
  $actions += 'Started'
}
$after = Get-Service -Name 'Spooler'
if ($actions.Count -eq 0) {
  "OK|$($after.Status)|$($after.StartType)|Đã ở trạng thái chuẩn"
} else {
  "FIXED|$($after.Status)|$($after.StartType)|$($actions -join ', ')"
}
"#;
        match shell::run_powershell(spooler_script) {
            Ok(out) if out.success => {
                let parts: Vec<&str> = out.stdout.splitn(4, '|').collect();
                let detail = if parts.len() == 4 {
                    format!("Trạng thái: {}, StartType: {} — {}", parts[1], parts[2], parts[3])
                } else {
                    out.stdout
                };
                steps.push(StepResult {
                    label: "Dịch vụ Spooler (Print Spooler)".to_string(),
                    status: "success".to_string(),
                    detail,
                });
            }
            Ok(out) => {
                ok = false;
                steps.push(StepResult {
                    label: "Dịch vụ Spooler (Print Spooler)".to_string(),
                    status: "error".to_string(),
                    detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
                });
            }
            Err(e) => {
                ok = false;
                steps.push(StepResult {
                    label: "Dịch vụ Spooler (Print Spooler)".to_string(),
                    status: "error".to_string(),
                    detail: e,
                });
            }
        }

        // RPCSS: Protected system service; check Running & Automatic (graceful if Set-Service restricted)
        let rpcss_script = r#"
$svc = Get-Service -Name 'RPCSS' -ErrorAction Stop
$note = 'Đang hoạt động bình thường'
if ($svc.StartType -ne 'Automatic') {
  try {
    Set-Service -Name 'RPCSS' -StartupType Automatic -ErrorAction Stop
    $note = 'Đã đặt StartupType = Automatic'
  } catch {
    $note = "Windows bảo vệ StartupType ($($svc.StartType))"
  }
}
if ($svc.Status -ne 'Running') {
  Start-Service -Name 'RPCSS' -ErrorAction Stop
  $note = 'Đã khởi động lại RPCSS'
}
$after = Get-Service -Name 'RPCSS'
"$($after.Status)|$($after.StartType)|$note"
"#;
        match shell::run_powershell(rpcss_script) {
            Ok(out) if out.success => {
                let parts: Vec<&str> = out.stdout.splitn(3, '|').collect();
                let is_running = parts.first().copied().unwrap_or("") == "Running";
                if !is_running {
                    ok = false;
                }
                let detail = if parts.len() == 3 {
                    format!("Trạng thái: {}, StartType: {} — {}", parts[0], parts[1], parts[2])
                } else {
                    out.stdout
                };
                steps.push(StepResult {
                    label: "Dịch vụ RPCSS (Remote Procedure Call)".to_string(),
                    status: if is_running { "success" } else { "warning" }.to_string(),
                    detail,
                });
            }
            Ok(out) => {
                ok = false;
                steps.push(StepResult {
                    label: "Dịch vụ RPCSS (Remote Procedure Call)".to_string(),
                    status: "error".to_string(),
                    detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
                });
            }
            Err(e) => {
                ok = false;
                steps.push(StepResult {
                    label: "Dịch vụ RPCSS (Remote Procedure Call)".to_string(),
                    status: "error".to_string(),
                    detail: e,
                });
            }
        }

        let msg = if ok {
            "Dịch vụ Spooler và RPCSS đều đang hoạt động ổn định.".to_string()
        } else {
            "Phát hiện lỗi khi kiểm tra/sửa dịch vụ máy in.".to_string()
        };

        Ok(finalize_result("check_repair_services", ok, msg, steps, started, None))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ kiểm tra dịch vụ: {}", e))?
}

/// 4. Open Devices & Printers (`control.exe printers`)
#[tauri::command]
pub fn open_devices_printers() -> Result<ActionResult, String> {
    let started = Instant::now();
    match Command::new("control.exe").arg("printers").spawn() {
        Ok(_) => Ok(finalize_result(
            "open_devices_printers",
            true,
            "Đã mở cửa sổ Devices & Printers.".to_string(),
            vec![StepResult {
                label: "Mở Devices & Printers".to_string(),
                status: "success".to_string(),
                detail: "Đã thực thi control.exe printers.".to_string(),
            }],
            started,
            None,
        )),
        Err(e) => Ok(finalize_result(
            "open_devices_printers",
            false,
            format!("Không thể mở Devices & Printers: {}", e),
            vec![StepResult {
                label: "Mở Devices & Printers".to_string(),
                status: "error".to_string(),
                detail: e.to_string(),
            }],
            started,
            None,
        )),
    }
}

/// 5. Restart LAN discovery/sharing services
#[tauri::command]
pub async fn restart_lan_services() -> Result<ActionResult, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let started = Instant::now();
        let mut steps: Vec<StepResult> = Vec::new();

        if !shell::is_elevated() {
            steps.push(require_admin_step());
            return Ok(finalize_result(
                "restart_lan_services",
                false,
                "Thiếu quyền Administrator để restart dịch vụ mạng LAN.".to_string(),
                steps,
                started,
                None,
            ));
        }

        let services: [(&str, &str); 4] = [
            ("LanmanWorkstation", "Workstation (SMB Client)"),
            ("LanmanServer", "Server (File & Printer Sharing)"),
            ("FDResPub", "Function Discovery Resource Publication"),
            ("fdPHost", "Function Discovery Provider Host"),
        ];

        let mut error_count = 0usize;
        for (svc_name, desc) in services {
            let script = format!(
                "$s = Get-Service -Name '{}' -ErrorAction SilentlyContinue; \
                 if (-not $s) {{ 'NOT_FOUND' }} \
                 elseif ($s.StartType -eq 'Disabled') {{ 'DISABLED' }} \
                 else {{ Restart-Service -Name '{}' -Force -ErrorAction Stop; 'OK' }}",
                svc_name, svc_name
            );
            match shell::run_powershell(&script) {
                Ok(out) if out.success && out.stdout == "OK" => steps.push(StepResult {
                    label: format!("Restart {}", svc_name),
                    status: "success".to_string(),
                    detail: format!("{} — đã khởi động lại thành công.", desc),
                }),
                Ok(out) if out.stdout == "DISABLED" => steps.push(StepResult {
                    label: format!("Restart {}", svc_name),
                    status: "warning".to_string(),
                    detail: format!("{} đang bị Disabled trên máy này, đã bỏ qua.", desc),
                }),
                Ok(out) if out.stdout == "NOT_FOUND" => steps.push(StepResult {
                    label: format!("Restart {}", svc_name),
                    status: "skipped".to_string(),
                    detail: format!("Không tìm thấy dịch vụ {}.", svc_name),
                }),
                Ok(out) => {
                    error_count += 1;
                    steps.push(StepResult {
                        label: format!("Restart {}", svc_name),
                        status: "error".to_string(),
                        detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
                    });
                }
                Err(e) => {
                    error_count += 1;
                    steps.push(StepResult {
                        label: format!("Restart {}", svc_name),
                        status: "error".to_string(),
                        detail: e,
                    });
                }
            }
        }

        let ok = error_count == 0;
        let msg = if ok {
            "Đã restart toàn bộ nhóm dịch vụ chia sẻ mạng LAN.".to_string()
        } else {
            format!("Hoàn tất với {} dịch vụ gặp lỗi khi restart.", error_count)
        };

        Ok(finalize_result("restart_lan_services", ok, msg, steps, started, None))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ restart dịch vụ LAN: {}", e))?
}

fn ensure_service_running_step(name: &str, label: &str) -> (bool, StepResult) {
    let script = format!(
        "$svc = Get-Service -Name '{}' -ErrorAction SilentlyContinue; \
         if (-not $svc) {{ 'NOT_FOUND' }} \
         else {{ \
           $changed = @(); \
           if ($svc.StartType -ne 'Automatic') {{ \
             try {{ Set-Service -Name '{}' -StartupType Automatic -ErrorAction Stop; $changed += 'Automatic' }} catch {{}} \
           }}; \
           if ($svc.Status -ne 'Running') {{ \
             Start-Service -Name '{}' -ErrorAction Stop; $changed += 'Started' \
           }}; \
           $after = Get-Service -Name '{}'; \
           \"$($after.Status)|$($after.StartType)|$($changed -join ', ')\" \
         }}",
        name, name, name, name
    );
    match shell::run_powershell(&script) {
        Ok(out) if out.stdout == "NOT_FOUND" => (
            true,
            StepResult {
                label: label.to_string(),
                status: "skipped".to_string(),
                detail: format!("Không tìm thấy dịch vụ {}.", name),
            },
        ),
        Ok(out) if out.success => {
            let parts: Vec<&str> = out.stdout.splitn(3, '|').collect();
            let running = parts.first().copied().unwrap_or("") == "Running";
            let detail = if parts.len() == 3 {
                if parts[2].is_empty() {
                    format!("Trạng thái: {}, StartType: {} (ổn định).", parts[0], parts[1])
                } else {
                    format!("Trạng thái: {}, StartType: {} (đã xử lý: {}).", parts[0], parts[1], parts[2])
                }
            } else {
                out.stdout
            };
            (
                running,
                StepResult {
                    label: label.to_string(),
                    status: if running { "success" } else { "warning" }.to_string(),
                    detail,
                },
            )
        }
        Ok(out) => (
            false,
            StepResult {
                label: label.to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            },
        ),
        Err(e) => (
            false,
            StepResult {
                label: label.to_string(),
                status: "error".to_string(),
                detail: e,
            },
        ),
    }
}

fn backup_print_registry_step(backup_dir: &Path) -> (bool, StepResult) {
    if let Err(e) = fs::create_dir_all(backup_dir) {
        return (
            false,
            StepResult {
                label: "Tạo thư mục backup Registry".to_string(),
                status: "error".to_string(),
                detail: format!("Không thể tạo thư mục backup: {}", e),
            },
        );
    }
    let print_file = backup_dir.join("print.reg");
    let print_str = print_file.to_string_lossy().to_string();
    match shell::run_hidden(
        "reg.exe",
        &[
            "export",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
            &print_str,
            "/y",
        ],
    ) {
        Ok(out) if out.success => {
            let policy_file = backup_dir.join("printers_policy.reg");
            let policy_str = policy_file.to_string_lossy().to_string();
            let _ = shell::run_hidden(
                "reg.exe",
                &[
                    "export",
                    r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers",
                    &policy_str,
                    "/y",
                ],
            );
            (
                true,
                StepResult {
                    label: "Backup Registry máy in".to_string(),
                    status: "success".to_string(),
                    detail: format!("Đã lưu backup tại {}", print_str),
                },
            )
        }
        Ok(out) => (
            false,
            StepResult {
                label: "Backup Registry máy in".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            },
        ),
        Err(e) => (
            false,
            StepResult {
                label: "Backup Registry máy in".to_string(),
                status: "error".to_string(),
                detail: e,
            },
        ),
    }
}

fn apply_reg_dword_step(label: &str, key: &str, value_name: &str, data: &str) -> (bool, StepResult) {
    match shell::run_hidden(
        "reg.exe",
        &["add", key, "/v", value_name, "/t", "REG_DWORD", "/d", data, "/f"],
    ) {
        Ok(out) if out.success => (
            true,
            StepResult {
                label: label.to_string(),
                status: "success".to_string(),
                detail: format!("{}\\{} = {}", key, value_name, data),
            },
        ),
        Ok(out) => (
            false,
            StepResult {
                label: label.to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            },
        ),
        Err(e) => (
            false,
            StepResult {
                label: label.to_string(),
                status: "error".to_string(),
                detail: e,
            },
        ),
    }
}

fn run_spool_folder_fix(steps: &mut Vec<StepResult>) -> bool {
    let mut ok = true;
    let _ = shell::run_powershell("Stop-Service -Name Spooler -Force -ErrorAction SilentlyContinue");

    let spool_path = Path::new(SPOOL_DIR);
    if !spool_path.exists() {
        if let Err(e) = fs::create_dir_all(spool_path) {
            steps.push(StepResult {
                label: "Tạo lại thư mục Spool".to_string(),
                status: "error".to_string(),
                detail: format!("Không thể tạo {}: {}", SPOOL_DIR, e),
            });
            return false;
        }
        steps.push(StepResult {
            label: "Tạo lại thư mục Spool".to_string(),
            status: "success".to_string(),
            detail: format!("Đã tạo lại {}", SPOOL_DIR),
        });
    }

    // Grant SYSTEM & Administrators full control
    match shell::run_hidden(
        "icacls.exe",
        &[SPOOL_DIR, "/grant", "SYSTEM:(OI)(CI)F", "Administrators:(OI)(CI)F", "/T", "/C"],
    ) {
        Ok(out) if out.success => steps.push(StepResult {
            label: "Cấp quyền thư mục Spool (icacls)".to_string(),
            status: "success".to_string(),
            detail: "Đã đảm bảo quyền SYSTEM & Administrators cho thư mục Spool.".to_string(),
        }),
        Ok(out) => {
            steps.push(StepResult {
                label: "Cấp quyền thư mục Spool (icacls)".to_string(),
                status: "warning".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
        }
        Err(e) => {
            ok = false;
            steps.push(StepResult {
                label: "Cấp quyền thư mục Spool (icacls)".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    // Clear stuck print files
    let mut deleted = 0usize;
    if let Ok(entries) = fs::read_dir(spool_path) {
        for entry in entries.flatten() {
            if entry.path().is_file() && fs::remove_file(entry.path()).is_ok() {
                deleted += 1;
            }
        }
    }
    steps.push(StepResult {
        label: "Xóa file kẹt trong thư mục Spool".to_string(),
        status: "success".to_string(),
        detail: format!("Đã xóa {} file kẹt.", deleted),
    });

    let (svc_ok, svc_step) = ensure_service_running_step("Spooler", "Khởi động lại Print Spooler");
    ok &= svc_ok;
    steps.push(svc_step);
    ok
}

fn run_firewall_fix(steps: &mut Vec<StepResult>) -> bool {
    let (bfe_ok, bfe_step) = ensure_service_running_step("BFE", "Dịch vụ Base Filtering Engine (BFE)");
    steps.push(bfe_step);
    let (fw_ok, fw_step) = ensure_service_running_step("mpssvc", "Dịch vụ Windows Firewall (mpssvc)");
    steps.push(fw_step);

    let rule_ok = match shell::run_hidden(
        "netsh.exe",
        &["advfirewall", "firewall", "set", "rule", "group=File and Printer Sharing", "new", "enable=Yes"],
    ) {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Bật rule File and Printer Sharing".to_string(),
                status: "success".to_string(),
                detail: "Đã mở quy tắc tường lửa cho chia sẻ máy in LAN.".to_string(),
            });
            true
        }
        Ok(out) => {
            steps.push(StepResult {
                label: "Bật rule File and Printer Sharing".to_string(),
                status: "warning".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
            false
        }
        Err(e) => {
            steps.push(StepResult {
                label: "Bật rule File and Printer Sharing".to_string(),
                status: "error".to_string(),
                detail: e,
            });
            false
        }
    };

    bfe_ok && fw_ok && rule_ok
}

fn run_smb_fix(steps: &mut Vec<StepResult>) -> bool {
    let (reg_ok, reg_step) = apply_reg_dword_step(
        "Bật AllowInsecureGuestAuth (SMB Share)",
        r"HKLM\SYSTEM\CurrentControlSet\Services\LanmanWorkstation\Parameters",
        "AllowInsecureGuestAuth",
        "1",
    );
    steps.push(reg_step);

    let (ws_ok, ws_step) = ensure_service_running_step("LanmanWorkstation", "Dịch vụ Workstation (SMB)");
    steps.push(ws_step);
    let (srv_ok, srv_step) = ensure_service_running_step("LanmanServer", "Dịch vụ Server (File & Printer Sharing)");
    steps.push(srv_step);

    reg_ok && ws_ok && srv_ok
}

fn run_policy_fix(steps: &mut Vec<StepResult>) -> bool {
    let mut ok = true;
    let policies = [
        (
            "Gỡ chặn cài driver (RestrictDriverInstallationToAdministrators = 0)",
            r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
            "RestrictDriverInstallationToAdministrators",
            "0",
        ),
        (
            "Cho phép kết nối không cảnh báo (NoWarningNoElevationOnInstall = 1)",
            r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
            "NoWarningNoElevationOnInstall",
            "1",
        ),
        (
            "Cập nhật PointAndPrint (UpdatePromptSettings = 2)",
            r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
            "UpdatePromptSettings",
            "2",
        ),
    ];
    for (label, key, name, val) in policies {
        let (r_ok, r_step) = apply_reg_dword_step(label, key, name, val);
        ok &= r_ok;
        steps.push(r_step);
    }

    match shell::run_hidden("gpupdate.exe", &["/target:computer", "/force"]) {
        Ok(out) if out.success => steps.push(StepResult {
            label: "Cập nhật chính sách nhóm (gpupdate)".to_string(),
            status: "success".to_string(),
            detail: "Đã làm mới Group Policy cho máy tính.".to_string(),
        }),
        Ok(out) => steps.push(StepResult {
            label: "Cập nhật chính sách nhóm (gpupdate)".to_string(),
            status: "warning".to_string(),
            detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
        }),
        Err(e) => steps.push(StepResult {
            label: "Cập nhật chính sách nhóm (gpupdate)".to_string(),
            status: "warning".to_string(),
            detail: e,
        }),
    }
    ok
}

fn run_lan_registry_fixes(steps: &mut Vec<StepResult>) -> bool {
    let mut ok = true;
    let items = [
        (
            "Fix 0x0000011b (RpcAuthnLevelPrivacyEnabled = 0)",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
            "RpcAuthnLevelPrivacyEnabled",
            "0",
        ),
        (
            "Fix 0x00000709 (DnsOnWire = 1)",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Print",
            "DnsOnWire",
            "1",
        ),
        (
            "Hỗ trợ RPC Named Pipe Win11 22H2+ (RpcUseNamedPipeProtocol = 1)",
            r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\RPC",
            "RpcUseNamedPipeProtocol",
            "1",
        ),
        (
            "Fix 0x0000007c (RestrictDriverInstallationToAdministrators = 0)",
            r"HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint",
            "RestrictDriverInstallationToAdministrators",
            "0",
        ),
    ];
    for (label, key, name, val) in items {
        let (r_ok, r_step) = apply_reg_dword_step(label, key, name, val);
        ok &= r_ok;
        steps.push(r_step);
    }
    ok
}

fn flush_dns_and_restart_lan(steps: &mut Vec<StepResult>) -> bool {
    let mut ok = true;
    match shell::run_hidden("ipconfig.exe", &["/flushdns"]) {
        Ok(out) if out.success => steps.push(StepResult {
            label: "Xóa bộ nhớ đệm DNS".to_string(),
            status: "success".to_string(),
            detail: "Đã thực thi ipconfig /flushdns.".to_string(),
        }),
        Ok(out) => steps.push(StepResult {
            label: "Xóa bộ nhớ đệm DNS".to_string(),
            status: "warning".to_string(),
            detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
        }),
        Err(e) => {
            ok = false;
            steps.push(StepResult {
                label: "Xóa bộ nhớ đệm DNS".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    for (svc, desc) in [
        ("LanmanWorkstation", "Workstation (SMB Client)"),
        ("LanmanServer", "Server (File & Printer Sharing)"),
        ("FDResPub", "Function Discovery Resource Publication"),
        ("fdPHost", "Function Discovery Provider Host"),
    ] {
        let (s_ok, s_step) = ensure_service_running_step(svc, desc);
        ok &= s_ok;
        steps.push(s_step);
    }
    ok
}

/// 6. Targeted fix by Windows printer error code
#[tauri::command]
pub async fn fix_printer_error_code(code: String) -> Result<ActionResult, String> {
    if code == "clear_queue" {
        return reset_print_spooler().await;
    }

    tauri::async_runtime::spawn_blocking(move || {
        let started = Instant::now();
        let mut steps: Vec<StepResult> = Vec::new();
        let action_name = format!("fix_{}", code);

        if !shell::is_elevated() {
            steps.push(require_admin_step());
            return Ok(finalize_result(
                &action_name,
                false,
                "Thiếu quyền Administrator để thực hiện tác vụ sửa lỗi máy in.".to_string(),
                steps,
                started,
                None,
            ));
        }

        let stamp = Local::now().format("%Y%m%d_%H%M%S").to_string();
        let backup_dir = shell::backups_dir().join(format!("reg_{}_{}", code, stamp));
        let mut backup_path: Option<String> = None;

        let (ok, message) = match code.as_str() {
            "0x000006d9" => {
                let res = run_firewall_fix(&mut steps);
                (res, if res {
                    "Đã bật dịch vụ tường lửa & quy tắc File and Printer Sharing (fix 0x000006d9).".to_string()
                } else {
                    "Hoàn tất sửa lỗi 0x000006d9 với một số cảnh báo/lỗi.".to_string()
                })
            }
            "0x000003e3" => {
                let res = run_smb_fix(&mut steps);
                (res, if res {
                    "Đã cấu hình SMB Guest Auth và kiểm tra dịch vụ chia sẻ mạng (fix 0x000003e3).".to_string()
                } else {
                    "Hoàn tất sửa lỗi 0x000003e3 với một số cảnh báo/lỗi.".to_string()
                })
            }
            "0x00000012" => {
                let smb_ok = run_smb_fix(&mut steps);
                let opened = Command::new("control.exe")
                    .args(["/name", "Microsoft.CredentialManager"])
                    .spawn()
                    .is_ok();
                steps.push(StepResult {
                    label: "Mở Windows Credential Manager".to_string(),
                    status: if opened { "success" } else { "warning" }.to_string(),
                    detail: if opened {
                        "Đã mở Credential Manager — hãy xóa hoặc cập nhật thông tin đăng nhập máy chủ in cũ.".to_string()
                    } else {
                        "Không thể mở Credential Manager tự động.".to_string()
                    },
                });
                (smb_ok && opened, "Đã hỗ trợ sửa lỗi xác thực 0x00000012 và mở Credential Manager.".to_string())
            }
            "0x000003eb" => {
                let res = run_spool_folder_fix(&mut steps);
                (res, if res {
                    "Đã khôi phục, cấp quyền và dọn sạch thư mục Spool (fix 0x000003eb).".to_string()
                } else {
                    "Hoàn tất sửa thư mục Spool (0x000003eb) với một số cảnh báo/lỗi.".to_string()
                })
            }
            "0x00000771" => {
                let (b_ok, b_step) = backup_print_registry_step(&backup_dir);
                steps.push(b_step);
                backup_path = Some(backup_dir.to_string_lossy().to_string());
                if !b_ok {
                    (false, "Đã hủy sửa lỗi 0x00000771 vì backup Registry thất bại.".to_string())
                } else {
                    let r_ok = run_lan_registry_fixes(&mut steps);
                    let _ = shell::run_powershell("Restart-Service -Name Spooler -Force -ErrorAction SilentlyContinue");
                    steps.push(StepResult {
                        label: "Restart Print Spooler".to_string(),
                        status: "success".to_string(),
                        detail: "Đã khởi động lại Spooler để áp dụng Registry mới.".to_string(),
                    });
                    (r_ok, "Đã sao lưu Registry và áp dụng các khóa sửa lỗi 0x00000771.".to_string())
                }
            }
            "policy_prevent" => {
                let (b_ok, b_step) = backup_print_registry_step(&backup_dir);
                steps.push(b_step);
                backup_path = Some(backup_dir.to_string_lossy().to_string());
                if !b_ok {
                    (false, "Đã hủy vì không backup được Registry trước khi chỉnh Policy.".to_string())
                } else {
                    let p_ok = run_policy_fix(&mut steps);
                    let _ = shell::run_powershell("Restart-Service -Name Spooler -Force -ErrorAction SilentlyContinue");
                    (p_ok, "Đã gỡ chính sách chặn kết nối máy in (PointAndPrint) và làm mới Group Policy.".to_string())
                }
            }
            "comm_error" => {
                let s_ok = run_spool_folder_fix(&mut steps);
                let l_ok = flush_dns_and_restart_lan(&mut steps);
                (s_ok && l_ok, "Đã làm mới Spooler, DNS và nhóm dịch vụ chia sẻ mạng LAN.".to_string())
            }
            "cannot_connect" => {
                let (b_ok, b_step) = backup_print_registry_step(&backup_dir);
                steps.push(b_step);
                backup_path = Some(backup_dir.to_string_lossy().to_string());
                let fw_ok = run_firewall_fix(&mut steps);
                let reg_ok = if b_ok { run_lan_registry_fixes(&mut steps) } else { false };
                let lan_ok = flush_dns_and_restart_lan(&mut steps);
                let _ = shell::run_powershell("Restart-Service -Name Spooler -Force -ErrorAction SilentlyContinue");
                (fw_ok && reg_ok && lan_ok, "Đã kiểm tra tường lửa, Registry LAN và dịch vụ kết nối máy in.".to_string())
            }
            "all_in_one" => {
                let (b_ok, b_step) = backup_print_registry_step(&backup_dir);
                steps.push(b_step);
                backup_path = Some(backup_dir.to_string_lossy().to_string());
                let sp_ok = run_spool_folder_fix(&mut steps);
                let fw_ok = run_firewall_fix(&mut steps);
                let smb_ok = run_smb_fix(&mut steps);
                let reg_ok = if b_ok { run_lan_registry_fixes(&mut steps) } else { false };
                let pol_ok = if b_ok { run_policy_fix(&mut steps) } else { false };
                let lan_ok = flush_dns_and_restart_lan(&mut steps);
                let all_ok = b_ok && sp_ok && fw_ok && smb_ok && reg_ok && pol_ok && lan_ok;
                (all_ok, if all_ok {
                    "Đã hoàn tất All-In-One Fix cho toàn bộ lỗi máy in phổ biến.".to_string()
                } else {
                    "Đã chạy All-In-One Fix — xem chi tiết một số bước cảnh báo/lỗi ở danh sách bên dưới.".to_string()
                })
            }
            _ => (false, format!("Mã lỗi không được hỗ trợ: {}", code)),
        };

        Ok(finalize_result(&action_name, ok, message, steps, started, backup_path))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ sửa mã lỗi máy in: {}", e))?
}
