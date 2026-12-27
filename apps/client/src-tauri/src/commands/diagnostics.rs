use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthCheckItem {
    pub id: String,
    pub label: String,
    pub status: String, // "ok" | "warning" | "error"
    pub detail: String,
    pub fix_tab: Option<String>,
    pub fix_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskSmartItem {
    pub friendly_name: String,
    pub media_type: String,
    pub health_status: String,
    pub operational_status: String,
    pub size_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteToolItem {
    pub id: String,
    pub name: String,
    pub installed: bool,
    pub path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemoteSupportStatus {
    pub rdp_enabled: bool,
    pub tools: Vec<RemoteToolItem>,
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
    logger::write_log(level, "diagnostics", action_name, &message);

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
pub async fn get_quick_health_check() -> Result<Vec<HealthCheckItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$items = @()

# 1. Disk C: free space
$diskC = Get-PSDrive -Name C -ErrorAction SilentlyContinue
if ($diskC) {
  $freeGb = [math]::Round($diskC.Free / 1GB, 1)
  $status = if ($freeGb -lt 10) { 'error' } elseif ($freeGb -lt 25) { 'warning' } else { 'ok' }
  $items += [PSCustomObject]@{
    id = 'disk_c'
    label = 'Dung lượng trống ổ C:'
    status = $status
    detail = "Còn trống $freeGb GB"
    fix_tab = 'opt-cleanup'
    fix_label = 'Dọn dẹp'
  }
}

# 2. Print Spooler
$spooler = Get-Service -Name Spooler -ErrorAction SilentlyContinue
if ($spooler) {
  $ok = $spooler.Status -eq 'Running'
  $items += [PSCustomObject]@{
    id = 'spooler'
    label = 'Dịch vụ máy in (Spooler)'
    status = if ($ok) { 'ok' } else { 'error' }
    detail = "Trạng thái: $($spooler.Status) ($($spooler.StartType))"
    fix_tab = 'printer'
    fix_label = 'Sửa máy in'
  }
}

# 3. Audio service
$audio = Get-Service -Name Audiosrv -ErrorAction SilentlyContinue
if ($audio) {
  $ok = $audio.Status -eq 'Running'
  $items += [PSCustomObject]@{
    id = 'audio'
    label = 'Dịch vụ âm thanh (Audiosrv)'
    status = if ($ok) { 'ok' } else { 'error' }
    detail = "Trạng thái: $($audio.Status) ($($audio.StartType))"
    fix_tab = 'audio'
    fix_label = 'Sửa âm thanh'
  }
}

# 4. Network connectivity (ping 8.8.8.8)
$netOk = Test-Connection -ComputerName '8.8.8.8' -Count 1 -Quiet -ErrorAction SilentlyContinue
$items += [PSCustomObject]@{
  id = 'network'
  label = 'Kết nối Internet'
  status = if ($netOk) { 'ok' } else { 'warning' }
  detail = if ($netOk) { 'Thông mạng Internet (8.8.8.8 phản hồi)' } else { 'Không phản hồi 8.8.8.8 (có thể đang offline)' }
  fix_tab = 'network'
  fix_label = 'Sửa mạng'
}

# 5. Digital certificates expiry
$now = Get-Date
$certs = @(Get-ChildItem -Path Cert:\CurrentUser\My -ErrorAction SilentlyContinue)
$expired = @($certs | Where-Object { $_.NotAfter -lt $now }).Count
$expiring = @($certs | Where-Object { $_.NotAfter -ge $now -and ($_.NotAfter - $now).TotalDays -le 30 }).Count
if ($certs.Count -gt 0) {
  $cStatus = if ($expired -gt 0) { 'error' } elseif ($expiring -gt 0) { 'warning' } else { 'ok' }
  $cDetail = if ($expired -gt 0 -or $expiring -gt 0) { "$expired đã hết hạn · $expiring sắp hết hạn (≤30 ngày)" } else { "$($certs.Count) chứng thư còn hiệu lực" }
  $items += [PSCustomObject]@{
    id = 'certs'
    label = 'Chứng thư số cá nhân'
    status = $cStatus
    detail = $cDetail
    fix_tab = 'signing'
    fix_label = 'Kiểm tra ký số'
  }
}

# 6. Physical disk SMART summary
$pDisks = @(Get-PhysicalDisk -ErrorAction SilentlyContinue)
if ($pDisks.Count -gt 0) {
  $unhealthy = @($pDisks | Where-Object { $_.HealthStatus -ne 'Healthy' }).Count
  $items += [PSCustomObject]@{
    id = 'smart'
    label = 'Sức khỏe ổ cứng (SMART)'
    status = if ($unhealthy -gt 0) { 'error' } else { 'ok' }
    detail = if ($unhealthy -gt 0) { "$unhealthy ổ cứng cảnh báo lỗi" } else { "Tất cả $($pDisks.Count) ổ cứng Healthy" }
    fix_tab = 'health'
    fix_label = 'Xem chi tiết'
  }
}

$items | ConvertTo-Json -Depth 3 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success || out.stdout.trim().is_empty() {
            return Err("Không thể chạy kiểm tra sức khỏe hệ thống.".to_string());
        }
        let trimmed = out.stdout.trim();
        if trimmed.starts_with('[') {
            serde_json::from_str::<Vec<HealthCheckItem>>(trimmed)
                .map_err(|e| format!("Lỗi đọc kết quả health check: {}", e))
        } else {
            serde_json::from_str::<HealthCheckItem>(trimmed)
                .map(|item| vec![item])
                .map_err(|e| format!("Lỗi đọc kết quả health check: {}", e))
        }
    })
    .await
    .map_err(|e| format!("Lỗi luồng health check: {}", e))?
}

#[tauri::command]
pub fn sync_windows_time() -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "sync_windows_time",
            false,
            "Thiếu quyền Administrator để đồng bộ giờ hệ thống.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy chạy ứng dụng bằng quyền Administrator.".to_string(),
            }],
            started,
        );
    }

    let mut steps = Vec::new();
    let svc = shell::run_powershell(
        "Set-Service -Name w32time -StartupType Automatic -ErrorAction SilentlyContinue; Start-Service -Name w32time -ErrorAction SilentlyContinue; (Get-Service w32time).Status",
    );
    match svc {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Đảm bảo dịch vụ Windows Time (w32time)".to_string(),
                status: "success".to_string(),
                detail: format!("Trạng thái: {}", out.stdout.trim()),
            });
        }
        _ => {
            steps.push(StepResult {
                label: "Dịch vụ Windows Time (w32time)".to_string(),
                status: "warning".to_string(),
                detail: "Không thể khởi động lại dịch vụ tự động — thử đồng bộ trực tiếp.".to_string(),
            });
        }
    }

    match shell::run_hidden("w32tm.exe", &["/resync", "/force"]) {
        Ok(out) if out.success => {
            steps.push(StepResult {
                label: "Đồng bộ thời gian (w32tm /resync /force)".to_string(),
                status: "success".to_string(),
                detail: if out.stdout.is_empty() {
                    "Đã đồng bộ giờ Windows thành công.".to_string()
                } else {
                    out.stdout
                },
            });
            finalize_result(
                "sync_windows_time",
                true,
                "Đã đồng bộ ngày giờ Windows thành công.".to_string(),
                steps,
                started,
            )
        }
        Ok(out) => {
            steps.push(StepResult {
                label: "Đồng bộ thời gian (w32tm /resync /force)".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            });
            finalize_result(
                "sync_windows_time",
                false,
                "Không thể đồng bộ giờ (kiểm tra kết nối Internet / NTP server).".to_string(),
                steps,
                started,
            )
        }
        Err(e) => {
            steps.push(StepResult {
                label: "Đồng bộ thời gian".to_string(),
                status: "error".to_string(),
                detail: e,
            });
            finalize_result(
                "sync_windows_time",
                false,
                "Lỗi khi gọi w32tm.exe.".to_string(),
                steps,
                started,
            )
        }
    }
}

