use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::Instant;

use super::printer_fix::{ActionResult, StepResult};
use crate::utils::{logger, shell};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComputerIdentity {
    pub hostname: String,
    pub pending_hostname: Option<String>,
    pub part_of_domain: bool,
    pub domain: String,
    pub workgroup: Option<String>,
    pub dns_domain: Option<String>,
}

fn validate_computer_name(raw: &str) -> Result<String, String> {
    let name = raw.trim().to_uppercase();
    if name.is_empty() {
        return Err("Vui lòng nhập tên máy tính mới.".to_string());
    }
    if name.len() > 15 {
        return Err("Tên máy tính Windows (NetBIOS) tối đa 15 ký tự.".to_string());
    }
    if name.starts_with('-') || name.ends_with('-') {
        return Err("Tên máy tính không được bắt đầu hoặc kết thúc bằng dấu '-'.".to_string());
    }
    if !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Tên máy tính chỉ gồm chữ cái không dấu (A-Z), số (0-9) và dấu '-'.".to_string());
    }
    if name.chars().all(|c| c.is_ascii_digit()) {
        return Err("Tên máy tính không được chỉ toàn chữ số.".to_string());
    }
    Ok(name)
}

fn validate_domain_name(raw: &str) -> Result<String, String> {
    let domain = raw.trim();
    if domain.is_empty() {
        return Err("Vui lòng nhập tên miền (Domain).".to_string());
    }
    if domain.len() > 253 {
        return Err("Tên miền quá dài.".to_string());
    }
    if !domain
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
    {
        return Err("Tên miền không hợp lệ (chỉ gồm chữ, số, dấu '.' và '-').".to_string());
    }
    Ok(domain.to_string())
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
    logger::write_log(level, "domain", action_name, &message);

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
pub async fn get_computer_identity() -> Result<ComputerIdentity, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
$cs = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction SilentlyContinue
$activeName = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ActiveComputerName' -Name ComputerName -ErrorAction SilentlyContinue).ComputerName
$regName = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ComputerName' -Name ComputerName -ErrorAction SilentlyContinue).ComputerName

$hostname = if ($activeName) { [string]$activeName } elseif ($cs -and $cs.Name) { [string]$cs.Name } else { $env:COMPUTERNAME }
$pending = if ($regName -and $activeName -and ($regName.ToUpper() -ne $activeName.ToUpper())) { [string]$regName } else { $null }
$partOfDomain = if ($cs) { [bool]$cs.PartOfDomain } else { $false }
$domain = if ($cs -and $cs.Domain) { [string]$cs.Domain } else { 'WORKGROUP' }
$workgroup = if (-not $partOfDomain -and $cs -and $cs.Workgroup) { [string]$cs.Workgroup } else { $null }

$dnsDomain = $null
$nic = Get-CimInstance -ClassName Win32_NetworkAdapterConfiguration -Filter 'IPEnabled=True' -ErrorAction SilentlyContinue | Where-Object { $_.DNSDomain } | Select-Object -First 1
if ($nic -and $nic.DNSDomain) { $dnsDomain = [string]$nic.DNSDomain }

[PSCustomObject]@{
  hostname = $hostname
  pending_hostname = $pending
  part_of_domain = $partOfDomain
  domain = $domain
  workgroup = $workgroup
  dns_domain = $dnsDomain
} | ConvertTo-Json -Depth 3 -Compress
"#;

        let out = shell::run_powershell(script)?;
        if !out.success {
            return Err(format!("Không thể đọc thông tin tên PC / Domain: {}", out.stderr));
        }

        serde_json::from_str::<ComputerIdentity>(&out.stdout)
            .map_err(|e| format!("Lỗi đọc dữ liệu định danh máy: {}", e))
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đọc tên PC / Domain: {}", e))?
}

#[tauri::command]
pub async fn rename_computer(new_name: String, restart_now: bool) -> Result<ActionResult, String> {
    let started = Instant::now();
    let validated = validate_computer_name(&new_name)?;

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "rename_computer",
            false,
            "Cần chạy công cụ với quyền Administrator để đổi tên PC.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Thiếu quyền quản trị (elevated).".to_string(),
            }],
            started,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
$newName = $env:QA_NEW_PC_NAME
$doRestart = ($env:QA_RESTART_NOW -eq 'true')
if ($doRestart) {
  Rename-Computer -NewName $newName -Force -Restart
} else {
  Rename-Computer -NewName $newName -Force
}
"#;
        let restart_flag = if restart_now { "true" } else { "false" };
        let out = shell::run_powershell_with_env(
            script,
            &[("QA_NEW_PC_NAME", &validated), ("QA_RESTART_NOW", restart_flag)],
        )?;

        if out.success {
            let msg = if restart_now {
                format!("Đã đổi tên máy thành `{}`. Máy sẽ khởi động lại để áp dụng.", validated)
            } else {
                format!(
                    "Đã đổi tên máy thành `{}`. Vui lòng khởi động lại máy để áp dụng tên mới.",
                    validated
                )
            };
            steps.push(StepResult {
                label: format!("Đổi tên PC sang `{}`", validated),
                status: "success".to_string(),
                detail: if restart_now {
                    "Đã gửi lệnh khởi động lại máy.".to_string()
                } else {
                    "Chờ khởi động lại để hoàn tất.".to_string()
                },
            });
            Ok(finalize_result("rename_computer", true, msg, steps, started))
        } else {
            let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
            steps.push(StepResult {
                label: format!("Đổi tên PC sang `{}`", validated),
                status: "error".to_string(),
                detail: err.clone(),
            });
            Ok(finalize_result(
                "rename_computer",
                false,
                format!("Đổi tên PC thất bại: {}", err),
                steps,
                started,
            ))
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ đổi tên PC: {}", e))?
}

