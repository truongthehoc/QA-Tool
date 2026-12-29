use serde::{Deserialize, Serialize};

pub const SERVICE_NAME: &str = "QAAioToolHelper";
pub const PIPE_NAME: &str = r"\\.\pipe\QAAioToolHelper";

#[cfg(target_os = "windows")]
const TOKEN_DIR: &str = r"C:\ProgramData\QAAioTool";
#[cfg(target_os = "windows")]
const TOKEN_FILE: &str = r"C:\ProgramData\QAAioTool\service.token";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HelperRequest {
    pub token: String,
    pub kind: HelperRequestKind,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum HelperRequestKind {
    Ping,
    RunPowershell {
        script: String,
        #[serde(default)]
        envs: Vec<(String, String)>,
    },
    RunHidden {
        program: String,
        #[serde(default)]
        args: Vec<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HelperResponse {
    pub ok: bool,
    pub error: Option<String>,
    pub success: bool,
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

impl HelperResponse {
    pub fn err(msg: impl Into<String>) -> Self {
        Self {
            ok: false,
            error: Some(msg.into()),
            success: false,
            code: None,
            stdout: String::new(),
            stderr: String::new(),
        }
    }
}

#[cfg(target_os = "windows")]
fn read_token() -> Option<String> {
    std::fs::read_to_string(TOKEN_FILE)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| s.len() >= 32)
}

/// Sends a single JSON-line request to the privileged Windows Helper Service.
#[cfg(target_os = "windows")]
pub fn send_request(kind: HelperRequestKind) -> Result<HelperResponse, String> {
    use std::fs::OpenOptions;
    use std::io::{BufRead, BufReader, Write};
    use std::time::Duration;

    let token = read_token()
        .ok_or_else(|| "Chưa tìm thấy token của QA AIO Tool Helper Service.".to_string())?;

    let mut file = None;
    for attempt in 0..10 {
        match OpenOptions::new().read(true).write(true).open(PIPE_NAME) {
            Ok(f) => {
                file = Some(f);
                break;
            }
            Err(e) => {
                // ERROR_PIPE_BUSY = 231
                if e.raw_os_error() == Some(231) && attempt < 9 {
                    std::thread::sleep(Duration::from_millis(50));
                    continue;
                }
                return Err(format!("Không thể kết nối Helper Service: {}", e));
            }
        }
    }

    let mut pipe = file.ok_or_else(|| "Helper Service đang bận, vui lòng thử lại.".to_string())?;
    let req = HelperRequest { token, kind };
    let mut payload =
        serde_json::to_string(&req).map_err(|e| format!("Lỗi serialize request: {}", e))?;
    payload.push('\n');

    pipe.write_all(payload.as_bytes())
        .map_err(|e| format!("Lỗi gửi lệnh tới Helper Service: {}", e))?;
    pipe.flush()
        .map_err(|e| format!("Lỗi flush dữ liệu tới Helper Service: {}", e))?;

    let mut reader = BufReader::new(pipe);
    let mut line = String::new();
    reader
        .read_line(&mut line)
        .map_err(|e| format!("Lỗi đọc phản hồi từ Helper Service: {}", e))?;

    if line.trim().is_empty() {
        return Err("Helper Service không trả về dữ liệu.".to_string());
    }

    serde_json::from_str::<HelperResponse>(line.trim())
        .map_err(|e| format!("Phản hồi từ Helper Service không hợp lệ: {}", e))
}

#[cfg(not(target_os = "windows"))]
pub fn send_request(_kind: HelperRequestKind) -> Result<HelperResponse, String> {
    Err("Helper Service chỉ hỗ trợ Windows.".to_string())
}

/// Checks whether the privileged Helper Service is installed, running, and reachable.
pub fn is_helper_available() -> bool {
    #[cfg(target_os = "windows")]
    {
        matches!(send_request(HelperRequestKind::Ping), Ok(res) if res.ok && res.success)
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[cfg(target_os = "windows")]
mod win_service {
    use super::*;
    use crate::utils::shell;
    use std::ffi::OsString;
    use std::sync::mpsc;
    use std::time::Duration;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    use tokio::net::windows::named_pipe::ServerOptions;
    use windows_service::{
        define_windows_service,
        service::{
            ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus,
            ServiceType,
        },
        service_control_handler::{self, ServiceControlHandlerResult},
        service_dispatcher,
    };

    const SERVICE_TYPE: ServiceType = ServiceType::OWN_PROCESS;

    define_windows_service!(ffi_service_main, service_main);

    pub fn start() {
        let _ = service_dispatcher::start(SERVICE_NAME, ffi_service_main);
    }

    fn ensure_token_and_acl() -> Result<String, String> {
        let _ = std::fs::create_dir_all(TOKEN_DIR);

        // Lock down directory: SYSTEM & Administrators full control, Users read-only
        let _ = shell::run_hidden_local(
            "icacls.exe",
            &[
                TOKEN_DIR,
                "/inheritance:r",
                "/grant:r",
                "*S-1-5-18:(OI)(CI)F",
                "/grant:r",
                "*S-1-5-32-544:(OI)(CI)F",
                "/grant:r",
                "*S-1-5-32-545:(OI)(CI)RX",
            ],
        );

        if let Some(existing) = read_token() {
            return Ok(existing);
        }

        // Generate 32-byte cryptographically random hex token via .NET CSPRNG
        let out = shell::run_powershell_local(
            "$b = New-Object byte[] 32; \
             [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); \
             [BitConverter]::ToString($b).Replace('-', '').ToLower()",
        )?;

        let token = out.stdout.trim().to_string();
        if !out.success || token.len() < 32 {
            return Err("Không thể tạo token bảo mật cho Helper Service.".to_string());
        }

        std::fs::write(TOKEN_FILE, &token)
            .map_err(|e| format!("Không thể ghi token file: {}", e))?;

        Ok(token)
    }

    fn execute_request(req: HelperRequest, expected_token: &str) -> HelperResponse {
        if req.token != expected_token {
            return HelperResponse::err("Token xác thực không hợp lệ.");
        }

        match req.kind {
            HelperRequestKind::Ping => HelperResponse {
                ok: true,
                error: None,
                success: true,
                code: Some(0),
                stdout: "pong".to_string(),
                stderr: String::new(),
            },
            HelperRequestKind::RunPowershell { script, envs } => {
                let env_refs: Vec<(&str, &str)> =
                    envs.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
                let res = if env_refs.is_empty() {
                    shell::run_powershell_local(&script)
                } else {
                    shell::run_powershell_with_env_local(&script, &env_refs)
                };
                match res {
                    Ok(out) => HelperResponse {
                        ok: true,
                        error: None,
                        success: out.success,
                        code: out.code,
                        stdout: out.stdout,
                        stderr: out.stderr,
                    },
                    Err(e) => HelperResponse::err(e),
                }
            }
            HelperRequestKind::RunHidden { program, args } => {
                let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
                match shell::run_hidden_local(&program, &arg_refs) {
                    Ok(out) => HelperResponse {
                        ok: true,
                        error: None,
                        success: out.success,
                        code: out.code,
                        stdout: out.stdout,
                        stderr: out.stderr,
                    },
                    Err(e) => HelperResponse::err(e),
                }
            }
        }
    }

    fn run_pipe_server(shutdown_rx: mpsc::Receiver<()>) {
        let expected_token = match ensure_token_and_acl() {
            Ok(t) => t,
            Err(_) => return,
        };

        let rt = match tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .worker_threads(4)
            .build()
        {
            Ok(r) => r,
            Err(_) => return,
        };

        let (stop_tx, mut stop_rx) = tokio::sync::watch::channel(false);
        std::thread::spawn(move || {
            let _ = shutdown_rx.recv();
            let _ = stop_tx.send(true);
        });

        rt.block_on(async move {
            let mut is_first = true;
            loop {
                let server = match ServerOptions::new()
                    .first_pipe_instance(is_first)
                    .reject_remote_clients(true)
                    .create(PIPE_NAME)
                {
                    Ok(s) => s,
                    Err(_) => {
                        tokio::time::sleep(Duration::from_millis(200)).await;
                        continue;
                    }
                };
                is_first = false;

                tokio::select! {
                    res = server.connect() => {
                        if res.is_ok() {
                            let token_clone = expected_token.clone();
                            tokio::spawn(async move {
                                let (read_half, mut write_half) = tokio::io::split(server);
                                let mut reader = BufReader::new(read_half);
                                let mut line = String::new();
                                if reader.read_line(&mut line).await.is_ok() && !line.trim().is_empty() {
                                    let response = match serde_json::from_str::<HelperRequest>(line.trim()) {
                                        Ok(req) => {
                                            tokio::task::spawn_blocking(move || execute_request(req, &token_clone))
                                                .await
                                                .unwrap_or_else(|e| HelperResponse::err(format!("Task panic: {}", e)))
                                        }
                                        Err(e) => HelperResponse::err(format!("Request JSON không hợp lệ: {}", e)),
                                    };

                                    if let Ok(mut json) = serde_json::to_string(&response) {
                                        json.push('\n');
                                        let _ = write_half.write_all(json.as_bytes()).await;
                                        let _ = write_half.flush().await;
                                    }
                                }
                            });
                        }
                    }
                    _ = stop_rx.changed() => {
                        if *stop_rx.borrow() {
                            break;
                        }
                    }
                }
            }
        });
    }

    fn service_main(_arguments: Vec<OsString>) {
        let (shutdown_tx, shutdown_rx) = mpsc::channel();
        let event_handler = move |control_event| -> ServiceControlHandlerResult {
            match control_event {
                ServiceControl::Stop | ServiceControl::Shutdown => {
                    let _ = shutdown_tx.send(());
                    ServiceControlHandlerResult::NoError
                }
                ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
                _ => ServiceControlHandlerResult::NotImplemented,
            }
        };

        let status_handle = match service_control_handler::register(SERVICE_NAME, event_handler) {
            Ok(h) => h,
            Err(_) => return,
        };

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: SERVICE_TYPE,
            current_state: ServiceState::Running,
            controls_accepted: ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });

        run_pipe_server(shutdown_rx);

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: SERVICE_TYPE,
            current_state: ServiceState::Stopped,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });
    }
}

pub fn run_service() {
    #[cfg(target_os = "windows")]
    win_service::start();
}
