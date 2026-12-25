use serde::{Deserialize, Serialize};
use sysinfo::{Disks, Networks, System};

use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub total_gb: f64,
    pub used_gb: f64,
    pub available_gb: f64,
    pub used_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuInfo {
    pub name: String,
    pub adapter_ram_gb: Option<f64>,
    pub driver_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkAdapterInfo {
    pub name: String,
    pub description: Option<String>,
    pub ipv4: Option<String>,
    pub mac_address: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemInfoResponse {
    pub hostname: String,
    pub windows_version: String,
    pub windows_build: String,
    pub architecture: String,
    pub cpu_name: String,
    pub cpu_cores: usize,
    pub cpu_threads: usize,
    pub cpu_usage_percent: f32,
    pub ram_total_gb: f64,
    pub ram_used_gb: f64,
    pub ram_used_percent: f64,
    pub uptime_seconds: u64,
    pub gpus: Vec<GpuInfo>,
    pub disks: Vec<DiskInfo>,
    pub networks: Vec<NetworkAdapterInfo>,
    pub primary_ipv4: Option<String>,
    pub is_admin: bool,
    pub collected_at: String,
}

#[derive(Debug, Deserialize, Default)]
struct WmiOsInfo {
    caption: Option<String>,
    version: Option<String>,
    build_number: Option<String>,
    display_version: Option<String>,
    architecture: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WmiGpuItem {
    name: Option<String>,
    adapter_ram: Option<u64>,
    driver_version: Option<String>,
}

#[derive(Debug, Deserialize)]
struct WmiNetItem {
    name: Option<String>,
    description: Option<String>,
    mac: Option<String>,
    ipv4: Option<String>,
    status: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
struct WmiBundle {
    os: Option<WmiOsInfo>,
    gpus: Option<Vec<WmiGpuItem>>,
    networks: Option<Vec<WmiNetItem>>,
}

fn bytes_to_gb(bytes: u64) -> f64 {
    ((bytes as f64 / 1_073_741_824.0) * 100.0).round() / 100.0
}

fn query_wmi_bundle() -> Option<WmiBundle> {
    let script = r#"
$os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction SilentlyContinue
$cv = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction SilentlyContinue
$displayVer = if ($cv -and $cv.DisplayVersion) { $cv.DisplayVersion } elseif ($cv -and $cv.ReleaseId) { $cv.ReleaseId } else { '' }
$ubr = if ($cv -and $null -ne $cv.UBR) { ".$($cv.UBR)" } else { '' }
$osObj = [PSCustomObject]@{
  caption = if ($os) { $os.Caption } else { $null }
  version = if ($os) { $os.Version } else { $null }
  build_number = if ($os) { "$($os.BuildNumber)$ubr" } else { $null }
  display_version = if ($displayVer) { $displayVer } else { $null }
  architecture = if ($os) { $os.OSArchitecture } else { $null }
}

$gpus = @(Get-CimInstance -ClassName Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
  [PSCustomObject]@{
    name = $_.Name
    adapter_ram = if ($_.AdapterRAM -and $_.AdapterRAM -gt 0) { [uint64]$_.AdapterRAM } else { $null }
    driver_version = $_.DriverVersion
  }
})

$nets = @()
try {
  $adapters = Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -ne 'Not Present' }
  foreach ($a in $adapters) {
    $ipObj = Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
    $nets += [PSCustomObject]@{
      name = $a.Name
      description = $a.InterfaceDescription
      mac = $a.MacAddress
      ipv4 = if ($ipObj) { $ipObj.IPAddress } else { $null }
      status = [string]$a.Status
    }
  }
} catch {
  $cfgs = Get-CimInstance -ClassName Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = TRUE' -ErrorAction SilentlyContinue
  foreach ($c in $cfgs) {
    $ipv4 = ($c.IPAddress | Where-Object { $_ -match '^\d{1,3}(\.\d{1,3}){3}$' } | Select-Object -First 1)
    $nets += [PSCustomObject]@{
      name = $c.Description
      description = $c.Description
      mac = $c.MACAddress
      ipv4 = $ipv4
      status = 'Up'
    }
  }
}

[PSCustomObject]@{
  os = $osObj
  gpus = $gpus
  networks = $nets
} | ConvertTo-Json -Depth 4 -Compress
"#;

    let out = shell::run_powershell(script).ok()?;
    if !out.success || out.stdout.is_empty() {
        return None;
    }
    serde_json::from_str::<WmiBundle>(&out.stdout).ok()
}

#[tauri::command]
pub async fn get_system_info() -> Result<SystemInfoResponse, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut sys = System::new_all();
        sys.refresh_cpu_all();
        sys.refresh_memory();

        let hostname = System::host_name().unwrap_or_else(|| "Unknown".to_string());
        let fallback_os = System::long_os_version().unwrap_or_else(|| "Windows".to_string());
        let fallback_build = System::os_version().unwrap_or_default();

        let cpus = sys.cpus();
        let cpu_name = cpus
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Unknown CPU".to_string());
        let cpu_threads = cpus.len();
        let cpu_cores = sys.physical_core_count().unwrap_or(cpu_threads);
        let cpu_usage_percent = if cpu_threads > 0 {
            let sum: f32 = cpus.iter().map(|c| c.cpu_usage()).sum();
            ((sum / cpu_threads as f32) * 10.0).round() / 10.0
        } else {
            0.0
        };

        let ram_total_bytes = sys.total_memory();
        let ram_used_bytes = sys.used_memory();
        let ram_total_gb = bytes_to_gb(ram_total_bytes);
        let ram_used_gb = bytes_to_gb(ram_used_bytes);
        let ram_used_percent = if ram_total_bytes > 0 {
            ((ram_used_bytes as f64 / ram_total_bytes as f64) * 1000.0).round() / 10.0
        } else {
            0.0
        };

        let uptime_seconds = System::uptime();

        // Disks via sysinfo
        let disk_list = Disks::new_with_refreshed_list();
        let mut disks: Vec<DiskInfo> = disk_list
            .iter()
            .filter(|d| d.total_space() > 0)
            .map(|d| {
                let total = d.total_space();
                let avail = d.available_space();
                let used = total.saturating_sub(avail);
                let pct = if total > 0 {
                    ((used as f64 / total as f64) * 1000.0).round() / 10.0
                } else {
                    0.0
                };
                DiskInfo {
                    name: d.name().to_string_lossy().to_string(),
                    mount_point: d.mount_point().to_string_lossy().to_string(),
                    file_system: d.file_system().to_string_lossy().to_string(),
                    total_gb: bytes_to_gb(total),
                    used_gb: bytes_to_gb(used),
                    available_gb: bytes_to_gb(avail),
                    used_percent: pct,
                }
            })
            .collect();
        disks.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));

        // Supplement Windows Edition/Build, GPU, Network MAC+IPv4 via hidden PowerShell/WMI
        let wmi = query_wmi_bundle().unwrap_or_default();

        let (windows_version, windows_build, architecture) = if let Some(os) = wmi.os {
            let caption = os.caption.unwrap_or(fallback_os);
            let ver = match os.display_version {
                Some(dv) if !dv.is_empty() => format!("{} {}", caption.trim(), dv.trim()),
                _ => caption.trim().to_string(),
            };
            let build = os
                .build_number
                .or(os.version)
                .unwrap_or(fallback_build);
            let arch = os
                .architecture
                .unwrap_or_else(|| std::env::consts::ARCH.to_string());
            (ver, build, arch)
        } else {
            (
                fallback_os,
                fallback_build,
                std::env::consts::ARCH.to_string(),
            )
        };

        let gpus: Vec<GpuInfo> = wmi
            .gpus
            .unwrap_or_default()
            .into_iter()
            .filter_map(|g| {
                let name = g.name?.trim().to_string();
                if name.is_empty() {
                    return None;
                }
                Some(GpuInfo {
                    name,
                    adapter_ram_gb: g.adapter_ram.map(bytes_to_gb),
                    driver_version: g.driver_version,
                })
            })
            .collect();

        let mut networks: Vec<NetworkAdapterInfo> = wmi
            .networks
            .unwrap_or_default()
            .into_iter()
            .map(|n| NetworkAdapterInfo {
                name: n.name.unwrap_or_else(|| "Adapter".to_string()),
                description: n.description,
                ipv4: n.ipv4,
                mac_address: n.mac.unwrap_or_else(|| "N/A".to_string()),
                status: n.status.unwrap_or_else(|| "Unknown".to_string()),
            })
            .collect();

        // Fallback to sysinfo Networks if WMI returned nothing
        if networks.is_empty() {
            let sys_nets = Networks::new_with_refreshed_list();
            for (iface, data) in sys_nets.iter() {
                let mac = data.mac_address().to_string();
                let ipv4 = data
                    .ip_networks()
                    .iter()
                    .find(|ip| ip.addr.is_ipv4())
                    .map(|ip| ip.addr.to_string());
                if ipv4.is_some() || mac != "00:00:00:00:00:00" {
                    networks.push(NetworkAdapterInfo {
                        name: iface.clone(),
                        description: None,
                        ipv4: ipv4.clone(),
                        mac_address: mac,
                        status: if ipv4.is_some() { "Up" } else { "Disconnected" }.to_string(),
                    });
                }
            }
        }

        let primary_ipv4 = networks
            .iter()
            .find(|n| n.status.eq_ignore_ascii_case("Up") && n.ipv4.is_some())
            .and_then(|n| n.ipv4.clone())
            .or_else(|| networks.iter().find_map(|n| n.ipv4.clone()));

        let is_admin = shell::is_elevated();
        let collected_at = chrono::Utc::now().to_rfc3339();

        logger::write_log(
            "info",
            "system_info",
            "collect",
            &format!(
                "Hostname={}, OS={}, IP={}",
                hostname,
                windows_version,
                primary_ipv4.as_deref().unwrap_or("N/A")
            ),
        );

        Ok(SystemInfoResponse {
            hostname,
            windows_version,
            windows_build,
            architecture,
            cpu_name,
            cpu_cores,
            cpu_threads,
            cpu_usage_percent,
            ram_total_gb,
            ram_used_gb,
            ram_used_percent,
            uptime_seconds,
            gpus,
            disks,
            networks,
            primary_ipv4,
            is_admin,
            collected_at,
        })
    })
    .await
    .map_err(|e| format!("Lỗi luồng lấy thông tin hệ thống: {}", e))?
}
