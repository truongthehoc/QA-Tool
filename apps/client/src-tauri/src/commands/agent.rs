use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

use crate::utils::shell;

const DEFAULT_AGENT_INSTALL_DIR: &str = r"C:\Program Files\ITAssetAgent";
const DEFAULT_AGENT_INSTALL_DIR_X86: &str = r"C:\Program Files (x86)\ITAssetAgent";

#[derive(Debug, Clone, Deserialize)]
pub struct AgentDetectRequest {
    pub software_id: u64,
    pub slug: String,
    pub name: String,
    pub target_version: String,
    pub detect_service_name: Option<String>,
    pub detect_registry_key: Option<String>,
    pub detect_exe_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AgentCheckItem {
    pub software_id: u64,
    pub slug: String,
    pub name: String,
    pub target_version: String,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub service_status: Option<String>,
    pub needs_action: String, // "none" | "install" | "update"
    pub detection_source: Option<String>,
}

fn parse_version_parts(v: &str) -> Vec<u64> {
    v.trim()
        .trim_start_matches(['v', 'V'])
        .split(['.', '-', '_', ' '])
        .filter_map(|part| {
            let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
            if digits.is_empty() {
                None
            } else {
                digits.parse::<u64>().ok()
            }
        })
        .collect()
}

fn is_version_all_zero(parts: &[u64]) -> bool {
    !parts.is_empty() && parts.iter().all(|&p| p == 0)
}

fn is_version_older(installed: &str, target: &str) -> bool {
    let a = parse_version_parts(installed);
    let b = parse_version_parts(target);
    if a.is_empty() || b.is_empty() {
        return installed.trim() != target.trim();
    }
    if is_version_all_zero(&a) {
        return false;
    }
    let max_len = a.len().max(b.len());
    for i in 0..max_len {
        let av = *a.get(i).unwrap_or(&0);
        let bv = *b.get(i).unwrap_or(&0);
        if av < bv {
            return true;
        }
        if av > bv {
            return false;
        }
    }
    false
}

fn escape_ps_single_quoted(s: &str) -> String {
    s.replace('\'', "''")
}

fn check_registry_uninstall(key_or_name: &str) -> Option<(bool, Option<String>)> {
    let needle = escape_ps_single_quoted(key_or_name.trim());
    if needle.is_empty() {
        return None;
    }

    let script = format!(
        "$needle = '{0}'; \
         $paths = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'); \
         $hit = Get-ItemProperty -Path $paths -ErrorAction SilentlyContinue | Where-Object {{ $_.PSChildName -eq $needle -or $_.DisplayName -eq $needle -or ($_.DisplayName -and $_.DisplayName -like ('*' + $needle + '*')) }} | Select-Object -First 1; \
         if ($hit) {{ [PSCustomObject]@{{ found = $true; version = [string]$hit.DisplayVersion }} | ConvertTo-Json -Compress }} else {{ '{{\"found\":false,\"version\":\"\"}}' }}",
        needle
    );

    let out = shell::run_powershell(&script).ok()?;
    if !out.success {
        return None;
    }
    let val: serde_json::Value = serde_json::from_str(out.stdout.trim()).ok()?;
    let found = val.get("found").and_then(|v| v.as_bool()).unwrap_or(false);
    if !found {
        return None;
    }
    let ver = val
        .get("version")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from);
    Some((true, ver))
}

fn check_service(service_name: &str) -> Option<String> {
    let needle = escape_ps_single_quoted(service_name.trim());
    if needle.is_empty() {
        return None;
    }
    let script = format!(
        "$s = Get-Service -Name '{}' -ErrorAction SilentlyContinue; if ($s) {{ [string]$s.Status }}",
        needle
    );
    let out = shell::run_powershell(&script).ok()?;
    if !out.success {
        return None;
    }
    let trimmed = out.stdout.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn read_file_version(file_path: &Path) -> Option<String> {
    let escaped = escape_ps_single_quoted(&file_path.to_string_lossy());
    let script = format!(
        "$vi = (Get-Item -LiteralPath '{}' -ErrorAction SilentlyContinue).VersionInfo; \
         if ($vi) {{ if ($vi.ProductVersion) {{ $vi.ProductVersion }} else {{ $vi.FileVersion }} }}",
        escaped
    );
    shell::run_powershell(&script)
        .ok()
        .filter(|o| o.success)
        .map(|o| o.stdout.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn inspect_install_dir(dir: &Path) -> Option<Option<String>> {
    if !dir.is_dir() {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    let mut has_any_file = false;
    let mut candidate_exe: Option<PathBuf> = None;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            has_any_file = true;
            let is_exe = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("exe"))
                .unwrap_or(false);
            if is_exe {
                let lower_name = path
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.to_ascii_lowercase())
                    .unwrap_or_default();
                if !lower_name.starts_with("unins") && !lower_name.contains("uninstall") {
                    candidate_exe = Some(path);
                    break;
                }
            }
        }
    }

    if !has_any_file {
        return None;
    }

    let ver = candidate_exe.as_deref().and_then(read_file_version);
    Some(ver)
}