#[tauri::command]
pub fn get_disk_smart_status() -> Result<Vec<DiskSmartItem>, String> {
    let script = r#"
@(Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object {
  [PSCustomObject]@{
    friendly_name = [string]$_.FriendlyName
    media_type = [string]$_.MediaType
    health_status = [string]$_.HealthStatus
    operational_status = [string]$_.OperationalStatus
    size_gb = [math]::Round(($_.Size / 1GB), 1)
  }
}) | ConvertTo-Json -Compress
"#;

    let out = shell::run_powershell(script)?;
    if !out.success {
        return Err("Không thể đọc trạng thái SMART ổ cứng.".to_string());
    }
    let trimmed = out.stdout.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Ok(Vec::new());
    }
    if trimmed.starts_with('[') {
        serde_json::from_str::<Vec<DiskSmartItem>>(trimmed)
            .map_err(|e| format!("Lỗi đọc dữ liệu SMART: {}", e))
    } else {
        serde_json::from_str::<DiskSmartItem>(trimmed)
            .map(|item| vec![item])
            .map_err(|e| format!("Lỗi đọc dữ liệu SMART: {}", e))
    }
}

#[tauri::command]
pub fn reset_windows_update() -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "reset_windows_update",
            false,
            "Thiếu quyền Administrator.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Cần quyền Administrator để reset dịch vụ Windows Update.".to_string(),
            }],
            started,
        );
    }

    let script = r#"
