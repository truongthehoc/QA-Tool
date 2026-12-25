# Desktop Client (`apps/client`)

Placeholder cho **Phase V0.3+** (Tauri v2 + Rust + React + TypeScript + Vite).

Sẽ triển khai:
- UAC `requireAdministrator`
- System Info (`sysinfo` + WMI/PowerShell)
- Printer Fix 1-Click (`Spooler`, Registry LAN `0x0000011b` / `0x00000709` / `0x0000007c`)
- Silent Install Queue (`%TEMP%\IT_Tool_Cache`, verify SHA-256, timeout, exit code, Toast)
- Auto-Update (`tauri-plugin-updater`)