fn check_exe_or_dir(path_str: &str) -> Option<Option<String>> {
    let trimmed = path_str.trim();
    if trimmed.is_empty() {
        return None;
    }
    let path = Path::new(trimmed);
    if !path.exists() {
        return None;
    }
    if path.is_dir() {
        return inspect_install_dir(path);
    }
    Some(read_file_version(path))
}

fn matches_default_agent_dir(item: &AgentDetectRequest) -> bool {
    let slug = item.slug.to_ascii_lowercase();
    let name = item.name.to_ascii_lowercase();
    let keyword_match = slug.contains("agent")
        || slug.contains("qlts")
        || slug.contains("itasset")
        || slug.contains("it-asset")
        || name.contains("agent")
        || name.contains("qlts")
        || name.contains("itasset")
        || name.contains("it-asset");

    let no_explicit_rules = item
        .detect_registry_key
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .is_empty()
        && item
            .detect_service_name
            .as_deref()
            .map(str::trim)
            .unwrap_or("")
            .is_empty()
        && item
            .detect_exe_path
            .as_deref()
            .map(str::trim)
            .unwrap_or("")
            .is_empty();

    keyword_match || no_explicit_rules
}

#[tauri::command]
pub fn check_agents(items: Vec<AgentDetectRequest>) -> Vec<AgentCheckItem> {
    items
        .into_iter()
        .map(|item| {
            let mut installed = false;
            let mut installed_version: Option<String> = None;
            let mut service_status: Option<String> = None;
            let mut detection_source: Option<String> = None;

            if let Some(reg_key) = item.detect_registry_key.as_deref() {
                if let Some((found, ver)) = check_registry_uninstall(reg_key) {
                    installed = found;
                    installed_version = ver;
                    detection_source = Some("registry".to_string());
                }
            }

            if let Some(svc_name) = item.detect_service_name.as_deref() {
                if let Some(status) = check_service(svc_name) {
                    installed = true;
                    service_status = Some(status);
                    if detection_source.is_none() {
                        detection_source = Some("service".to_string());
                    }
                }
            }

            if let Some(exe_path) = item.detect_exe_path.as_deref() {
                if let Some(ver) = check_exe_or_dir(exe_path) {
                    installed = true;
                    if installed_version.is_none() {
                        installed_version = ver;
                    }
                    if detection_source.is_none() {
                        detection_source = Some("exe_path".to_string());
                    }
                }
            }

            // Fallback check at default ITAssetAgent install directory (C:\Program Files\ITAssetAgent)
            if !installed && matches_default_agent_dir(&item) {
                for dir in [DEFAULT_AGENT_INSTALL_DIR, DEFAULT_AGENT_INSTALL_DIR_X86] {
                    if let Some(ver) = inspect_install_dir(Path::new(dir)) {
                        installed = true;
                        if installed_version.is_none() {
                            installed_version = ver;
                        }
                        detection_source = Some("default_dir".to_string());
                        break;
                    }
                }
            }

            let needs_action = if !installed {
                "install"
            } else if detection_source.as_deref() == Some("default_dir") {
                // Already present in C:\Program Files\ITAssetAgent -> skip automatic reinstall
                // (EXE FileVersion often doesn't match the release label on custom agents).
                "none"
            } else if let Some(ref cur_ver) = installed_version {
                if is_version_older(cur_ver, &item.target_version) {
                    "update"
                } else {
                    "none"
                }
            } else {
                // Installed without readable version -> skip automatic overwrite
                "none"
            };

            AgentCheckItem {
                software_id: item.software_id,
                slug: item.slug,
                name: item.name,
                target_version: item.target_version,
                installed,
                installed_version,
                service_status,
                needs_action: needs_action.to_string(),
                detection_source,
            }
        })
        .collect()
}
