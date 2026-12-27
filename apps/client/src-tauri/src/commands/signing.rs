use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CertificateItem {
    pub subject_cn: String,
    pub issuer_cn: String,
    pub thumbprint: String,
    pub not_before: String,
    pub not_after: String,
    pub days_remaining: i64,
    pub status: String, // "valid" | "expiring_soon" | "expired"
    pub has_private_key: bool,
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
    logger::write_log(level, "signing", action_name, &message);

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
pub fn get_digital_certificates() -> Result<Vec<CertificateItem>, String> {
    let script = r#"
$now = Get-Date
$certs = Get-ChildItem -Path Cert:\CurrentUser\My -ErrorAction SilentlyContinue | Sort-Object NotAfter
$list = @($certs | ForEach-Object {
  $subj = if ($_.Subject -match 'CN=([^,]+)') { $matches[1].Trim() } else { $_.Subject }
  $iss = if ($_.Issuer -match 'CN=([^,]+)') { $matches[1].Trim() } else { $_.Issuer }
  $days = [math]::Floor(($_.NotAfter - $now).TotalDays)
  $status = if ($days -lt 0) { 'expired' } elseif ($days -le 30) { 'expiring_soon' } else { 'valid' }
  [PSCustomObject]@{
    subject_cn = [string]$subj
    issuer_cn = [string]$iss
    thumbprint = [string]$_.Thumbprint
    not_before = $_.NotBefore.ToString('dd/MM/yyyy')
    not_after = $_.NotAfter.ToString('dd/MM/yyyy')
    days_remaining = [int64]$days
    status = $status
    has_private_key = [bool]$_.HasPrivateKey
  }
})
$list | ConvertTo-Json -Compress
"#;

    let out = shell::run_powershell(script)?;
    if !out.success {
        return Err(if out.stderr.is_empty() {
            "Không thể đọc chứng thư số Windows.".to_string()
        } else {
            out.stderr
        });
    }

    let trimmed = out.stdout.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Ok(Vec::new());
    }

    if trimmed.starts_with('[') {
        serde_json::from_str::<Vec<CertificateItem>>(trimmed)
            .map_err(|e| format!("Lỗi đọc danh sách chứng thư số: {}", e))
    } else {
        serde_json::from_str::<CertificateItem>(trimmed)
            .map(|c| vec![c])
            .map_err(|e| format!("Lỗi đọc chứng thư số: {}", e))
    }
}

fn dir_size_bytes(path: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                total += dir_size_bytes(&p);
            } else if let Ok(meta) = entry.metadata() {
                total += meta.len();
            }
        }
    }
    total
}

fn clear_dir_contents(path: &Path) -> (u64, usize) {
    let mut freed = 0u64;
    let mut failed = 0usize;
    if !path.is_dir() {
        return (0, 0);
    }
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let sz = dir_size_bytes(&p);
                if fs::remove_dir_all(&p).is_ok() {
                    freed += sz;
                } else {
                    failed += 1;
                }
            } else if let Ok(meta) = entry.metadata() {
                let sz = meta.len();
                if fs::remove_file(&p).is_ok() {
                    freed += sz;
                } else {
                    failed += 1;
                }
            }
        }
    }
    (freed, failed)
}

fn collect_chromium_cache_dirs(base: &Path) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let default_profile = base.join("Default");
    if default_profile.is_dir() {
        for sub in ["Cache", "Code Cache", "GPUCache"] {
            let p = default_profile.join(sub);
            if p.is_dir() {
                dirs.push(p);
            }
        }
    }
    if let Ok(entries) = fs::read_dir(base) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("Profile ") {
                let profile_dir = entry.path();
                for sub in ["Cache", "Code Cache", "GPUCache"] {
                    let p = profile_dir.join(sub);
                    if p.is_dir() {
                        dirs.push(p);
                    }
                }
            }
        }
    }
    dirs
}