#[tauri::command]
pub async fn join_domain(
    domain_name: String,
    username: String,
    password: String,
    ou_path: Option<String>,
    new_computer_name: Option<String>,
    restart_now: bool,
) -> Result<ActionResult, String> {
    let started = Instant::now();
    let domain = validate_domain_name(&domain_name)?;
    let user = username.trim().to_string();
    if user.is_empty() {
        return Err("Vui lòng nhập tài khoản Domain (vd: CORP\\admin hoặc admin@corp.local).".to_string());
    }
    if password.is_empty() {
        return Err("Vui lòng nhập mật khẩu tài khoản Domain.".to_string());
    }

    let optional_name = match new_computer_name {
        Some(ref n) if !n.trim().is_empty() => Some(validate_computer_name(n)?),
        _ => None,
    };
    let optional_ou = ou_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    if !shell::is_elevated() {
        return Ok(finalize_result(
            "join_domain",
            false,
            "Cần chạy công cụ với quyền Administrator để Join Domain.".to_string(),
            vec![StepResult {
                label: "Kiểm tra quyền Administrator".to_string(),
                status: "error".to_string(),
                detail: "Thiếu quyền quản trị (elevated).".to_string(),
            }],
            started,
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let mut steps = Vec::new();
        let script = r#"
$domain = $env:QA_DOMAIN_NAME
$user = $env:QA_DOMAIN_USER
$pass = $env:QA_DOMAIN_PASS
$ou = $env:QA_DOMAIN_OU
$newName = $env:QA_DOMAIN_NEW_NAME
$doRestart = ($env:QA_RESTART_NOW -eq 'true')

$secPass = ConvertTo-SecureString $pass -AsPlainText -Force
$cred = New-Object System.Management.Automation.PSCredential($user, $secPass)

$params = @{
  DomainName = $domain
  Credential = $cred
  Force = $true
}
if ($ou) { $params['OUPath'] = $ou }
if ($newName) { $params['NewName'] = $newName }
if ($doRestart) { $params['Restart'] = $true }

Add-Computer @params
"#;
        let restart_flag = if restart_now { "true" } else { "false" };
        let ou_ref = optional_ou.as_deref().unwrap_or("");
        let name_ref = optional_name.as_deref().unwrap_or("");

        let out = shell::run_powershell_with_env(
            script,
            &[
                ("QA_DOMAIN_NAME", &domain),
                ("QA_DOMAIN_USER", &user),
                ("QA_DOMAIN_PASS", &password),
                ("QA_DOMAIN_OU", ou_ref),
                ("QA_DOMAIN_NEW_NAME", name_ref),
                ("QA_RESTART_NOW", restart_flag),
            ],
        )?;

        if out.success {
            let renamed_note = optional_name
                .as_ref()
                .map(|n| format!(" và đổi tên thành `{}`", n))
                .unwrap_or_default();
            let msg = if restart_now {
                format!(
                    "Đã join domain `{}`{} thành công (bởi `{}`). Máy đang khởi động lại...",
                    domain, renamed_note, user
                )
            } else {
                format!(
                    "Đã join domain `{}`{} thành công (bởi `{}`). Vui lòng khởi động lại máy để áp dụng.",
                    domain, renamed_note, user
                )
            };
            steps.push(StepResult {
                label: format!("Join Domain `{}`", domain),
                status: "success".to_string(),
                detail: if restart_now {
                    "Đã gửi lệnh khởi động lại máy.".to_string()
                } else {
                    "Chờ khởi động lại để hoàn tất.".to_string()
                },
            });
            Ok(finalize_result("join_domain", true, msg, steps, started))
        } else {
            let err = if out.stderr.is_empty() { out.stdout } else { out.stderr };
            steps.push(StepResult {
                label: format!("Join Domain `{}`", domain),
                status: "error".to_string(),
                detail: err.clone(),
            });
            Ok(finalize_result(
                "join_domain",
                false,
                format!("Join domain `{}` thất bại: {}", domain, err),
                steps,
                started,
            ))
        }
    })
    .await
    .map_err(|e| format!("Lỗi tác vụ Join Domain: {}", e))?
}

#[tauri::command]
pub fn restart_computer() -> Result<(), String> {
    Command::new("shutdown.exe")
        .args([
            "/r",
            "/t",
            "5",
            "/c",
            "QA AIO Tool: Khoi dong lai may de ap dung ten PC / Domain moi.",
        ])
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể khởi động lại máy: {}", e))
}

#[tauri::command]
pub fn open_system_properties() -> Result<(), String> {
    Command::new("control.exe")
        .arg("sysdm.cpl")
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Không thể mở System Properties (sysdm.cpl): {}", e))
}
