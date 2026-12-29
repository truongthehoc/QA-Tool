use std::path::PathBuf;
use std::process::Command;
use std::sync::OnceLock;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Returns `%APPDATA%\ITSupportTool` (fallback to temp if APPDATA is unavailable).
pub fn app_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("ITSupportTool");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn backups_dir() -> PathBuf {
    let dir = app_data_dir().join("backups");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub struct CmdOutput {
    pub success: bool,
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

/// Runs PowerShell directly in the current process with UTF-8 output and no console window.
pub fn run_powershell_local(script: &str) -> Result<CmdOutput, String> {
    let wrapped = format!(
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); \
         $OutputEncoding = [Console]::OutputEncoding; \
         $ErrorActionPreference = 'Stop'; \
         {}",
        script
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &wrapped,
    ]);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Không thể khởi chạy PowerShell: {}", e))?;

    Ok(CmdOutput {
        success: output.status.success(),
        code: output.status.code(),
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
    })
}

/// Runs PowerShell directly with extra environment variables.
pub fn run_powershell_with_env_local(script: &str, envs: &[(&str, &str)]) -> Result<CmdOutput, String> {
    let wrapped = format!(
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); \
         $OutputEncoding = [Console]::OutputEncoding; \
         $ErrorActionPreference = 'Stop'; \
         {}",
        script
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &wrapped,
    ]);
    for (k, v) in envs {
        cmd.env(k, v);
    }

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Không thể khởi chạy PowerShell: {}", e))?;

    Ok(CmdOutput {
        success: output.status.success(),
        code: output.status.code(),
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
    })
}

/// Runs an executable directly in the current process, hiding its window.
pub fn run_hidden_local(program: &str, args: &[&str]) -> Result<CmdOutput, String> {
    let mut cmd = Command::new(program);
    cmd.args(args);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("Không thể thực thi `{}`: {}", program, e))?;

    Ok(CmdOutput {
        success: output.status.success(),
        code: output.status.code(),
        stdout: String::from_utf8_lossy(&output.stdout).trim().to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
    })
}

/// Runs PowerShell silently. If not elevated on Windows, forwards to the Helper Service (`SYSTEM`).
pub fn run_powershell(script: &str) -> Result<CmdOutput, String> {
    #[cfg(target_os = "windows")]
    if !is_elevated() {
        if let Ok(res) = crate::service::send_request(crate::service::HelperRequestKind::RunPowershell {
            script: script.to_string(),
            envs: Vec::new(),
        }) {
            if res.ok {
                return Ok(CmdOutput {
                    success: res.success,
                    code: res.code,
                    stdout: res.stdout,
                    stderr: res.stderr,
                });
            }
            if let Some(err) = res.error {
                return Err(err);
            }
        }
    }
    run_powershell_local(script)
}

/// Runs PowerShell silently with extra environment variables. Forwards to Helper Service when not elevated.
pub fn run_powershell_with_env(script: &str, envs: &[(&str, &str)]) -> Result<CmdOutput, String> {
    #[cfg(target_os = "windows")]
    if !is_elevated() {
        let env_vec = envs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        if let Ok(res) = crate::service::send_request(crate::service::HelperRequestKind::RunPowershell {
            script: script.to_string(),
            envs: env_vec,
        }) {
            if res.ok {
                return Ok(CmdOutput {
                    success: res.success,
                    code: res.code,
                    stdout: res.stdout,
                    stderr: res.stderr,
                });
            }
            if let Some(err) = res.error {
                return Err(err);
            }
        }
    }
    run_powershell_with_env_local(script, envs)
}

/// Runs an executable with arguments directly (no shell interpolation), hiding its window.
/// Forwards to Helper Service when not elevated on Windows.
pub fn run_hidden(program: &str, args: &[&str]) -> Result<CmdOutput, String> {
    #[cfg(target_os = "windows")]
    if !is_elevated() {
        let arg_vec = args.iter().map(|s| s.to_string()).collect();
        if let Ok(res) = crate::service::send_request(crate::service::HelperRequestKind::RunHidden {
            program: program.to_string(),
            args: arg_vec,
        }) {
            if res.ok {
                return Ok(CmdOutput {
                    success: res.success,
                    code: res.code,
                    stdout: res.stdout,
                    stderr: res.stderr,
                });
            }
            if let Some(err) = res.error {
                return Err(err);
            }
        }
    }
    run_hidden_local(program, args)
}

/// Checks if the current process has Administrator privileges on Windows (cached once per process).
pub fn is_elevated() -> bool {
    static CACHED: OnceLock<bool> = OnceLock::new();
    *CACHED.get_or_init(|| {
        #[cfg(target_os = "windows")]
        {
            if let Ok(out) = run_hidden_local("net.exe", &["session"]) {
                return out.success;
            }
            false
        }
        #[cfg(not(target_os = "windows"))]
        {
            false
        }
    })
}
