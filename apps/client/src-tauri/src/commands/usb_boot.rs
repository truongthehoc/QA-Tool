use serde::{Deserialize, Serialize};
use std::time::Instant;
use tauri::{AppHandle, Emitter};

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

pub const USB_BOOT_PROGRESS_EVENT: &str = "usb-boot-progress";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsbDriveItem {
    pub disk_number: u32,
    pub friendly_name: String,
    pub size_gb: f64,
    pub partition_style: String,
    pub drive_letters: String,
    pub bus_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IsoInspectResult {
    pub path: String,
    pub file_name: String,
    pub size_gb: f64,
    pub has_efi_boot: bool,
    pub has_legacy_boot: bool,
    pub image_file: Option<String>, // "sources\\install.wim" | "sources\\install.esd"
    pub image_size_gb: f64,
    pub needs_wim_split: bool, // true if install.wim > 3.9 GB
    pub is_windows_iso: bool,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateBootUsbRequest {
    pub iso_path: String,
    pub disk_number: u32,
    pub scheme: String, // "uefi_fat32" | "uefi_ntfs" | "legacy_mbr" | "dual_boot"
    pub volume_label: Option<String>,
    pub bypass_win11_checks: bool,
    pub bypass_ms_account: bool,
    pub driver_backup_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsbIsoFileItem {
    pub name: String,
    pub path: String,
    pub size_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UsbBootProgressEvent {
    pub step: u8,
    pub total_steps: u8,
    pub percent: u8,
    pub label: String,
    pub status: String, // "running" | "success" | "error"
    pub detail: String,
}

fn emit_progress(app: &AppHandle, step: u8, total: u8, percent: u8, label: &str, status: &str, detail: &str) {
    let _ = app.emit(
        USB_BOOT_PROGRESS_EVENT,
        UsbBootProgressEvent {
            step,
            total_steps: total,
            percent,
            label: label.to_string(),
            status: status.to_string(),
            detail: detail.to_string(),
        },
    );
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
    logger::write_log(level, "usb_boot", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path: None,
    }
}

fn sanitize_label(raw: Option<String>) -> String {
    let cleaned: String = raw
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(11)
        .collect();
    if cleaned.is_empty() {
        "WIN_BOOT".to_string()
    } else {
        cleaned.to_uppercase()
    }
}

#[tauri::command]
pub async fn list_usb_drives() -> Result<Vec<UsbDriveItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$ErrorActionPreference = 'Continue'
$disks = @(Get-Disk -ErrorAction SilentlyContinue | Where-Object {
  $_.BusType -eq 'USB' -and -not $_.IsBoot -and -not $_.IsSystem -and $_.OperationalStatus -eq 'Online'
})

$items = @()
foreach ($d in $disks) {
  $letters = @(Get-Partition -DiskNumber $d.Number -ErrorAction SilentlyContinue |
    Where-Object { $_.DriveLetter } |
    ForEach-Object { "$($_.DriveLetter):" }) -join ', '
  $items += [PSCustomObject]@{
    disk_number = [uint32]$d.Number
    friendly_name = if ($d.FriendlyName) { [string]$d.FriendlyName } else { "USB Disk $($d.Number)" }
    size_gb = [math]::Round(([double]$d.Size) / 1GB, 1)
    partition_style = if ($d.PartitionStyle) { [string]$d.PartitionStyle } else { 'RAW' }
    drive_letters = $letters
    bus_type = [string]$d.BusType
  }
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
        serde_json::from_str::<Vec<UsbDriveItem>>(raw)
            .map_err(|e| format!("Lỗi đọc danh sách USB: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ quét USB: {}", e))?
}

#[tauri::command]
pub async fn inspect_iso_file(path: String) -> Result<IsoInspectResult, String> {
    let trimmed = path.trim().trim_matches('"').to_string();
    if trimmed.is_empty() {
        return Err("Vui lòng chọn hoặc kéo thả file .iso.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let script = r#"
$ErrorActionPreference = 'Continue'
$isoPath = $env:QA_ISO_PATH
if (-not (Test-Path -LiteralPath $isoPath -PathType Leaf)) {
  throw "Không tìm thấy file ISO: $isoPath"
}
if ([System.IO.Path]::GetExtension($isoPath) -ine '.iso') {
  throw 'Chỉ hỗ trợ file định dạng .iso.'
}

$file = Get-Item -LiteralPath $isoPath
$sizeGb = [math]::Round($file.Length / 1GB, 2)

$hasEfi = $false
$hasLegacy = $false
$imgName = $null
$imgSizeGb = 0
$needsSplit = $false
$isWin = $false
$warning = $null
$mounted = $null

try {
  $mounted = Mount-DiskImage -ImagePath $isoPath -Access ReadOnly -PassThru -ErrorAction Stop
  Start-Sleep -Milliseconds 400
  $vol = $mounted | Get-Volume -ErrorAction Stop
  if (-not $vol -or -not $vol.DriveLetter) {
    throw 'Không thể gắn (mount) file ISO để kiểm tra.'
  }
  $root = "$($vol.DriveLetter):\"
  $hasEfi = Test-Path (Join-Path $root 'efi\boot\bootx64.efi')
  $hasLegacy = Test-Path (Join-Path $root 'bootmgr')
  $wimPath = Join-Path $root 'sources\install.wim'
  $esdPath = Join-Path $root 'sources\install.esd'

  if (Test-Path $wimPath) {
    $imgName = 'sources\install.wim'
    $imgSizeGb = [math]::Round((Get-Item $wimPath).Length / 1GB, 2)
    $needsSplit = ((Get-Item $wimPath).Length -ge 4000000000)
    $isWin = $true
  } elseif (Test-Path $esdPath) {
    $imgName = 'sources\install.esd'
    $imgSizeGb = [math]::Round((Get-Item $esdPath).Length / 1GB, 2)
    $needsSplit = $false
    $isWin = $true
    if ((Get-Item $esdPath).Length -ge 4000000000) {
      $warning = 'File install.esd lớn hơn 4 GB — hãy chọn chuẩn UEFI (GPT · NTFS) hoặc Legacy (MBR · NTFS).'
    }
  } else {
    $warning = 'Không thấy sources\install.wim hoặc install.esd (có thể đây là ISO Linux / WinPE). Phase 1 hỗ trợ tốt nhất cho ISO cài Windows.'
  }
} finally {
  if ($mounted) {
    Dismount-DiskImage -ImagePath $isoPath -ErrorAction SilentlyContinue | Out-Null
  }
}

[PSCustomObject]@{
  path = $isoPath
  file_name = $file.Name
  size_gb = $sizeGb
  has_efi_boot = [bool]$hasEfi
  has_legacy_boot = [bool]$hasLegacy
  image_file = $imgName
  image_size_gb = $imgSizeGb
  needs_wim_split = [bool]$needsSplit
  is_windows_iso = [bool]$isWin
  warning = $warning
} | ConvertTo-Json -Compress
"#;

        let out = shell::run_powershell_with_env(script, &[("QA_ISO_PATH", &trimmed)])?;
        if out.stdout.trim().is_empty() {
            return Err(format!("Không thể kiểm tra file ISO: {}", out.stderr));
        }
        serde_json::from_str::<IsoInspectResult>(out.stdout.trim())
            .map_err(|e| format!("Lỗi đọc thông tin ISO: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ kiểm tra ISO: {}", e))?
}

fn build_unattend_xml(bypass_win11: bool, bypass_ms_account: bool) -> String {
    let mut xml = String::from(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<unattend xmlns=\"urn:schemas-microsoft-com:unattend\">\n",
    );

    if bypass_win11 {
        xml.push_str(
            "  <settings pass=\"windowsPE\">\n\
    <component name=\"Microsoft-Windows-Setup\" processorArchitecture=\"amd64\" publicKeyToken=\"31bf3856ad364e35\" language=\"neutral\" versionScope=\"nonSxS\">\n\
      <RunSynchronous>\n\
        <RunSynchronousCommand wcm:action=\"add\" xmlns:wcm=\"http://schemas.microsoft.com/WMIConfig/2002/State\">\n\
          <Order>1</Order>\n\
          <Path>reg add HKLM\\SYSTEM\\Setup\\LabConfig /v BypassTPMCheck /t REG_DWORD /d 1 /f</Path>\n\
        </RunSynchronousCommand>\n\
        <RunSynchronousCommand wcm:action=\"add\" xmlns:wcm=\"http://schemas.microsoft.com/WMIConfig/2002/State\">\n\
          <Order>2</Order>\n\
          <Path>reg add HKLM\\SYSTEM\\Setup\\LabConfig /v BypassSecureBootCheck /t REG_DWORD /d 1 /f</Path>\n\
        </RunSynchronousCommand>\n\
        <RunSynchronousCommand wcm:action=\"add\" xmlns:wcm=\"http://schemas.microsoft.com/WMIConfig/2002/State\">\n\
          <Order>3</Order>\n\
          <Path>reg add HKLM\\SYSTEM\\Setup\\LabConfig /v BypassRAMCheck /t REG_DWORD /d 1 /f</Path>\n\
        </RunSynchronousCommand>\n\
        <RunSynchronousCommand wcm:action=\"add\" xmlns:wcm=\"http://schemas.microsoft.com/WMIConfig/2002/State\">\n\
          <Order>4</Order>\n\
          <Path>reg add HKLM\\SYSTEM\\Setup\\LabConfig /v BypassCPUCheck /t REG_DWORD /d 1 /f</Path>\n\
        </RunSynchronousCommand>\n\
      </RunSynchronous>\n\
    </component>\n\
  </settings>\n",
        );
    }

    if bypass_ms_account {
        xml.push_str(
            "  <settings pass=\"oobeSystem\">\n\
    <component name=\"Microsoft-Windows-Shell-Setup\" processorArchitecture=\"amd64\" publicKeyToken=\"31bf3856ad364e35\" language=\"neutral\" versionScope=\"nonSxS\">\n\
      <OOBE>\n\
        <HideOnlineAccountScreens>true</HideOnlineAccountScreens>\n\
      </OOBE>\n\
    </component>\n\
  </settings>\n",
        );
    }

    xml.push_str("</unattend>\n");
    xml
}

#[tauri::command]
pub async fn create_windows_boot_usb(
    app: AppHandle,
    request: CreateBootUsbRequest,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let total_steps: u8 = 6;

    if !matches!(
        request.scheme.as_str(),
        "uefi_fat32" | "uefi_ntfs" | "legacy_mbr" | "dual_boot"
    ) {
        return Err("Chuẩn boot không hợp lệ.".to_string());
    }

    let iso_path = request.iso_path.trim().trim_matches('"').to_string();
    if iso_path.is_empty() {
        return Err("Vui lòng chọn file ISO Windows.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "create_windows_boot_usb",
            false,
            "Cần quyền Administrator để phân vùng và tạo USB Boot.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Hãy bấm nút 'Cấp quyền Admin' ở thanh trên cùng rồi thử lại.".to_string(),
            }],
            started,
        ));
    }

    let label = sanitize_label(request.volume_label);
    let scheme = request.scheme;
    let disk_number = request.disk_number;
    let bypass_win11 = request.bypass_win11_checks;
    let bypass_ms_account = request.bypass_ms_account;
    let driver_backup_path = request
        .driver_backup_path
        .map(|s| s.trim().trim_matches('"').to_string())
        .filter(|s| !s.is_empty());

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();

        // Step 1: Strictly verify target disk is USB and not boot/system
        emit_progress(&app, 1, total_steps, 10, "Xác minh USB & quyền hệ thống", "running", "");
        let verify_script = format!(
            r#"
$ErrorActionPreference = 'Stop'
$d = Get-Disk -Number {disk} -ErrorAction Stop
if ($d.BusType -ne 'USB' -or $d.IsBoot -or $d.IsSystem) {{
  throw "Ổ đĩa #{disk} không phải thiết bị USB an toàn (BusType=$($d.BusType)). Đã hủy để bảo vệ dữ liệu!"
}}
if (-not (Test-Path -LiteralPath $env:QA_ISO_PATH -PathType Leaf)) {{
  throw "Không tìm thấy file ISO: $($env:QA_ISO_PATH)"
}}
$isoSize = (Get-Item -LiteralPath $env:QA_ISO_PATH).Length
if ($d.Size -lt ($isoSize + 512MB)) {{
  throw "Dung lượng USB quá nhỏ so với file ISO ($([math]::Round($isoSize/1GB,2)) GB)."
}}
[PSCustomObject]@{{ name = [string]$d.FriendlyName; size_gb = [math]::Round($d.Size/1GB,1) }} | ConvertTo-Json -Compress
"#,
            disk = disk_number
        );
        let verify_out = shell::run_powershell_with_env(&verify_script, &[("QA_ISO_PATH", &iso_path)])?;
        if !verify_out.success {
            let err = if verify_out.stderr.is_empty() { verify_out.stdout } else { verify_out.stderr };
            emit_progress(&app, 1, total_steps, 10, "Xác minh USB thất bại", "error", &err);
            steps.push(StepResult {
                label: "Xác minh thiết bị USB an toàn".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            return Ok(finalize_result("create_windows_boot_usb", false, err, steps, started));
        }
        emit_progress(&app, 1, total_steps, 20, "Đã xác minh USB an toàn", "success", &verify_out.stdout);
        steps.push(StepResult {
            label: format!("Xác minh Disk #{} là USB an toàn", disk_number),
            status: "success".to_string(),
            detail: verify_out.stdout,
        });

        // Step 2: Partition & format via diskpart
        emit_progress(&app, 2, total_steps, 25, "Phân vùng & định dạng USB (diskpart)", "running", "");
        let is_dual = scheme == "dual_boot";
        let dp_script = if is_dual {
            format!(
                r#"
$ErrorActionPreference = 'Stop'
$dpFile = Join-Path $env:TEMP ("qa_diskpart_" + [guid]::NewGuid().ToString('N') + ".txt")
$scriptText = @"
select disk {disk}
clean
convert mbr
create partition primary size=1024
active
format fs=fat32 quick label="BOOT_EFI"
assign
create partition primary
format fs=ntfs quick label="{label}"
assign
exit
"@
Set-Content -Path $dpFile -Value $scriptText -Encoding ASCII
try {{
  $dpOut = (& diskpart.exe /s $dpFile 2>&1) -join "`n"
  if ($LASTEXITCODE -ne 0) {{ throw "diskpart lỗi ($LASTEXITCODE): $dpOut" }}
  Start-Sleep -Seconds 2
  $parts = @(Get-Partition -DiskNumber {disk} -ErrorAction Stop | Where-Object {{ $_.DriveLetter }} | Sort-Object PartitionNumber)
  if ($parts.Count -lt 2) {{
    throw "Không lấy đủ 2 phân vùng (FAT32 + NTFS) sau khi format Dual-Boot."
  }}
  "$($parts[0].DriveLetter)|$($parts[1].DriveLetter)"
}} finally {{
  Remove-Item -LiteralPath $dpFile -Force -ErrorAction SilentlyContinue
}}
"#,
                disk = disk_number,
                label = label
            )
        } else {
            let (convert_cmd, fs_cmd, active_cmd) = match scheme.as_str() {
                "uefi_fat32" => ("convert gpt", "format fs=fat32 quick", ""),
                "uefi_ntfs" => ("convert gpt", "format fs=ntfs quick", ""),
                _ => ("convert mbr", "format fs=ntfs quick", "active\n"),
            };

            format!(
                r#"
$ErrorActionPreference = 'Stop'
$dpFile = Join-Path $env:TEMP ("qa_diskpart_" + [guid]::NewGuid().ToString('N') + ".txt")
$scriptText = @"
select disk {disk}
clean
{convert}
create partition primary
{active}{fs} label="{label}"
assign
exit
"@
Set-Content -Path $dpFile -Value $scriptText -Encoding ASCII
try {{
  $dpOut = (& diskpart.exe /s $dpFile 2>&1) -join "`n"
  if ($LASTEXITCODE -ne 0) {{ throw "diskpart lỗi ($LASTEXITCODE): $dpOut" }}
  Start-Sleep -Seconds 2
  $part = Get-Partition -DiskNumber {disk} -ErrorAction Stop | Where-Object {{ $_.DriveLetter }} | Select-Object -First 1
  if (-not $part -or -not $part.DriveLetter) {{
    throw "Không lấy được ký tự ổ đĩa sau khi format USB."
  }}
  "$($part.DriveLetter)"
}} finally {{
  Remove-Item -LiteralPath $dpFile -Force -ErrorAction SilentlyContinue
}}
"#,
                disk = disk_number,
                convert = convert_cmd,
                active = active_cmd,
                fs = fs_cmd,
                label = label
            )
        };

        let dp_out = shell::run_powershell(&dp_script)?;
        let dp_val = dp_out.stdout.trim().to_string();
        let (boot_letter, data_letter) = if is_dual {
            let mut sp = dp_val.split('|');
            let b = sp.next().unwrap_or("").trim().to_string();
            let d = sp.next().unwrap_or("").trim().to_string();
            if !dp_out.success || b.len() != 1 || d.len() != 1 {
                let err = if dp_out.stderr.is_empty() { dp_out.stdout } else { dp_out.stderr };
                emit_progress(&app, 2, total_steps, 30, "Lỗi phân vùng Dual-Boot", "error", &err);
                steps.push(StepResult {
                    label: "Phân vùng Dual-Boot (FAT32 + NTFS)".to_string(),
                    status: "error".to_string(),
                    detail: err.clone(),
                });
                return Ok(finalize_result("create_windows_boot_usb", false, err, steps, started));
            }
            (b, d)
        } else {
            if !dp_out.success || dp_val.len() != 1 {
                let err = if dp_out.stderr.is_empty() { dp_out.stdout } else { dp_out.stderr };
                emit_progress(&app, 2, total_steps, 30, "Lỗi phân vùng USB", "error", &err);
                steps.push(StepResult {
                    label: "Phân vùng & format USB".to_string(),
                    status: "error".to_string(),
                    detail: err.clone(),
                });
                return Ok(finalize_result("create_windows_boot_usb", false, err, steps, started));
            }
            (dp_val.clone(), dp_val)
        };

        let boot_root = format!("{}:\\", boot_letter);
        let data_root = format!("{}:\\", data_letter);
        let part_label = if is_dual {
            format!("{} (FAT32 Boot) + {} (NTFS Data)", boot_root, data_root)
        } else {
            format!("{} ({})", boot_root, scheme)
        };
        emit_progress(&app, 2, total_steps, 40, "Đã định dạng USB xong", "success", &part_label);
        steps.push(StepResult {
            label: format!("Phân vùng & format {}", part_label),
            status: "success".to_string(),
            detail: format!("Nhãn ổ dữ liệu: {}", label),
        });

        // Step 3: Mount ISO & copy files
        emit_progress(&app, 3, total_steps, 50, "Đang sao chép bộ cài Windows sang USB (có thể mất 3–10 phút)", "running", "");
        let is_fat32 = scheme == "uefi_fat32";
        let copy_script = format!(
            r#"
$ErrorActionPreference = 'Stop'
$isoPath = $env:QA_ISO_PATH
$bootRoot = '{boot_root}'
$dataRoot = '{data_root}'
$isFat32 = ${is_fat32}
$isDual = ${is_dual}
$mounted = $null
$didSplit = $false
try {{
  $mounted = Mount-DiskImage -ImagePath $isoPath -Access ReadOnly -PassThru -ErrorAction Stop
  Start-Sleep -Milliseconds 500
  $vol = $mounted | Get-Volume -ErrorAction Stop
  $isoRoot = "$($vol.DriveLetter):\"
  $wimPath = Join-Path $isoRoot 'sources\install.wim'

  if ($isDual) {{
    # Partition 1 (FAT32): boot files + WinPE (boot.wim), excluding large install.wim/install.esd
    & robocopy.exe $isoRoot $bootRoot /E /XF 'install.wim' 'install.esd' /R:2 /W:2 /NP /NFL /NDL | Out-Null
    if ($LASTEXITCODE -ge 8) {{ throw "robocopy (FAT32 boot) lỗi mã $LASTEXITCODE" }}
    # Partition 2 (NTFS): full Windows installation source (>4GB supported natively)
    & robocopy.exe $isoRoot $dataRoot /E /R:2 /W:2 /NP /NFL /NDL | Out-Null
    if ($LASTEXITCODE -ge 8) {{ throw "robocopy (NTFS data) lỗi mã $LASTEXITCODE" }}
    $bootsect = Join-Path $isoRoot 'boot\bootsect.exe'
    if (Test-Path $bootsect) {{
      & $bootsect /nt60 ("{boot_letter}:") /force /mbr | Out-Null
    }}
    'DUAL_OK'
  }} else {{
    $needSplit = $isFat32 -and (Test-Path $wimPath) -and ((Get-Item $wimPath).Length -ge 4000000000)
    if ($needSplit) {{
      & robocopy.exe $isoRoot $dataRoot /E /XF 'install.wim' /R:2 /W:2 /NP /NFL /NDL | Out-Null
      if ($LASTEXITCODE -ge 8) {{ throw "robocopy lỗi với mã $LASTEXITCODE" }}
      $destSwm = Join-Path $dataRoot 'sources\install.swm'
      & dism.exe /Split-Image /ImageFile:$wimPath /SWMFile:$destSwm /FileSize:3800 | Out-Null
      if ($LASTEXITCODE -ne 0) {{ throw "dism /Split-Image lỗi với mã $LASTEXITCODE" }}
      $didSplit = $true
    }} else {{
      & robocopy.exe $isoRoot $dataRoot /E /R:2 /W:2 /NP /NFL /NDL | Out-Null
      if ($LASTEXITCODE -ge 8) {{ throw "robocopy lỗi với mã $LASTEXITCODE" }}
    }}

    if ('{scheme}' -eq 'legacy_mbr') {{
      $bootsect = Join-Path $isoRoot 'boot\bootsect.exe'
      if (Test-Path $bootsect) {{
        & $bootsect /nt60 ("{boot_letter}:") /force /mbr | Out-Null
      }}
    }}
    if ($didSplit) {{ 'SPLIT_OK' }} else {{ 'COPY_OK' }}
  }}
}} finally {{
  if ($mounted) {{
    Dismount-DiskImage -ImagePath $isoPath -ErrorAction SilentlyContinue | Out-Null
  }}
}}
"#,
            boot_root = boot_root,
            data_root = data_root,
            boot_letter = boot_letter,
            is_fat32 = if is_fat32 { "true" } else { "false" },
            is_dual = if is_dual { "true" } else { "false" },
            scheme = scheme
        );

        let copy_out = shell::run_powershell_with_env(&copy_script, &[("QA_ISO_PATH", &iso_path)])?;
        if !copy_out.success {
            let err = if copy_out.stderr.is_empty() { copy_out.stdout } else { copy_out.stderr };
            emit_progress(&app, 3, total_steps, 65, "Lỗi sao chép file ISO", "error", &err);
            steps.push(StepResult {
                label: "Sao chép file Windows sang USB".to_string(),
                status: "error".to_string(),
                detail: err.clone(),
            });
            return Ok(finalize_result("create_windows_boot_usb", false, err, steps, started));
        }

        let copy_note = if copy_out.stdout.contains("DUAL_OK") {
            "Đã tạo Dual-Boot UEFI (FAT32) + Legacy (MBR/bootsect) và giữ nguyên install.wim trên phân vùng NTFS."
        } else if copy_out.stdout.contains("SPLIT_OK") {
            "Đã tự tách install.wim thành install.swm (≤ 3.8 GB) cho chuẩn FAT32 UEFI."
        } else {
            "Đã sao chép toàn bộ file cài đặt sang USB."
        };
        emit_progress(&app, 3, total_steps, 78, "Đã sao chép bộ cài xong", "success", copy_note);
        steps.push(StepResult {
            label: "Sao chép bộ cài Windows & ghi bootsector".to_string(),
            status: "success".to_string(),
            detail: copy_note.to_string(),
        });

        // Step 4: Optional autounattend.xml
        if bypass_win11 || bypass_ms_account {
            emit_progress(&app, 4, total_steps, 85, "Đang ghi cấu hình Bypass Windows 11", "running", "");
            let xml = build_unattend_xml(bypass_win11, bypass_ms_account);
            let target_xml = format!("{}autounattend.xml", boot_root);
            let write_res = std::fs::write(&target_xml, xml.as_bytes());
            if is_dual {
                let _ = std::fs::write(format!("{}autounattend.xml", data_root), xml.as_bytes());
            }
            match write_res {
                Ok(_) => {
                    steps.push(StepResult {
                        label: "Tạo file autounattend.xml".to_string(),
                        status: "success".to_string(),
                        detail: "Đã bật tùy chọn bỏ qua kiểm tra Win 11 / tài khoản Microsoft."
                            .to_string(),
                    });
                }
                Err(e) => {
                    steps.push(StepResult {
                        label: "Tạo file autounattend.xml".to_string(),
                        status: "warning".to_string(),
                        detail: format!("Không thể ghi file autounattend.xml: {}", e),
                    });
                }
            }
        } else {
            steps.push(StepResult {
                label: "Cấu hình autounattend.xml".to_string(),
                status: "success".to_string(),
                detail: "Giữ nguyên bộ cài Windows gốc.".to_string(),
            });
        }

        // Step 5: Optional Driver Backup injection into QA_Drivers\
        if let Some(drv_src) = driver_backup_path {
            emit_progress(&app, 5, total_steps, 92, "Đang chèn thư mục DriverBackup vào USB", "running", &drv_src);
            let drv_dest = format!("{}QA_Drivers", data_root);
            let drv_script = r#"
$ErrorActionPreference = 'Stop'
$src = $env:QA_DRV_SRC
$dest = $env:QA_DRV_DEST
if (-not (Test-Path -LiteralPath $src -PathType Container)) {
  throw "Không tìm thấy thư mục driver: $src"
}
New-Item -Path $dest -ItemType Directory -Force | Out-Null
& robocopy.exe $src $dest /E /R:2 /W:2 /NP /NFL /NDL | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Sao chép driver lỗi mã $LASTEXITCODE" }

$bat = @"
@echo off
chcp 65001 >nul
echo =================================================
echo   QA AIO Tool - Cai dat Driver da sao luu (1-Click)
echo =================================================
pnputil.exe /add-driver "%~dp0*.inf" /subdirs /install
pnputil.exe /scan-devices
echo.
echo Hoan tat! Vui long khoi dong lai may neu can.
pause
"@
Set-Content -Path (Join-Path $dest 'CAI_DRIVER_SAU_KHI_CAI_WIN.bat') -Value $bat -Encoding ASCII
'DRV_OK'
"#;
            let drv_out = shell::run_powershell_with_env(
                drv_script,
                &[("QA_DRV_SRC", &drv_src), ("QA_DRV_DEST", &drv_dest)],
            )?;
            if drv_out.success {
                steps.push(StepResult {
                    label: "Chèn thư mục DriverBackup vào USB".to_string(),
                    status: "success".to_string(),
                    detail: format!("Đã lưu tại {} kèm script CAI_DRIVER_SAU_KHI_CAI_WIN.bat.", drv_dest),
                });
            } else {
                steps.push(StepResult {
                    label: "Chèn thư mục DriverBackup vào USB".to_string(),
                    status: "warning".to_string(),
                    detail: if drv_out.stderr.is_empty() { drv_out.stdout } else { drv_out.stderr },
                });
            }
        } else {
            steps.push(StepResult {
                label: "Chèn thư mục Driver".to_string(),
                status: "success".to_string(),
                detail: "Không chọn kèm thư mục driver.".to_string(),
            });
        }

        // Step 6: Done
        let done_msg = format!(
            "Đã tạo USB Boot thành công trên {}! Khởi động lại máy và bấm Boot Menu (F12/F2/F8/Del) để cài Windows.",
            part_label
        );
        emit_progress(&app, 6, total_steps, 100, "Hoàn tất tạo USB Boot!", "success", &done_msg);
        steps.push(StepResult {
            label: "Hoàn tất & tháo ISO an toàn".to_string(),
            status: "success".to_string(),
            detail: done_msg.clone(),
        });

        Ok(finalize_result("create_windows_boot_usb", true, done_msg, steps, started))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ tạo USB Boot: {}", e))?
}

#[tauri::command]
pub async fn list_usb_iso_files(drive_letter: String) -> Result<Vec<UsbIsoFileItem>, String> {
    let letter = drive_letter
        .trim()
        .trim_end_matches('\\')
        .trim_end_matches(':')
        .chars()
        .next()
        .map(|c| c.to_ascii_uppercase().to_string())
        .ok_or_else(|| "Ký tự ổ đĩa USB không hợp lệ.".to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        let root = format!("{}:\\", letter);
        let script = r#"
$ErrorActionPreference = 'Continue'
$root = $env:QA_USB_ROOT
if (-not (Test-Path -LiteralPath $root)) { '[]'; exit 0 }
$isos = @(Get-ChildItem -LiteralPath $root -Filter '*.iso' -File -ErrorAction SilentlyContinue | Sort-Object Name)
$items = @()
foreach ($f in $isos) {
  $items += [PSCustomObject]@{
    name = [string]$f.Name
    path = [string]$f.FullName
    size_gb = [math]::Round($f.Length / 1GB, 2)
  }
}
if ($items.Count -eq 0) { '[]' }
elseif ($items.Count -eq 1) { '[' + ($items[0] | ConvertTo-Json -Compress) + ']' }
else { $items | ConvertTo-Json -Compress }
"#;
        let out = shell::run_powershell_with_env(script, &[("QA_USB_ROOT", &root)])?;
        let raw = out.stdout.trim();
        if raw.is_empty() || raw == "null" {
            return Ok(Vec::new());
        }
        serde_json::from_str::<Vec<UsbIsoFileItem>>(raw)
            .map_err(|e| format!("Lỗi đọc danh sách file ISO trên USB: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc ISO trên USB: {}", e))?
}

#[tauri::command]
pub async fn copy_iso_to_usb(iso_path: String, drive_letter: String) -> Result<ActionResult, String> {
    let started = Instant::now();
    let iso = iso_path.trim().trim_matches('"').to_string();
    let letter = drive_letter
        .trim()
        .trim_end_matches('\\')
        .trim_end_matches(':')
        .chars()
        .next()
        .map(|c| c.to_ascii_uppercase().to_string())
        .ok_or_else(|| "Ký tự ổ đĩa USB không hợp lệ.".to_string())?;

    if iso.is_empty() {
        return Err("Vui lòng chọn hoặc kéo thả file .iso cần chép.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let dest_root = format!("{}:\\", letter);
        let script = r#"
$ErrorActionPreference = 'Stop'
$src = $env:QA_ISO_SRC
$destRoot = $env:QA_USB_ROOT
$letter = $env:QA_USB_LETTER
if (-not (Test-Path -LiteralPath $src -PathType Leaf)) {
  throw "Không tìm thấy file ISO: $src"
}
if ([System.IO.Path]::GetExtension($src) -ine '.iso') {
  throw 'Chỉ hỗ trợ sao chép file .iso.'
}
$part = Get-Partition -DriveLetter $letter -ErrorAction Stop
$disk = Get-Disk -Number $part.DiskNumber -ErrorAction Stop
if ($disk.BusType -ne 'USB') {
  throw "Ổ $destRoot không phải thiết bị USB!"
}
$file = Get-Item -LiteralPath $src
$destFile = Join-Path $destRoot $file.Name
& robocopy.exe $file.DirectoryName $destRoot $file.Name /R:2 /W:2 /NP /NFL /NDL | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Sao chép ISO thất bại (mã $LASTEXITCODE)" }
[PSCustomObject]@{ name = $file.Name; dest = $destFile; size_gb = [math]::Round($file.Length / 1GB, 2) } | ConvertTo-Json -Compress
"#;
        let out = shell::run_powershell_with_env(
            script,
            &[
                ("QA_ISO_SRC", &iso),
                ("QA_USB_ROOT", &dest_root),
                ("QA_USB_LETTER", &letter),
            ],
        )?;
        if !out.success {
            let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
            return Ok(finalize_result(
                "copy_iso_to_usb",
                false,
                err.clone(),
                vec![StepResult {
                    label: "Sao chép ISO sang USB Multiboot".to_string(),
                    status: "error".to_string(),
                    detail: err,
                }],
                started,
            ));
        }

        let msg = format!("Đã chép file ISO sang USB {} thành công!", dest_root);
        Ok(finalize_result(
            "copy_iso_to_usb",
            true,
            msg,
            vec![StepResult {
                label: "Sao chép ISO sang USB (robocopy)".to_string(),
                status: "success".to_string(),
                detail: out.stdout,
            }],
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ chép ISO sang USB: {}", e))?
}

#[tauri::command]
pub fn launch_ventoy_tool(exe_path: Option<String>) -> Result<(), String> {
    let target = exe_path
        .map(|s| s.trim().trim_matches('"').to_string())
        .filter(|s| !s.is_empty());

    let res = match target {
        Some(path) => {
            if !std::path::Path::new(&path).exists() {
                return Err(format!("Không tìm thấy file: {}", path));
            }
            std::process::Command::new(&path).spawn()
        }
        None => std::process::Command::new("explorer.exe")
            .arg("https://github.com/ventoy/Ventoy/releases/latest")
            .spawn(),
    };

    res.map(|_| ())
        .map_err(|e| format!("Không thể mở Ventoy: {}", e))
}

// =========================================================================
// Microsoft Official Windows ISO Downloader (Fido-compatible API + Stream)
// =========================================================================

pub const ISO_DOWNLOAD_PROGRESS_EVENT: &str = "iso-download-progress";

const MS_PROFILE_ID: &str = "606624d44113";
const MS_ORG_ID: &str = "y6jn8c31";
const MS_WIN11_URL: &str = "https://www.microsoft.com/en-us/software-download/windows11";
const MS_WIN10_URL: &str = "https://www.microsoft.com/en-us/software-download/windows10ISO";
const MS_USER_AGENT: &str =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

pub struct IsoDownloadCancelState {
    pub cancelled: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

impl Default for IsoDownloadCancelState {
    fn default() -> Self {
        Self {
            cancelled: std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IsoStorageDrive {
    pub letter: String,
    pub label: String,
    pub free_gb: f64,
    pub total_gb: f64,
    pub recommended_dir: String,
    pub is_system: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IsoStorageInfo {
    pub default_dir: String,
    pub drives: Vec<IsoStorageDrive>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MsIsoLanguageItem {
    pub sku_id: String,
    pub language: String,
    pub localized_language: String,
    pub product_display_name: Option<String>,
    pub session_id: String,
    pub edition_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MsIsoDownloadResult {
    pub path: String,
    pub file_name: String,
    pub size_gb: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IsoDownloadProgressEvent {
    pub stage: String, // "resolving" | "downloading" | "finalizing" | "done" | "cancelled" | "error"
    pub file_name: String,
    pub save_path: String,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub percent: u8,
    pub speed_mbps: f64,
    pub eta_seconds: u64,
    pub message: String,
}

fn emit_iso_download_progress(app: &AppHandle, event: IsoDownloadProgressEvent) {
    let _ = app.emit(ISO_DOWNLOAD_PROGRESS_EVENT, event);
}

/// Microsoft's software-download-connector API frequently double-encodes JSON
/// (returns a JSON string whose contents are the actual JSON object).
fn parse_ms_json(raw: &str) -> Result<serde_json::Value, String> {
    let first: serde_json::Value = serde_json::from_str(raw.trim())
        .map_err(|e| format!("Dữ liệu phản hồi từ Microsoft không hợp lệ: {}", e))?;
    if let serde_json::Value::String(inner) = first {
        serde_json::from_str(inner.trim())
            .map_err(|e| format!("Không thể giải mã JSON lồng từ Microsoft: {}", e))
    } else {
        Ok(first)
    }
}

fn extract_ms_error_message(json: &serde_json::Value) -> Option<String> {
    let errors = json
        .get("Errors")
        .and_then(|v| v.as_array())
        .or_else(|| {
            json.get("ValidationContainer")
                .and_then(|vc| vc.get("Errors"))
                .and_then(|v| v.as_array())
        })?;
    if errors.is_empty() {
        return None;
    }
    let text = errors
        .iter()
        .filter_map(|e| {
            let key = e.get("Key").and_then(|v| v.as_str()).unwrap_or("");
            let val = e.get("Value").and_then(|v| v.as_str()).unwrap_or("");
            if !val.is_empty() {
                Some(format!("{} {}", key, val))
            } else if !key.is_empty() {
                Some(key.to_string())
            } else {
                None
            }
        })
        .collect::<Vec<_>>()
        .join(" ");
    if text.is_empty() { None } else { Some(text) }
}

fn is_ms_sentinel_error(err_text: &str) -> bool {
    let lower = err_text.to_lowercase();
    lower.contains("715-123130") || lower.contains("sentinel")
}

fn generate_session_uuid() -> String {
    let now_ns = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id() as u128;
    let mut x = now_ns ^ (pid << 48) ^ 0x9e3779b97f4a7c15u128;
    let mut next64 = || -> u64 {
        x = x.wrapping_add(0x9e3779b97f4a7c157f4a7c159e3779b9);
        let mut z = (x ^ (x >> 62)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 30)).wrapping_mul(0x94d049bb133111eb);
        (z ^ (z >> 31)) as u64
    };
    let a = next64();
    let b = next64();
    let b_ver = (b & 0xffff_0fff_ffff_ffff) | 0x0000_4000_0000_0000;
    format!(
        "{:08x}-{:04x}-{:04x}-{:04x}-{:012x}",
        (a >> 32) as u32,
        ((a >> 16) & 0xffff) as u16,
        (a & 0xffff) as u16,
        ((b_ver >> 48) & 0x3fff) as u16 | 0x8000,
        b_ver & 0x0000_ffff_ffff_ffff
    )
}

fn build_ms_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(MS_USER_AGENT)
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("Không thể khởi tạo HTTP client: {}", e))
}

fn extract_edition_ids_from_html(html: &str, product: &str) -> Vec<String> {
    let mut ids = Vec::new();
    let needle = if product == "win10_22h2_x64" {
        "windows 10"
    } else {
        "windows 11"
    };

    let mut rest = html;
    while let Some(pos) = rest.find("<option value=\"") {
        let after = &rest[pos + 15..];
        let Some(quote_end) = after.find('"') else {
            break;
        };
        let val = after[..quote_end].trim();
        let after_tag = &after[quote_end..];
        let Some(tag_end) = after_tag.find("</option>") else {
            break;
        };
        let label = after_tag[..tag_end].to_lowercase();
        if !val.is_empty()
            && val.chars().all(|c| c.is_ascii_digit())
            && label.contains(needle)
            && !label.contains("arm")
            && !ids.iter().any(|existing: &String| existing == val)
        {
            ids.push(val.to_string());
        }
        rest = &after_tag[tag_end + 9..];
    }

    if product == "win10_22h2_x64" {
        for fallback in ["2618", "2617"] {
            if !ids.iter().any(|existing| existing == fallback) {
                ids.push(fallback.to_string());
            }
        }
    } else {
        for fallback in ["3813", "3262", "3113", "2935"] {
            if !ids.iter().any(|existing| existing == fallback) {
                ids.push(fallback.to_string());
            }
        }
    }

    ids
}

fn sanitize_iso_filename(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '(' | ')') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(|c| c == '.' || c == ' ');
    if trimmed.is_empty() {
        fallback.to_string()
    } else if trimmed.to_lowercase().ends_with(".iso") {
        trimmed.to_string()
    } else {
        format!("{}.iso", trimmed)
    }
}

fn extract_filename_from_url(url: &str, product: &str) -> String {
    let without_query = url.split('?').next().unwrap_or(url);
    let last = without_query.rsplit('/').next().unwrap_or("");
    let fallback = if product == "win10_22h2_x64" {
        "Win10_22H2_x64.iso"
    } else {
        "Win11_x64.iso"
    };
    sanitize_iso_filename(last, fallback)
}

#[tauri::command]
pub fn get_iso_storage_info() -> Result<IsoStorageInfo, String> {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mut drives: Vec<IsoStorageDrive> = Vec::new();

    for d in disks.list() {
        let mount = d.mount_point().to_string_lossy().to_string();
        let letter = mount
            .chars()
            .next()
            .filter(|c| c.is_ascii_alphabetic())
            .map(|c| c.to_ascii_uppercase().to_string());
        let Some(letter) = letter else {
            continue;
        };
        let total_gb = (d.total_space() as f64) / 1_073_741_824.0;
        if total_gb < 1.0 {
            continue;
        }
        let free_gb = (d.available_space() as f64) / 1_073_741_824.0;
        let is_system = letter == "C";
        let label = d.name().to_string_lossy().trim().to_string();

        let recommended_dir = if is_system {
            std::env::var("USERPROFILE")
                .map(|p| format!("{}\\Downloads\\QA-AIO-Tool\\ISOs", p.trim_end_matches('\\')))
                .unwrap_or_else(|_| "C:\\QA-AIO-Tool\\ISOs".to_string())
        } else {
            format!("{}:\\QA-AIO-Tool\\ISOs", letter)
        };

        drives.push(IsoStorageDrive {
            letter,
            label: if label.is_empty() {
                "Local Disk".to_string()
            } else {
                label
            },
            free_gb: (free_gb * 10.0).round() / 10.0,
            total_gb: (total_gb * 10.0).round() / 10.0,
            recommended_dir,
            is_system,
        });
    }

    drives.sort_by(|a, b| {
        a.is_system
            .cmp(&b.is_system)
            .then_with(|| b.free_gb.partial_cmp(&a.free_gb).unwrap_or(std::cmp::Ordering::Equal))
    });

    // Prefer non-C drive with >= 10 GB free; otherwise fall back to Downloads folder
    let default_dir = drives
        .iter()
        .find(|d| !d.is_system && d.free_gb >= 10.0)
        .or_else(|| drives.first())
        .map(|d| d.recommended_dir.clone())
        .unwrap_or_else(|| "C:\\QA-AIO-Tool\\ISOs".to_string());

    Ok(IsoStorageInfo {
        default_dir,
        drives,
    })
}

#[tauri::command]
pub async fn fetch_ms_iso_languages(product: String) -> Result<Vec<MsIsoLanguageItem>, String> {
    let client = build_ms_client()?;
    let page_url = if product == "win10_22h2_x64" {
        MS_WIN10_URL
    } else {
        MS_WIN11_URL
    };

    let page_html = client
        .get(page_url)
        .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| format!("Không thể kết nối tới Microsoft: {}", e))?
        .text()
        .await
        .unwrap_or_default();

    let edition_ids = extract_edition_ids_from_html(&page_html, &product);
    let session_id = generate_session_uuid();

    // Initialize session cookie/token with Microsoft vlscppe endpoint (Fido standard)
    let vlsc_url = format!(
        "https://vlscppe.microsoft.com/tags?org_id={}&session_id={}",
        MS_ORG_ID, session_id
    );
    let _ = client
        .get(&vlsc_url)
        .header("Referer", page_url)
        .send()
        .await;

    let mut last_error = String::new();

    for edition_id in edition_ids.iter().take(4) {
        let api_url = format!(
            "https://www.microsoft.com/software-download-connector/api/getskuinformationbyproductedition?profile={}&productEditionId={}&SKU=undefined&friendlyFileName=undefined&Locale=en-US&sessionID={}",
            MS_PROFILE_ID, edition_id, session_id
        );

        let resp = match client
            .get(&api_url)
            .header("Referer", page_url)
            .header("Accept", "application/json")
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                last_error = format!("Lỗi kết nối API Microsoft: {}", e);
                continue;
            }
        };

        let raw_text = match resp.text().await {
            Ok(t) => t,
            Err(e) => {
                last_error = format!("Không đọc được phản hồi từ Microsoft: {}", e);
                continue;
            }
        };

        let json: serde_json::Value = match parse_ms_json(&raw_text) {
            Ok(v) => v,
            Err(e) => {
                last_error = e;
                continue;
            }
        };

        if let Some(skus) = json.get("Skus").and_then(|v| v.as_array()) {
            let mut items = Vec::new();
            for sku in skus {
                let sku_id_str = if let Some(s) = sku.get("Id").and_then(|v| v.as_str()) {
                    s.to_string()
                } else if let Some(num) = sku.get("Id").and_then(|v| v.as_i64()) {
                    num.to_string()
                } else {
                    continue;
                };

                let language = sku
                    .get("Language")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown")
                    .to_string();
                let localized_language = sku
                    .get("LocalizedLanguage")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&language)
                    .to_string();
                let product_display_name = sku
                    .get("ProductDisplayName")
                    .or_else(|| sku.get("LocalizedProductDisplayName"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());

                items.push(MsIsoLanguageItem {
                    sku_id: sku_id_str,
                    language,
                    localized_language,
                    product_display_name,
                    session_id: session_id.clone(),
                    edition_id: edition_id.clone(),
                });
            }

            if !items.is_empty() {
                items.sort_by(|a, b| {
                    let rank = |item: &MsIsoLanguageItem| -> u8 {
                        let lang = item.language.to_lowercase();
                        let loc = item.localized_language.to_lowercase();
                        if lang == "english" || loc.contains("united states") {
                            0
                        } else if lang.contains("english") || loc.contains("english") {
                            1
                        } else {
                            2
                        }
                    };
                    rank(a)
                        .cmp(&rank(b))
                        .then_with(|| a.localized_language.cmp(&b.localized_language))
                });
                return Ok(items);
            }
        }

        if let Some(err_text) = extract_ms_error_message(&json) {
            if is_ms_sentinel_error(&err_text) {
                return Err(
                    "Microsoft đang tạm thời giới hạn yêu cầu tự động từ địa chỉ IP này (mã 715-123130 / SentinelReject). Vui lòng nhấn 'Mở trang tải chính thức Microsoft' để tải trực tiếp bằng trình duyệt.".to_string(),
                );
            }
            last_error = err_text;
        }
    }

    if last_error.is_empty() {
        Err("Không lấy được danh sách ngôn ngữ từ Microsoft. Vui lòng thử lại hoặc mở trang tải chính thức.".to_string())
    } else {
        Err(format!("Không thể lấy danh sách ISO từ Microsoft: {}", last_error))
    }
}

#[tauri::command]
pub fn cancel_iso_download(state: tauri::State<'_, IsoDownloadCancelState>) {
    state
        .cancelled
        .store(true, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
pub fn open_microsoft_iso_page(product: Option<String>) -> Result<(), String> {
    let url = if product.as_deref() == Some("win10_22h2_x64") {
        MS_WIN10_URL
    } else {
        MS_WIN11_URL
    };
    std::process::Command::new("explorer.exe")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở trình duyệt: {}", e))
}

#[tauri::command]
pub async fn download_microsoft_iso(
    app: AppHandle,
    state: tauri::State<'_, IsoDownloadCancelState>,
    product: String,
    sku_id: String,
    session_id: String,
    save_dir: String,
) -> Result<MsIsoDownloadResult, String> {
    use futures_util::StreamExt;
    use tokio::io::AsyncWriteExt;

    // Reset cancel flag before starting
    state
        .cancelled
        .store(false, std::sync::atomic::Ordering::SeqCst);
    let cancel_flag = state.cancelled.clone();

    let clean_dir = save_dir.trim().trim_matches('"').to_string();
    if clean_dir.is_empty() {
        return Err("Vui lòng chọn thư mục lưu file ISO.".to_string());
    }

    emit_iso_download_progress(
        &app,
        IsoDownloadProgressEvent {
            stage: "resolving".to_string(),
            file_name: String::new(),
            save_path: clean_dir.clone(),
            downloaded_bytes: 0,
            total_bytes: 0,
            percent: 0,
            speed_mbps: 0.0,
            eta_seconds: 0,
            message: "Đang lấy link tải chính thức từ máy chủ Microsoft...".to_string(),
        },
    );

    let page_url = if product == "win10_22h2_x64" {
        MS_WIN10_URL
    } else {
        MS_WIN11_URL
    };

    let client = build_ms_client()?;
    let links_url = format!(
        "https://www.microsoft.com/software-download-connector/api/GetProductDownloadLinksBySku?profile={}&productEditionId=0&SKU={}&friendlyFileName=undefined&Locale=en-US&sessionID={}",
        MS_PROFILE_ID, sku_id, session_id
    );

    let links_raw = client
        .get(&links_url)
        .header("Referer", page_url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Lỗi lấy link tải từ Microsoft: {}", e))?
        .text()
        .await
        .map_err(|e| format!("Không đọc được phản hồi link tải từ Microsoft: {}", e))?;

    let links_json: serde_json::Value = parse_ms_json(&links_raw)?;

    if let Some(err_text) = extract_ms_error_message(&links_json) {
        if is_ms_sentinel_error(&err_text) {
            return Err(
                "Microsoft đang tạm thời giới hạn lượt tải tự động từ IP này (mã 715-123130 / SentinelReject). Vui lòng nhấn 'Mở trang tải chính thức Microsoft' để tải trực tiếp bằng trình duyệt.".to_string(),
            );
        }
        return Err(format!("Microsoft từ chối cấp link tải: {}", err_text));
    }

    let options = links_json
        .get("ProductDownloadOptions")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Không tìm thấy link tải ISO từ Microsoft.".to_string())?;

    let chosen_uri = options
        .iter()
        .filter_map(|opt| {
            let uri = opt.get("Uri").and_then(|v| v.as_str())?;
            let dtype = opt
                .get("DownloadType")
                .and_then(|v| v.as_i64())
                .unwrap_or(0);
            let name = opt.get("Name").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            let is_x64 = dtype == 1 || name.contains("64-bit") || uri.to_lowercase().contains("x64");
            Some((uri.to_string(), is_x64))
        })
        .find(|(_, is_x64)| *is_x64)
        .or_else(|| {
            options
                .first()
                .and_then(|o| o.get("Uri").and_then(|v| v.as_str()).map(|s| (s.to_string(), false)))
        })
        .map(|(uri, _)| uri)
        .ok_or_else(|| "Không tìm thấy đường dẫn file ISO 64-bit phù hợp.".to_string())?;

    let file_name = extract_filename_from_url(&chosen_uri, &product);
    tokio::fs::create_dir_all(&clean_dir)
        .await
        .map_err(|e| format!("Không thể tạo thư mục lưu ({}): {}", clean_dir, e))?;

    let final_path = std::path::PathBuf::from(&clean_dir).join(&file_name);
    let part_path = std::path::PathBuf::from(&clean_dir).join(format!("{}.part", file_name));
    let final_path_str = final_path.to_string_lossy().to_string();

    // Use a client without short overall timeout for large 5-6GB ISO streaming
    let dl_client = reqwest::Client::builder()
        .user_agent(MS_USER_AGENT)
        .connect_timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("Không thể khởi tạo luồng tải: {}", e))?;

    let resp = dl_client
        .get(&chosen_uri)
        .header("Referer", page_url)
        .send()
        .await
        .map_err(|e| format!("Không thể bắt đầu tải ISO từ Microsoft: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Máy chủ Microsoft trả về lỗi HTTP {}", resp.status()));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&part_path)
        .await
        .map_err(|e| format!("Không thể tạo file tạm ({}): {}", part_path.display(), e))?;

    let mut stream = resp.bytes_stream();
    let mut downloaded_bytes: u64 = 0;
    let started = Instant::now();
    let mut last_emit = Instant::now();

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(std::sync::atomic::Ordering::SeqCst) {
            drop(file);
            let _ = tokio::fs::remove_file(&part_path).await;
            emit_iso_download_progress(
                &app,
                IsoDownloadProgressEvent {
                    stage: "cancelled".to_string(),
                    file_name: file_name.clone(),
                    save_path: final_path_str.clone(),
                    downloaded_bytes,
                    total_bytes,
                    percent: 0,
                    speed_mbps: 0.0,
                    eta_seconds: 0,
                    message: "Đã hủy tải file ISO và dọn file tạm.".to_string(),
                },
            );
            return Err("Đã hủy tải file ISO.".to_string());
        }

        let chunk = chunk_res.map_err(|e| {
            let _ = std::fs::remove_file(&part_path);
            format!("Lỗi mạng khi đang tải ISO: {}", e)
        })?;

        file.write_all(&chunk).await.map_err(|e| {
            let _ = std::fs::remove_file(&part_path);
            format!("Lỗi ghi dữ liệu xuống ổ đĩa: {}", e)
        })?;

        downloaded_bytes += chunk.len() as u64;

        if last_emit.elapsed().as_millis() >= 150
            || (total_bytes > 0 && downloaded_bytes >= total_bytes)
        {
            let elapsed_s = started.elapsed().as_secs_f64().max(0.05);
            let bytes_per_sec = (downloaded_bytes as f64) / elapsed_s;
            let speed_mbps = (bytes_per_sec / 1_048_576.0 * 10.0).round() / 10.0;
            let percent = if total_bytes > 0 {
                ((downloaded_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0) as u8
            } else {
                0
            };
            let eta_seconds = if total_bytes > downloaded_bytes && bytes_per_sec > 1.0 {
                ((total_bytes - downloaded_bytes) as f64 / bytes_per_sec) as u64
            } else {
                0
            };

            emit_iso_download_progress(
                &app,
                IsoDownloadProgressEvent {
                    stage: "downloading".to_string(),
                    file_name: file_name.clone(),
                    save_path: final_path_str.clone(),
                    downloaded_bytes,
                    total_bytes,
                    percent,
                    speed_mbps,
                    eta_seconds,
                    message: "Đang tải file ISO chính thức từ Microsoft...".to_string(),
                },
            );
            last_emit = Instant::now();
        }
    }

    emit_iso_download_progress(
        &app,
        IsoDownloadProgressEvent {
            stage: "finalizing".to_string(),
            file_name: file_name.clone(),
            save_path: final_path_str.clone(),
            downloaded_bytes,
            total_bytes: total_bytes.max(downloaded_bytes),
            percent: 100,
            speed_mbps: 0.0,
            eta_seconds: 0,
            message: "Đang hoàn tất lưu file ISO...".to_string(),
        },
    );

    file.flush()
        .await
        .map_err(|e| format!("Lỗi flush file ISO: {}", e))?;
    drop(file);

    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    tokio::fs::rename(&part_path, &final_path)
        .await
        .map_err(|e| format!("Không thể hoàn tất đổi tên file .iso: {}", e))?;

    let size_gb = ((downloaded_bytes as f64 / 1_073_741_824.0) * 100.0).round() / 100.0;

    emit_iso_download_progress(
        &app,
        IsoDownloadProgressEvent {
            stage: "done".to_string(),
            file_name: file_name.clone(),
            save_path: final_path_str.clone(),
            downloaded_bytes,
            total_bytes: total_bytes.max(downloaded_bytes),
            percent: 100,
            speed_mbps: 0.0,
            eta_seconds: 0,
            message: format!("Tải hoàn tất: {} ({:.2} GB)", file_name, size_gb),
        },
    );

    logger::write_log(
        "success",
        "usb_boot",
        "download_microsoft_iso",
        &format!("Đã tải {} ({:.2} GB) -> {}", file_name, size_gb, final_path_str),
    );

    Ok(MsIsoDownloadResult {
        path: final_path_str,
        file_name,
        size_gb,
    })
}

