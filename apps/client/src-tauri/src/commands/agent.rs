use serde::{Deserialize, Serialize};
use std::path::Path;

use crate::utils::shell;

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

fn is_version_older(installed: &str, target: &str) -> bool {
    let a = parse_version_parts(installed);
    let b = parse_version_parts(target);
    if a.is_empty() || b.is_empty() {
        return installed.trim() != target.trim();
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

fn check_exe_version(exe_path: &str) -> Option<Option<String>> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() || !Path::new(trimmed).exists() {
        return None;
    }
    let escaped = escape_ps_single_quoted(trimmed);
    let script = format!(
        "$vi = (Get-Item -LiteralPath '{}' -ErrorAction SilentlyContinue).VersionInfo; \
         if ($vi) {{ if ($vi.ProductVersion) {{ $vi.ProductVersion }} else {{ $vi.FileVersion }} }}",
        escaped
    );
    let ver = shell::run_powershell(&script)
        .ok()
        .filter(|o| o.success)
        .map(|o| o.stdout.trim().to_string())
        .filter(|s| !s.is_empty());
    Some(ver)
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
                if let Some(ver) = check_exe_version(exe_path) {
                    installed = true;
                    if installed_version.is_none() {
                        installed_version = ver;
                    }
                    if detection_source.is_none() {
                        detection_source = Some("exe_path".to_string());
                    }
                }
            }

            let needs_action = if !installed {
                "install"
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
