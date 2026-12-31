use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveNetworkAdapter {
    pub name: String,
    pub interface_description: String,
    pub interface_index: u32,
    pub mac_address: String,
    pub link_speed: String,
    pub status: String,
    pub ipv4: Option<String>,
    pub subnet_prefix: Option<u32>,
    pub gateway: Option<String>,
    pub dns_servers: Vec<String>,
    pub dhcp_enabled: bool,
    pub connection_profile: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PingResult {
    pub target: String,
    pub ok: bool,
    pub sent: u32,
    pub received: u32,
    pub lost: u32,
    pub loss_percent: u32,
    pub min_ms: Option<u32>,
    pub avg_ms: Option<u32>,
    pub max_ms: Option<u32>,
    pub samples_ms: Vec<u32>,
    pub raw_output: String,
}

fn extract_json(raw: &str) -> &str {
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
    if let (Some(s), Some(e)) = (trimmed.find('['), trimmed.rfind(']')) {
        if e >= s {
            return &trimmed[s..=e];
        }
    }
    if let (Some(s), Some(e)) = (trimmed.find('{'), trimmed.rfind('}')) {
        if e >= s {
            return &trimmed[s..=e];
        }
    }
    trimmed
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

#[tauri::command]
pub async fn get_active_network_details() -> Result<Vec<ActiveNetworkAdapter>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$adapters = @(Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' } | Sort-Object ifIndex)
if ($adapters.Count -eq 0) { '[]'; exit 0 }

$results = @()
foreach ($a in $adapters) {
  $idx = [uint32]$a.ifIndex
  $ipCfg = Get-NetIPConfiguration -InterfaceIndex $idx -ErrorAction SilentlyContinue
  $ipv4Obj = $null
  $ipv4 = $null
  $prefix = $null
  if ($ipCfg -and $ipCfg.IPv4Address) {
    $ipv4Obj = $ipCfg.IPv4Address | Select-Object -First 1
    $ipv4 = [string]$ipv4Obj.IPAddress
    $prefix = [uint32]$ipv4Obj.PrefixLength
  }
  $gw = $null
  if ($ipCfg -and $ipCfg.IPv4DefaultGateway) {
    $gw = [string]($ipCfg.IPv4DefaultGateway | Select-Object -First 1).NextHop
  }
  $dnsArr = @()
  try {
    $dnsInfo = Get-DnsClientServerAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue
    if ($dnsInfo -and $dnsInfo.ServerAddresses) {
      $dnsArr = @($dnsInfo.ServerAddresses | ForEach-Object { [string]$_ })
    }
  } catch {}
  $dhcpEnabled = $false
  try {
    $ipIf = Get-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($ipIf) { $dhcpEnabled = ($ipIf.Dhcp -eq 'Enabled') }
  } catch {}
  $profile = $null
  if ($ipCfg -and $ipCfg.NetProfile -and $ipCfg.NetProfile.Name) {
    $profile = [string]$ipCfg.NetProfile.Name
  }

  $results += [PSCustomObject]@{
    name = [string]$a.Name
    interface_description = [string]$a.InterfaceDescription
    interface_index = $idx
    mac_address = if ($a.MacAddress) { [string]$a.MacAddress } else { 'N/A' }
    link_speed = if ($a.LinkSpeed) { [string]$a.LinkSpeed } else { 'N/A' }
    status = [string]$a.Status
    ipv4 = $ipv4
    subnet_prefix = $prefix
    gateway = $gw
    dns_servers = @($dnsArr)
    dhcp_enabled = [bool]$dhcpEnabled
    connection_profile = $profile
  }
}

if ($results.Count -eq 0) { '[]' }
elseif ($results.Count -eq 1) { '[' + ($results[0] | ConvertTo-Json -Depth 4 -Compress) + ']' }
else { $results | ConvertTo-Json -Depth 4 -Compress }
"#;

        let out = shell::run_powershell(script)?;
        let raw = extract_json(&out.stdout);
        if raw.is_empty() || raw == "null" {
            return Ok(Vec::new());
        }
        serde_json::from_str::<Vec<ActiveNetworkAdapter>>(raw)
            .map_err(|e| format!("Lỗi đọc thông tin mạng: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc thông tin mạng: {}", e))?
}

fn parse_ping_times(output: &str) -> Vec<u32> {
    let mut times = Vec::new();
    for line in output.lines() {
        let lower = line.to_lowercase();
        if let Some(pos) = lower.find("time<") {
            let rest = &lower[pos + 5..];
            if let Some(ms_end) = rest.find("ms") {
                if rest[..ms_end].trim().parse::<u32>().is_ok() {
                    times.push(1);
                }
            }
        } else if let Some(pos) = lower.find("time=") {
            let rest = &lower[pos + 5..];
            if let Some(ms_end) = rest.find("ms") {
                if let Ok(val) = rest[..ms_end].trim().parse::<u32>() {
                    times.push(val);
                }
            }
        }
    }
    times
}

#[tauri::command]
pub async fn ping_host(target: String, count: Option<u8>) -> Result<PingResult, String> {
    let host = target.trim().to_string();
    if host.is_empty() {
        return Err("Vui lòng nhập địa chỉ IP hoặc tên miền cần Ping.".to_string());
    }
    if !host
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '_'))
    {
        return Err("Địa chỉ Ping chứa ký tự không hợp lệ.".to_string());
    }
    let cnt = count.unwrap_or(4).clamp(1, 10);

    tauri::async_runtime::spawn_blocking(move || {
        let cnt_str = cnt.to_string();
        let out = shell::run_hidden("ping.exe", &["-n", &cnt_str, "-w", "1500", &host])?;
        let raw = if out.stdout.is_empty() {
            out.stderr.clone()
        } else {
            out.stdout.clone()
        };
        let samples = parse_ping_times(&raw);
        let received = samples.len() as u32;
        let sent = cnt as u32;
        let lost = sent.saturating_sub(received);
        let loss_percent = if sent > 0 {
            ((lost as f64 / sent as f64) * 100.0).round() as u32
        } else {
            100
        };
        let (min_ms, avg_ms, max_ms) = if samples.is_empty() {
            (None, None, None)
        } else {
            let min = *samples.iter().min().unwrap();
            let max = *samples.iter().max().unwrap();
            let sum: u32 = samples.iter().sum();
            let avg = (sum as f64 / samples.len() as f64).round() as u32;
            (Some(min), Some(avg), Some(max))
        };

        Ok(PingResult {
            target: host,
            ok: received > 0,
            sent,
            received,
            lost,
            loss_percent,
            min_ms,
            avg_ms,
            max_ms,
            samples_ms: samples,
            raw_output: raw,
        })
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ Ping: {}", e))?
}

#[tauri::command]
pub async fn set_adapter_dns(
    interface_index: u32,
    mode: String, // "dhcp" | "static"
    primary: Option<String>,
    secondary: Option<String>,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    if !shell::is_elevated() {
        return Ok(finalize_result(
            "set_adapter_dns",
            false,
            "Cần quyền Administrator để thay đổi DNS.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
        ));
    }

    let mut addrs: Vec<String> = Vec::new();
    if mode == "static" {
        if let Some(p) = primary.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            p.parse::<IpAddr>()
                .map_err(|_| format!("DNS chính không hợp lệ: {}", p))?;
            addrs.push(p.to_string());
        } else {
            return Err("Vui lòng nhập ít nhất địa chỉ DNS chính.".to_string());
        }
        if let Some(s) = secondary.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            s.parse::<IpAddr>()
                .map_err(|_| format!("DNS phụ không hợp lệ: {}", s))?;
            addrs.push(s.to_string());
        }
    } else if mode != "dhcp" {
        return Err("Chế độ DNS không hợp lệ.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = if mode == "dhcp" {
            format!(
                "Set-DnsClientServerAddress -InterfaceIndex {idx} -ResetServerAddresses -ErrorAction Stop",
                idx = interface_index
            )
        } else {
            let quoted = addrs
                .iter()
                .map(|a| format!("'{}'", a))
                .collect::<Vec<_>>()
                .join(",");
            format!(
                "Set-DnsClientServerAddress -InterfaceIndex {idx} -ServerAddresses @({addrs}) -ErrorAction Stop",
                idx = interface_index,
                addrs = quoted
            )
        };

        let out = shell::run_powershell(&script)?;
        if !out.success {
            let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
            steps.push(StepResult {
                label: "Áp dụng cấu hình DNS".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            return Ok(finalize_result(
                "set_adapter_dns",
                false,
                format!("Không thể đổi DNS: {}", err),
                steps,
                started,
            ));
        }

        let desc = if mode == "dhcp" {
            "Tự động (DHCP)".to_string()
        } else {
            addrs.join(", ")
        };
        steps.push(StepResult {
            label: format!("Đặt DNS → {}", desc),
            status: "success".to_string(),
            detail: format!("Đã cập nhật card mạng (InterfaceIndex={}).", interface_index),
        });

        let flush = shell::run_hidden("ipconfig.exe", &["/flushdns"]).ok();
        if let Some(f) = flush {
            steps.push(StepResult {
                label: "Làm mới DNS Cache (ipconfig /flushdns)".to_string(),
                status: if f.success { "success" } else { "warning" }.to_string(),
                detail: if f.stdout.is_empty() { "Hoàn tất.".to_string() } else { f.stdout },
            });
        }

        Ok(finalize_result(
            "set_adapter_dns",
            true,
            format!("Đã đổi DNS sang {} thành công!", desc),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đổi DNS: {}", e))?
}

#[tauri::command]
pub async fn optimize_network() -> Result<ActionResult, String> {
    let started = Instant::now();
    if !shell::is_elevated() {
        return Ok(finalize_result(
            "optimize_network",
            false,
            "Cần quyền Administrator để tối ưu hóa mạng.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let mut ok_count = 0usize;

        let cmds: &[(&str, &str, &[&str])] = &[
            (
                "Bật TCP Auto-Tuning (normal)",
                "netsh.exe",
                &["int", "tcp", "set", "global", "autotuninglevel=normal"],
            ),
            (
                "Bật Receive Side Scaling (RSS)",
                "netsh.exe",
                &["int", "tcp", "set", "global", "rss=enabled"],
            ),
            (
                "Xoá bộ nhớ đệm ARP",
                "netsh.exe",
                &["interface", "ip", "delete", "arpcache"],
            ),
            ("Xoá DNS Cache (flushdns)", "ipconfig.exe", &["/flushdns"]),
            ("Đăng ký lại DNS (registerdns)", "ipconfig.exe", &["/registerdns"]),
        ];

        for (label, prog, args) in cmds {
            match shell::run_hidden(prog, args) {
                Ok(out) if out.success => {
                    ok_count += 1;
                    steps.push(StepResult {
                        label: (*label).to_string(),
                        status: "success".to_string(),
                        detail: if out.stdout.is_empty() {
                            "Hoàn tất.".to_string()
                        } else {
                            out.stdout
                        },
                    });
                }
                Ok(out) => {
                    steps.push(StepResult {
                        label: (*label).to_string(),
                        status: "warning".to_string(),
                        detail: if out.stderr.is_empty() {
                            out.stdout
                        } else {
                            out.stderr
                        },
                    });
                }
                Err(e) => {
                    steps.push(StepResult {
                        label: (*label).to_string(),
                        status: "warning".to_string(),
                        detail: e,
                    });
                }
            }
        }

        // Disable power-saving sleep on active physical network adapters (non-destructive)
        let pwr_script = r#"
$ErrorActionPreference = 'Continue'
$nics = @(Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Up' })
foreach ($n in $nics) {
  Disable-NetAdapterPowerManagement -Name $n.Name -NoRestart -ErrorAction SilentlyContinue | Out-Null
}
$nics.Count
"#;
        if let Ok(out) = shell::run_powershell(pwr_script) {
            ok_count += 1;
            steps.push(StepResult {
                label: "Tắt chế độ ngủ tiết kiệm pin cho card mạng đang dùng".to_string(),
                status: if out.success { "success" } else { "warning" }.to_string(),
                detail: format!("Đã xử lý {} card mạng vật lý đang hoạt động.", out.stdout.trim()),
            });
        }

        let all_ok = ok_count > 0;
        Ok(finalize_result(
            "optimize_network",
            all_ok,
            format!(
                "Đã tối ưu hóa mạng ({}/{} bước thành công). Khuyên dùng thêm Ping để kiểm tra độ trễ mới.",
                ok_count,
                steps.len()
            ),
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tối ưu hóa mạng: {}", e))?
}
