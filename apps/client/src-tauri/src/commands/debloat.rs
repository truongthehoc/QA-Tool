use serde::{Deserialize, Serialize};
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BloatwareAppItem {
    pub name: String,
    pub package_name: String,
    pub package_full_name: String,
    pub version: String,
    pub publisher: String,
    pub size_mb: f64,
    pub app_type: String, // "optional" | "system"
    pub preset: String,   // "safe" | "recommended" | "aggressive" | "none"
    pub description: String,
    pub is_removable: bool,
}

fn extract_json_array(raw: &str) -> &str {
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
    if let (Some(s), Some(e)) = (trimmed.find('['), trimmed.rfind(']')) {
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
    logger::write_log(level, "debloat", action_name, &message);

    ActionResult {
        ok,
        action_name: action_name.to_string(),
        message,
        steps,
        duration_ms,
        backup_path: None,
    }
}

/// Core Windows runtime/shell packages that must NEVER be removed to avoid breaking Windows.
fn is_hard_protected(pkg_lower: &str) -> bool {
    const HARD_PREFIXES: &[&str] = &[
        "microsoft.vclibs",
        "microsoft.net.native",
        "microsoft.ui.xaml",
        "microsoft.windowsappruntime",
        "microsoft.windows.shellexperiencehost",
        "microsoft.windows.startmenuexperiencehost",
        "microsoft.windows.cloudexperiencehost",
        "microsoft.windows.contentdeliverymanager",
        "microsoft.windows.oobenetwork",
        "microsoft.windows.sechealthui",
        "microsoft.aad.brokerplugin",
        "microsoft.accountsControl",
        "microsoft.win32webviewhost",
        "windows.immersivecontrolpanel",
        "windows.cbspreview",
    ];
    HARD_PREFIXES
        .iter()
        .any(|p| pkg_lower.starts_with(&p.to_lowercase()))
}

/// Classifies a package into (app_type, preset, friendly_name, description).
fn classify_package(pkg: &str) -> (&'static str, &'static str, &'static str, &'static str) {
    let p = pkg.to_lowercase();

    // SAFE preset: clearly unnecessary optional bloatware
    if p.contains("3dviewer") {
        return (
            "optional",
            "safe",
            "3D Viewer",
            "Xem mô hình 3D và thực tế hỗn hợp. Gỡ an toàn nếu không dùng.",
        );
    }
    if p.contains("3dbuilder") {
        return (
            "optional",
            "safe",
            "3D Builder",
            "Chỉnh sửa và tạo mô hình 3D. Có thể gỡ an toàn.",
        );
    }
    if p.contains("mixedreality.portal") {
        return (
            "optional",
            "safe",
            "Mixed Reality Portal",
            "Ứng dụng kính thực tế ảo VR/MR. Không cần thiết trên máy văn phòng.",
        );
    }
    if p.contains("windowsfeedbackhub") {
        return (
            "optional",
            "safe",
            "Feedback Hub",
            "Gửi phản hồi lỗi về Microsoft. Gỡ giúp giảm telemetry.",
        );
    }
    if p.contains("gethelp") {
        return (
            "optional",
            "safe",
            "Get Help",
            "Ứng dụng trợ giúp trực tuyến của Microsoft.",
        );
    }
    if p.contains("getstarted") || p.contains("microsoft.tips") {
        return (
            "optional",
            "safe",
            "Tips / Get Started",
            "Mẹo và hướng dẫn sử dụng Windows cơ bản.",
        );
    }
    if p.contains("solitairecollection") {
        return (
            "optional",
            "safe",
            "Microsoft Solitaire",
            "Bộ trò chơi bài giải trí cài sẵn kèm quảng cáo.",
        );
    }
    if p.contains("bingnews") || p.contains("microsoftnews") {
        return (
            "optional",
            "safe",
            "Microsoft News",
            "Ứng dụng đọc tin tức trực tuyến Bing News.",
        );
    }
    if p.contains("bingweather") {
        return (
            "optional",
            "safe",
            "Weather",
            "Ứng dụng xem thời tiết cài sẵn.",
        );
    }
    if p.contains("bingfinance") || p.contains("bingsports") || p.contains("bingtravel") {
        return (
            "optional",
            "safe",
            "Bing Content",
            "Ứng dụng nội dung Bing (Tài chính/Thể thao/Du lịch).",
        );
    }
    if p.contains("clipchamp") {
        return (
            "optional",
            "safe",
            "Clipchamp",
            "Trình chỉnh sửa video trực tuyến của Microsoft.",
        );
    }
    if p.contains("skypeapp") {
        return (
            "optional",
            "safe",
            "Skype",
            "Ứng dụng gọi điện Skype (Microsoft Store).",
        );
    }
    if p.contains("microsoftofficehub") {
        return (
            "optional",
            "safe",
            "Microsoft 365 (Office Hub)",
            "Trang chủ mời đăng ký Microsoft 365 cài sẵn.",
        );
    }
    if p.contains("todo") {
        return (
            "optional",
            "safe",
            "Microsoft To Do",
            "Ứng dụng ghi chú công việc cần làm.",
        );
    }
    if p.contains("powerautomatedesktop") {
        return (
            "optional",
            "safe",
            "Power Automate Desktop",
            "Công cụ tự động hóa RPA cài sẵn trên Windows 11.",
        );
    }
    if p.contains("cortana") || p.contains("549981c3f5f10") {
        return (
            "system",
            "safe",
            "Cortana",
            "Trợ lý ảo Cortana đã ngừng hỗ trợ. Nên gỡ để giảm tiến trình nền.",
        );
    }
    if p.contains("copilot") {
        return (
            "optional",
            "safe",
            "Microsoft Copilot",
            "Trợ lý AI Copilot tích hợp sẵn.",
        );
    }
    if p.contains("microsoft.people") {
        return (
            "optional",
            "safe",
            "Microsoft People",
            "Ứng dụng danh bạ cài sẵn.",
        );
    }
    if p.contains("messaging") {
        return (
            "optional",
            "safe",
            "Microsoft Messaging",
            "Ứng dụng nhắn tin cũ trên Windows.",
        );
    }
    if p.contains("oneconnect") {
        return (
            "optional",
            "safe",
            "Mobile Plans",
            "Ứng dụng quản lý gói cước di động/eSIM.",
        );
    }
    if p.contains("print3d") {
        return (
            "optional",
            "safe",
            "Print 3D",
            "Công cụ chuẩn bị file in 3D.",
        );
    }
    if p.contains("wallet") {
        return (
            "optional",
            "safe",
            "Microsoft Wallet",
            "Ví điện tử cũ trên Windows.",
        );
    }
    if p.contains("zunevideo") {
        return (
            "optional",
            "safe",
            "Movies & TV",
            "Trình xem phim cài sẵn của Microsoft.",
        );
    }
    if p.contains("zunemusic") {
        return (
            "optional",
            "safe",
            "Groove Music / Media Player",
            "Trình nghe nhạc cài sẵn của Microsoft.",
        );
    }
    if p.contains("microsoftstickynotes") {
        return (
            "optional",
            "recommended",
            "Sticky Notes",
            "Ghi chú dán nhanh trên màn hình desktop.",
        );
    }
    if p.contains("yourphone") {
        return (
            "optional",
            "recommended",
            "Phone Link",
            "Đồng bộ điện thoại với Windows (thường chạy ngầm).",
        );
    }
    if p.contains("windowsmaps") {
        return (
            "optional",
            "recommended",
            "Windows Maps",
            "Bản đồ ngoại tuyến cài sẵn.",
        );
    }
    if p.contains("windowsalarms") {
        return (
            "optional",
            "recommended",
            "Alarms & Clock",
            "Báo thức, hẹn giờ & đồng hồ thế giới.",
        );
    }
    if p.contains("windowscommunicationsapps") {
        return (
            "optional",
            "recommended",
            "Mail & Calendar",
            "Ứng dụng Mail & Lịch mặc định (không cần nếu dùng Outlook/Gmail).",
        );
    }
    if p.contains("outlookforwindows") {
        return (
            "optional",
            "recommended",
            "Outlook (New)",
            "Bản Outlook web mới cài sẵn trên Windows 11.",
        );
    }
    if p.contains("msteams") || p.contains("microsoftteams") {
        return (
            "optional",
            "recommended",
            "Microsoft Teams (Personal)",
            "Bản Teams cá nhân cài sẵn (khác bản Teams doanh nghiệp).",
        );
    }
    if p.contains("xbox") || p.contains("gamingapp") || p.contains("gamingservices") {
        return (
            "optional",
            "recommended",
            "Xbox / Gaming Component",
            "Thành phần trò chơi Xbox & Game Bar (gỡ an toàn trên máy văn phòng).",
        );
    }
    if p.contains("office.onenote") {
        return (
            "optional",
            "recommended",
            "OneNote (UWP)",
            "Phiên bản OneNote miễn phí từ Microsoft Store.",
        );
    }
    if p.contains("soundrecorder") {
        return (
            "optional",
            "recommended",
            "Voice Recorder",
            "Ứng dụng ghi âm mặc định.",
        );
    }
    if p.contains("mspaint") && !p.contains("paint") {
        return (
            "optional",
            "recommended",
            "Paint 3D",
            "Trình vẽ 3D cũ của Microsoft.",
        );
    }
    if p.contains("mspaint") {
        return (
            "optional",
            "aggressive",
            "Paint",
            "Trình vẽ ảnh cơ bản Paint.",
        );
    }
    if p.contains("quickassist") {
        return (
            "optional",
            "recommended",
            "Quick Assist",
            "Hỗ trợ từ xa của Microsoft (gỡ nếu đã dùng AnyDesk/UltraViewer).",
        );
    }
    if p.contains("devhome") {
        return (
            "optional",
            "recommended",
            "Dev Home",
            "Bảng điều khiển cho lập trình viên.",
        );
    }
    if p.contains("screensketch") {
        return (
            "optional",
            "aggressive",
            "Snipping Tool",
            "Công cụ chụp ảnh màn hình Windows.",
        );
    }
    if p.contains("windowscalculator") {
        return (
            "optional",
            "aggressive",
            "Calculator",
            "Máy tính bỏ túi mặc định của Windows.",
        );
    }
    if p.contains("windowscamera") {
        return (
            "optional",
            "aggressive",
            "Camera",
            "Ứng dụng chụp ảnh/quay video từ Webcam.",
        );
    }
    if p.contains("windowsnotepad") {
        return (
            "optional",
            "aggressive",
            "Notepad",
            "Trình soạn thảo văn bản cơ bản.",
        );
    }
    if p.contains("windows.photos") {
        return (
            "optional",
            "aggressive",
            "Microsoft Photos",
            "Trình xem ảnh mặc định của Windows.",
        );
    }
    if p.contains("windowsstore") || p.contains("storepurchaseapp") {
        return (
            "system",
            "none",
            "Microsoft Store",
            "Kho ứng dụng chính thức của Microsoft. Khuyến cáo KHÔNG gỡ.",
        );
    }
    if p.contains("desktopappinstaller") {
        return (
            "system",
            "none",
            "App Installer (WinGet)",
            "Trình cài gói MSIX/WinGet hệ thống. Khuyến cáo KHÔNG gỡ.",
        );
    }
    if p.contains("windowsterminal") {
        return (
            "system",
            "none",
            "Windows Terminal",
            "Terminal hiện đại chạy CMD / PowerShell.",
        );
    }

    // Default classification for other Appx packages
    if p.starts_with("microsoft.windows.") || p.starts_with("microsoftwindows.") {
        (
            "system",
            "none",
            "System Component",
            "Thành phần hệ thống Windows — chỉ gỡ khi hiểu rõ tác động.",
        )
    } else if p.contains("bing") || p.contains("disney") || p.contains("tiktok") || p.contains("facebook") || p.contains("instagram") || p.contains("spotify") || p.contains("netflix") || p.contains("candycrush") {
        (
            "optional",
            "safe",
            "Third-Party Bloatware",
            "Ứng dụng quảng cáo / bên thứ ba cài sẵn trên Windows.",
        )
    } else {
        (
            "optional",
            "none",
            "",
            "Ứng dụng Windows Store cài sẵn trên thiết bị.",
        )
    }
}

fn friendly_display_name(pkg_name: &str, fallback: &str) -> String {
    if !fallback.is_empty() {
        return fallback.to_string();
    }
    let cleaned = pkg_name
        .strip_prefix("Microsoft.")
        .or_else(|| pkg_name.strip_prefix("MicrosoftWindows."))
        .unwrap_or(pkg_name);
    cleaned.replace('.', " ")
}

#[tauri::command]
pub async fn scan_bloatware_apps(include_system: bool) -> Result<Vec<BloatwareAppItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let script = r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$pkgs = @(Get-AppxPackage -ErrorAction SilentlyContinue |
  Where-Object { -not $_.IsFramework -and $_.Name } |
  Sort-Object Name -Unique)

$items = @()
foreach ($p in $pkgs) {
  $sizeMb = 0
  if ($p.InstallLocation -and (Test-Path -LiteralPath $p.InstallLocation)) {
    try {
      $bytes = (Get-ChildItem -LiteralPath $p.InstallLocation -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum
      if ($bytes) { $sizeMb = [math]::Round([double]$bytes / 1MB, 1) }
    } catch {}
  }
  $pub = if ($p.Publisher) {
    $m = [regex]::Match([string]$p.Publisher, 'CN=([^,]+)')
    if ($m.Success) { $m.Groups[1].Value } else { [string]$p.Publisher }
  } else { 'Microsoft' }

  $items += [PSCustomObject]@{
    name = [string]$p.Name
    package_name = [string]$p.Name
    package_full_name = [string]$p.PackageFullName
    version = [string]$p.Version
    publisher = $pub
    size_mb = $sizeMb
    is_non_removable = [bool]$p.NonRemovable
  }
}

if ($items.Count -eq 0) { '[]' }
elseif ($items.Count -eq 1) { '[' + ($items[0] | ConvertTo-Json -Compress) + ']' }
else { $items | ConvertTo-Json -Compress }
"#;

        let out = shell::run_powershell(script)?;
        let raw = extract_json_array(&out.stdout);
        if raw.is_empty() || raw == "null" {
            return Ok(Vec::new());
        }

        #[derive(Deserialize)]
        struct RawPkg {
            package_name: String,
            package_full_name: String,
            version: String,
            publisher: String,
            size_mb: f64,
            is_non_removable: bool,
        }

        let pkgs: Vec<RawPkg> = serde_json::from_str(raw)
            .map_err(|e| format!("Lỗi đọc danh sách ứng dụng Windows: {}", e))?;

        let mut list: Vec<BloatwareAppItem> = Vec::new();
        for p in pkgs {
            let low = p.package_name.to_lowercase();
            if p.is_non_removable || is_hard_protected(&low) {
                continue;
            }
            let (app_type, preset, label, desc) = classify_package(&p.package_name);
            if app_type == "system" && !include_system {
                continue;
            }
            list.push(BloatwareAppItem {
                name: friendly_display_name(&p.package_name, label),
                package_name: p.package_name,
                package_full_name: p.package_full_name,
                version: p.version,
                publisher: p.publisher,
                size_mb: p.size_mb,
                app_type: app_type.to_string(),
                preset: preset.to_string(),
                description: desc.to_string(),
                is_removable: true,
            });
        }

        list.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(list)
    })
    .await
    .map_err(|e| format!("Lỗi quét bloatware: {}", e))?
}

