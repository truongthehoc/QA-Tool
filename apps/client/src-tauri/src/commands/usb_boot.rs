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
