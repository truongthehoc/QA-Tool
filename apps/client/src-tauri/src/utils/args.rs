/// Splits a CLI argument string safely into tokens without invoking a shell (`cmd /c`).
/// Supports double-quoted and single-quoted substrings.
pub fn parse_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut in_token = false;

    let chars = input.chars().peekable();
    for ch in chars {
        match quote {
            Some(q) => {
                if ch == q {
                    quote = None;
                } else {
                    current.push(ch);
                }
            }
            None => match ch {
                '"' | '\'' => {
                    quote = Some(ch);
                    in_token = true;
                }
                c if c.is_whitespace() => {
                    if in_token {
                        args.push(std::mem::take(&mut current));
                        in_token = false;
                    }
                }
                c => {
                    current.push(c);
                    in_token = true;
                }
            },
        }
    }

    if in_token || !current.is_empty() {
        args.push(current);
    }

    args
}

/// Builds safe arguments for `msiexec.exe /i <path> ...`, guaranteeing `/qn` and `/norestart`
/// unless the admin already explicitly supplied a quiet flag (`/q`, `/qn`, `/qb`, etc.)
/// or restart flag (`/norestart`, `/forcerestart`, `/promptrestart`).
pub fn build_msi_args(msi_path: &str, extra_silent_args: &str) -> Vec<String> {
    let parsed = parse_args(extra_silent_args);
    let has_quiet = parsed.iter().any(|a| {
        let lower = a.to_ascii_lowercase();
        lower.starts_with("/q") || lower.starts_with("-q")
    });
    let has_restart = parsed.iter().any(|a| {
        let lower = a.to_ascii_lowercase();
        lower == "/norestart"
            || lower == "-norestart"
            || lower == "/forcerestart"
            || lower == "/promptrestart"
    });

    let mut args = vec!["/i".to_string(), msi_path.to_string()];
    if !has_quiet {
        args.push("/qn".to_string());
    }
    if !has_restart {
        args.push("/norestart".to_string());
    }
    args.extend(parsed);
    args
}