#[tauri::command]
pub async fn remove_bloatware_apps(package_names: Vec<String>) -> Result<ActionResult, String> {
    let started = Instant::now();
    let cleaned: Vec<String> = package_names
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| {
            !s.is_empty()
                && s.chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
                && !is_hard_protected(&s.to_lowercase())
        })
        .collect();

    if cleaned.is_empty() {
        return Err("Vui lòng chọn ít nhất 1 ứng dụng hợp lệ để gỡ bỏ.".to_string());
    }

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "remove_bloatware_apps",
            false,
            "Cần quyền Administrator để gỡ bỏ ứng dụng cài sẵn cho toàn hệ thống.".to_string(),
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
        let names_joined = cleaned.join(",");

        let script = r#"
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
$targets = $env:QA_BLOAT_LIST -split ',' | Where-Object { $_ -ne '' }
$results = @()

foreach ($name in $targets) {
  $ok = $false
  $msg = ''
  try {
    $pkgs = @(Get-AppxPackage -Name $name -AllUsers -ErrorAction SilentlyContinue)
    if ($pkgs.Count -eq 0) {
      $pkgs = @(Get-AppxPackage -Name $name -ErrorAction SilentlyContinue)
    }
    foreach ($p in $pkgs) {
      Remove-AppxPackage -Package $p.PackageFullName -AllUsers -ErrorAction SilentlyContinue
      Remove-AppxPackage -Package $p.PackageFullName -ErrorAction SilentlyContinue
    }
    $prov = @(Get-AppxProvisionedPackage -Online -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -eq $name })
    foreach ($pr in $prov) {
      Remove-AppxProvisionedPackage -Online -PackageName $pr.PackageName -ErrorAction SilentlyContinue | Out-Null
    }
    $ok = $true
    $msg = 'Đã gỡ cài đặt (và gói cài sẵn cho user mới).'
  } catch {
    $ok = $false
    $msg = [string]$_.Exception.Message
  }
  $results += [PSCustomObject]@{ name = $name; ok = $ok; msg = $msg }
}

