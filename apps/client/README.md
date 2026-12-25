# Desktop Client (`apps/client`)

Phase **V0.3 (Desktop Client Core)** — Tauri v2 + Rust + React + TypeScript + Vite.

## Tính năng đã triển khai (V0.3)
- **UAC Elevation:** Cấu hình `src-tauri/windows/app.manifest` với `requestedExecutionLevel level="requireAdministrator"`.
- **Cấu hình & Log cục bộ gọn nhẹ:** Lưu UI theme (`system`/`light`/`dark`) và log xoay vòng tại `%APPDATA%\ITSupportTool\` (không đóng gói sẵn bộ cài).
- **System Info (Rust backend):**
  - Hostname, Windows Version/Edition/Build, Uptime, CPU, RAM (used/total), GPU, Ổ cứng, Card mạng (tên card, IPv4, MAC, trạng thái) qua `sysinfo` + PowerShell/WMI chạy ẩn (`CREATE_NO_WINDOW`).
- **Printer Fix (1-Click):**
  - Reset Print Spooler & xóa file kẹt trong `C:\Windows\System32\spool\PRINTERS\*`.
  - Backup Registry tự động vào `%APPDATA%\ITSupportTool\backups\reg_<timestamp>\` trước khi áp dụng các khóa sửa lỗi chia sẻ mạng LAN (`0x0000011b`, `0x00000709`, `0x0000007c`, `RpcUseNamedPipeProtocol`).
  - Kiểm tra/bật dịch vụ `Spooler` & `RPCSS`.
  - Nút mở nhanh `Devices & Printers` (`control.exe printers`) và restart nhóm dịch vụ mạng LAN (`LanmanWorkstation`, `LanmanServer`, `FDResPub`, `fdPHost`).
  - Trả log/status từng bước rõ ràng trên UI.
- **Biến môi trường:** Sao chép `.env.example` thành `.env` để cấu hình `VITE_API_BASE_URL` (sẽ kết nối tải phần mềm & gửi log trong Phase V0.5).

## Lệnh chạy dev
```bash
pnpm install
pnpm --filter @it-tool/client tauri:dev
```
Hoặc từ thư mục gốc:
```bash
pnpm dev:client
```
(Chỉ chạy giao diện web để preview UI: `pnpm --filter @it-tool/client dev`)

## Build kiểm tra
```bash
pnpm --filter @it-tool/client build
pnpm --filter @it-tool/client tauri:build
```