Stop-Service -Name wuauserv,bits -Force -ErrorAction SilentlyContinue
$sd = 'C:\Windows\SoftwareDistribution'
$bak = "C:\Windows\SoftwareDistribution.bak_$(Get-Date -Format 'yyyyMMdd_HHmmss')"
if (Test-Path $sd) {
  Rename-Item -Path $sd -NewName (Split-Path $bak -Leaf) -ErrorAction SilentlyContinue
}
Start-Service -Name bits,wuauserv -ErrorAction SilentlyContinue
$wua = (Get-Service -Name wuauserv -ErrorAction SilentlyContinue).Status
"wuauserv=$wua"
"#;

    match shell::run_powershell(script) {
        Ok(out) if out.success => finalize_result(
            "reset_windows_update",
            true,
            "Đã reset cache & dịch vụ Windows Update (SoftwareDistribution).".to_string(),
            vec![StepResult {
                label: "Reset SoftwareDistribution & khởi động lại wuauserv/bits".to_string(),
                status: "success".to_string(),
                detail: out.stdout,
            }],
            started,
        ),
        Ok(out) => finalize_result(
            "reset_windows_update",
            false,
            "Reset Windows Update gặp lỗi.".to_string(),
            vec![StepResult {
                label: "Reset Windows Update".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            }],
            started,
        ),
        Err(e) => finalize_result(
            "reset_windows_update",
            false,
            format!("Lỗi thực thi: {}", e),
            vec![StepResult {
                label: "Reset Windows Update".to_string(),
                status: "error".to_string(),
                detail: e,
            }],
            started,
        ),
    }
}

#[tauri::command]
pub fn run_sfc_scan() -> Result<(), String> {
    Command::new("cmd.exe")
        .args(["/C", "start", "SFC Scan", "cmd.exe", "/K", "sfc /scannow"])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở SFC scan: {}", e))
}

#[tauri::command]
pub fn run_dism_restore() -> Result<(), String> {
    Command::new("cmd.exe")
        .args([
            "/C",
            "start",
            "DISM RestoreHealth",
            "cmd.exe",
            "/K",
            "DISM /Online /Cleanup-Image /RestoreHealth",
        ])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở DISM RestoreHealth: {}", e))
}

#[tauri::command]
pub fn get_remote_support_status() -> RemoteSupportStatus {
    let candidates: &[(&str, &str, &[&str])] = &[
        (
            "anydesk",
            "AnyDesk",
            &[
                r"C:\Program Files (x86)\AnyDesk\AnyDesk.exe",
                r"C:\Program Files\AnyDesk\AnyDesk.exe",
            ],
        ),
        (
            "ultraviewer",
            "UltraViewer",
            &[
                r"C:\Program Files (x86)\UltraViewer\UltraViewer_Desktop.exe",
                r"C:\Program Files\UltraViewer\UltraViewer_Desktop.exe",
            ],
        ),
        (
            "teamviewer",
            "TeamViewer",
            &[
                r"C:\Program Files\TeamViewer\TeamViewer.exe",
                r"C:\Program Files (x86)\TeamViewer\TeamViewer.exe",
            ],
        ),
    ];

    let mut tools: Vec<RemoteToolItem> = candidates
        .iter()
        .map(|(id, name, paths)| {
            let found = paths.iter().find(|p| Path::new(p).is_file());
            RemoteToolItem {
                id: (*id).to_string(),
                name: (*name).to_string(),
                installed: found.is_some(),
                path: found.map(|p| (*p).to_string()),
            }
        })
        .collect();

    tools.push(RemoteToolItem {
        id: "quick_assist".to_string(),
        name: "Quick Assist".to_string(),
        installed: true,
        path: None,
    });
    tools.push(RemoteToolItem {
        id: "mstsc".to_string(),
        name: "Remote Desktop (mstsc)".to_string(),
        installed: true,
        path: None,
    });

    let rdp_enabled = shell::run_powershell(
        "(Get-ItemProperty -Path 'HKLM:\\System\\CurrentControlSet\\Control\\Terminal Server' -Name fDenyTSConnections -ErrorAction SilentlyContinue).fDenyTSConnections",
    )
    .ok()
    .map(|o| o.stdout.trim() == "0")
    .unwrap_or(false);

    RemoteSupportStatus { rdp_enabled, tools }
}