if ($results.Count -eq 0) { '[]' }
elseif ($results.Count -eq 1) { '[' + ($results[0] | ConvertTo-Json -Compress) + ']' }
else { $results | ConvertTo-Json -Compress }
"#;

        let out = shell::run_powershell_with_env(script, &[("QA_BLOAT_LIST", &names_joined)])?;
        #[derive(Deserialize)]
        struct RmRes {
            name: String,
            ok: bool,
            msg: String,
        }

        let raw = extract_json_array(&out.stdout);
        let parsed: Vec<RmRes> = serde_json::from_str(raw).unwrap_or_default();

        for r in parsed {
            if r.ok {
                ok_count += 1;
            }
            steps.push(StepResult {
                label: r.name,
                status: if r.ok { "success" } else { "error" }.to_string(),
                detail: r.msg,
            });
        }

        let total = cleaned.len();
        let all_ok = ok_count > 0;
        let summary = format!(
            "Đã gỡ bỏ {}/{} ứng dụng đã chọn. Một số thay đổi sẽ hoàn tất sau khi khởi động lại máy.",
            ok_count, total
        );

        Ok(finalize_result(
            "remove_bloatware_apps",
            all_ok,
            summary,
            steps,
            started,
        ))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ gỡ bỏ ứng dụng: {}", e))?
}