#[tauri::command]
pub fn clean_browser_cache(targets: Vec<String>) -> ActionResult {
    let started = Instant::now();
    let mut steps = Vec::new();
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let Some(local_base) = local_app_data else {
        return finalize_result(
            "clean_browser_cache",
            false,
            "Không tìm thấy biến môi trường LOCALAPPDATA.".to_string(),
            vec![StepResult {
                label: "Dọn cache trình duyệt".to_string(),
                status: "error".to_string(),
                detail: "LOCALAPPDATA không tồn tại.".to_string(),
            }],
            started,
        );
    };

    let mut total_freed = 0u64;

    for target in targets {
        match target.as_str() {
            "chrome" => {
                let base = local_base.join(r"Google\Chrome\User Data");
                let dirs = collect_chromium_cache_dirs(&base);
                if dirs.is_empty() {
                    steps.push(StepResult {
                        label: "Google Chrome".to_string(),
                        status: "skipped".to_string(),
                        detail: "Không tìm thấy thư mục cache Chrome.".to_string(),
                    });
                    continue;
                }
                let (mut freed, mut failed) = (0u64, 0usize);
                for d in dirs {
                    let (f, err) = clear_dir_contents(&d);
                    freed += f;
                    failed += err;
                }
                total_freed += freed;
                let mb = freed as f64 / (1024.0 * 1024.0);
                steps.push(StepResult {
                    label: "Google Chrome".to_string(),
                    status: if failed > 0 { "warning" } else { "success" }.to_string(),
                    detail: format!(
                        "Đã giải phóng {:.1} MB cache{}",
                        mb,
                        if failed > 0 {
                            format!(" ({} mục đang mở bởi trình duyệt)", failed)
                        } else {
                            String::new()
                        }
                    ),
                });
            }
            "edge" => {
                let base = local_base.join(r"Microsoft\Edge\User Data");
                let dirs = collect_chromium_cache_dirs(&base);
                if dirs.is_empty() {
                    steps.push(StepResult {
                        label: "Microsoft Edge".to_string(),
                        status: "skipped".to_string(),
                        detail: "Không tìm thấy thư mục cache Edge.".to_string(),
                    });
                    continue;
                }
                let (mut freed, mut failed) = (0u64, 0usize);
                for d in dirs {
                    let (f, err) = clear_dir_contents(&d);
                    freed += f;
                    failed += err;
                }
                total_freed += freed;
                let mb = freed as f64 / (1024.0 * 1024.0);
                steps.push(StepResult {
                    label: "Microsoft Edge".to_string(),
                    status: if failed > 0 { "warning" } else { "success" }.to_string(),
                    detail: format!(
                        "Đã giải phóng {:.1} MB cache{}",
                        mb,
                        if failed > 0 {
                            format!(" ({} mục đang mở bởi trình duyệt)", failed)
                        } else {
                            String::new()
                        }
                    ),
                });
            }
            "firefox" => {
                let ff_base = local_base.join(r"Mozilla\Firefox\Profiles");
                if !ff_base.is_dir() {
                    steps.push(StepResult {
                        label: "Mozilla Firefox".to_string(),
                        status: "skipped".to_string(),
                        detail: "Không tìm thấy thư mục cache Firefox.".to_string(),
                    });
                    continue;
                }
                let (mut freed, mut failed) = (0u64, 0usize);
                if let Ok(entries) = fs::read_dir(&ff_base) {
                    for entry in entries.flatten() {
                        let cache2 = entry.path().join("cache2");
                        if cache2.is_dir() {
                            let (f, err) = clear_dir_contents(&cache2);
                            freed += f;
                            failed += err;
                        }
                    }
                }
                total_freed += freed;
                let mb = freed as f64 / (1024.0 * 1024.0);
                steps.push(StepResult {
                    label: "Mozilla Firefox".to_string(),
                    status: if failed > 0 { "warning" } else { "success" }.to_string(),
                    detail: format!(
                        "Đã giải phóng {:.1} MB cache{}",
                        mb,
                        if failed > 0 {
                            format!(" ({} mục đang mở bởi trình duyệt)", failed)
                        } else {
                            String::new()
                        }
                    ),
                });
            }
            _ => {}
        }
    }

    let total_mb = total_freed as f64 / (1024.0 * 1024.0);
    finalize_result(
        "clean_browser_cache",
        true,
        format!("Đã dọn cache trình duyệt (giải phóng {:.1} MB, giữ nguyên mật khẩu & bookmark).", total_mb),
        steps,
        started,
    )
}

#[tauri::command]
pub fn reset_proxy_and_tls() -> ActionResult {
    let started = Instant::now();
    let mut steps = Vec::new();
    let mut all_ok = true;

    // 1. Reset WinHTTP proxy (requires admin)
    match shell::run_hidden("netsh.exe", &["winhttp", "reset", "proxy"]) {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Reset WinHTTP Proxy".to_string(),
                status: "success".to_string(),
                detail: if out.stdout.is_empty() {
                    "Đã đặt WinHTTP về kết nối trực tiếp.".to_string()
                } else {
                    out.stdout
                },
            });
        }
        Ok(out) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Reset WinHTTP Proxy".to_string(),
                status: "warning".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
        }
        Err(e) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Reset WinHTTP Proxy".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    // 2. Disable user manual proxy & enable TLS 1.2 + TLS 1.3 in Internet Settings
    let script = r#"
$path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
Set-ItemProperty -Path $path -Name ProxyEnable -Type DWord -Value 0 -ErrorAction Stop
# Enable TLS 1.2 (0x800) + TLS 1.3 (0x2000) while preserving existing TLS 1.0/1.1 if set
$cur = (Get-ItemProperty -Path $path -Name SecureProtocols -ErrorAction SilentlyContinue).SecureProtocols
if ($null -eq $cur) { $cur = 0 }
$next = ([int]$cur) -bor 0x800 -bor 0x2000
Set-ItemProperty -Path $path -Name SecureProtocols -Type DWord -Value $next -ErrorAction Stop
"ProxyEnable=0; SecureProtocols=0x$($next.ToString('X'))"
"#;

    match shell::run_powershell(script) {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Tắt Proxy thủ công & bật TLS 1.2 / 1.3".to_string(),
                status: "success".to_string(),
                detail: out.stdout,
            });
        }
        Ok(out) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Tắt Proxy thủ công & bật TLS 1.2 / 1.3".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
        }
        Err(e) => {
            all_ok = false;
            steps.push(StepResult {
                label: "Tắt Proxy thủ công & bật TLS 1.2 / 1.3".to_string(),
                status: "error".to_string(),
                detail: e,
            });
        }
    }

    finalize_result(
        "reset_proxy_and_tls",
        all_ok,
        if all_ok {
            "Đã reset Proxy và chuẩn hoá TLS 1.2 / 1.3 cho trình duyệt & web nội bộ.".to_string()
        } else {
            "Đã chạy reset Proxy/TLS nhưng có bước cần kiểm tra lại.".to_string()
        },
        steps,
        started,
    )
}

#[tauri::command]
pub fn open_cert_manager() -> Result<(), String> {
    Command::new("mmc.exe")
        .arg("certmgr.msc")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở Certificate Manager: {}", e))
}

#[tauri::command]
pub fn open_internet_options() -> Result<(), String> {
    Command::new("control.exe")
        .arg("inetcpl.cpl")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở Internet Options: {}", e))
}