#[tauri::command]
pub fn launch_remote_tool(tool_id: String) -> Result<(), String> {
    let status = get_remote_support_status();
    match tool_id.as_str() {
        "mstsc" => Command::new("mstsc.exe")
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Không thể mở Remote Desktop: {}", e)),
        "quick_assist" => Command::new("cmd.exe")
            .args(["/C", "start", "", "ms-quick-assist:"])
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Không thể mở Quick Assist: {}", e)),
        _ => {
            let item = status
                .tools
                .into_iter()
                .find(|t| t.id == tool_id)
                .ok_or_else(|| "Công cụ không hợp lệ.".to_string())?;
            let path = item
                .path
                .ok_or_else(|| format!("Chưa cài đặt {} trên máy này.", item.name))?;
            Command::new(path)
                .spawn()
                .map(|_| ())
                .map_err(|e| format!("Không thể mở {}: {}", item.name, e))
        }
    }
}

#[tauri::command]
pub fn set_rdp_enabled(enabled: bool) -> ActionResult {
    let started = Instant::now();
    if !shell::is_elevated() {
        return finalize_result(
            "set_rdp_enabled",
            false,
            "Thiếu quyền Administrator để bật/tắt Remote Desktop.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy chạy ứng dụng bằng quyền Administrator.".to_string(),
            }],
            started,
        );
    }

    let val = if enabled { 0 } else { 1 };
    let fw_flag = if enabled { "True" } else { "False" };
    let script = format!(
        "Set-ItemProperty -Path 'HKLM:\\System\\CurrentControlSet\\Control\\Terminal Server' -Name fDenyTSConnections -Value {} -ErrorAction Stop; \
         if ({}) {{ Enable-NetFirewallRule -DisplayGroup 'Remote Desktop' -ErrorAction SilentlyContinue }} else {{ Disable-NetFirewallRule -DisplayGroup 'Remote Desktop' -ErrorAction SilentlyContinue }}",
        val,
        if enabled { "$true" } else { "$false" }
    );
    let _ = fw_flag;

    match shell::run_powershell(&script) {
        Ok(out) if out.success => finalize_result(
            "set_rdp_enabled",
            true,
            if enabled {
                "Đã bật Remote Desktop (RDP) và mở Firewall."
            } else {
                "Đã tắt Remote Desktop (RDP) và đóng Firewall."
            }
            .to_string(),
            vec![StepResult {
                label: "Cập nhật fDenyTSConnections & Firewall".to_string(),
                status: "success".to_string(),
                detail: if enabled { "RDP đang bật" } else { "RDP đã tắt" }.to_string(),
            }],
            started,
        ),
        Ok(out) => finalize_result(
            "set_rdp_enabled",
            false,
            "Không thể cập nhật cấu hình RDP.".to_string(),
            vec![StepResult {
                label: "Cập nhật RDP".to_string(),
                status: "error".to_string(),
                detail: if out.stderr.is_empty() { out.stdout } else { out.stderr },
            }],
            started,
        ),
        Err(e) => finalize_result(
            "set_rdp_enabled",
            false,
            format!("Lỗi: {}", e),
            vec![StepResult {
                label: "Cập nhật RDP".to_string(),
                status: "error".to_string(),
                detail: e,
            }],
            started,
        ),
    }
}
