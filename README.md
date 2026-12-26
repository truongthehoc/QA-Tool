# QA AIO Tool

Hệ thống công cụ hỗ trợ IT nội bộ gồm:
- **Desktop Client (Tauri v2 + React):** `apps/client`
- **Web Admin (React + Vite):** `apps/admin` — `https://tool.qastories.com/`
- **Backend API (Express + Prisma + MySQL):** `apps/api` — `https://tool.qastories.com/api/v1`
- **Shared types:** `packages/shared`

Tài liệu liên quan:
- Deploy VPS (Docker): [DEPLOY.md](DEPLOY.md)
- Chi tiết ký `minisign` Auto-Update: [apps/client/RELEASE_GUIDE.md](apps/client/RELEASE_GUIDE.md)

---

## Hướng dẫn build & phát hành bản Desktop Client mới (`.exe`)

### Yêu cầu chuẩn bị (chỉ làm 1 lần trên máy build Windows)
- Đã cài **Node.js >= 20**, **pnpm**, **Rust** và **Visual Studio Build Tools (C++ desktop workload)**.
- Đã có cặp key ký `minisign` nằm **ngoài thư mục Git**:
  - Private key: `%USERPROFILE%\.tauri\qa-tool.key` *(sao lưu an toàn, **không bao giờ** commit lên Git)*
  - Public key: `%USERPROFILE%\.tauri\qa-tool.key.pub` *(đã điền sẵn trong `apps/client/src-tauri/tauri.conf.json`)*
- File `apps/client/.env` trỏ đúng về server production:
  ```env
  VITE_API_BASE_URL=https://tool.qastories.com/api/v1
  ```

---

### Bước 1: Tăng version đồng bộ
Chọn version mới lớn hơn bản hiện tại theo chuẩn SemVer (ví dụ `0.3.10` → `0.3.11` hoặc `0.4.0`), rồi cập nhật **đồng bộ** ở 4 chỗ:

1. `apps/client/package.json` → `"version": "0.3.11"`
2. `apps/client/src-tauri/Cargo.toml` → `version = "0.3.11"`
3. `apps/client/src-tauri/tauri.conf.json` → `"version": "0.3.11"`
4. `apps/client/src/App.tsx` → `useState('0.3.11')` *(giá trị fallback hiển thị trước khi Tauri đọc xong version)*

*(Nếu có thay đổi icon trong `apps/client/src-tauri/icons/`, `apps/client/src-tauri/build.rs` đã có sẵn `cargo:rerun-if-changed` nên Cargo sẽ tự nhúng icon mới.)*

---

### Bước 2: Build & ký tự động bằng **CMD**
Mở **Command Prompt (CMD)** và chạy lần lượt:

```cmd
cd /d D:\Code\QA-Tool

:: Tắt app nếu đang chạy ngầm (tránh lỗi Access is denied)
taskkill /F /IM it-support-tool-client.exe

:: Khai báo private key & mật khẩu (không dùng dấu < >)
set TAURI_SIGNING_PRIVATE_KEY=%USERPROFILE%\.tauri\qa-tool.key
set "TAURI_SIGNING_PRIVATE_KEY_PASSWORD=MAT_KHAU_KEY_CUA_BAN"

:: Dọn cache cũ của riêng package client (bảo đảm nhúng đúng icon & code mới)
cargo clean --manifest-path apps\client\src-tauri\Cargo.toml -p it-support-tool-client --release

:: Build bản release + ký minisign tự động
pnpm --filter @it-tool/client exec tauri build
```

Sau khi chạy xong, kiểm tra 2 file sinh ra tại:
```
apps\client\src-tauri\target\release\bundle\nsis\
├── QA AIO Tool_<version>_x64-setup.exe
└── QA AIO Tool_<version>_x64-setup.exe.sig
```

---

### Bước 3: Lấy mã `SHA-256` và `Signature`
Mở **PowerShell** tại `D:\Code\QA-Tool` (thay `<version>` bằng số phiên bản vừa build):

```powershell
# Lấy mã SHA-256 (chữ thường, 64 ký tự hex)
(Get-FileHash "apps\client\src-tauri\target\release\bundle\nsis\QA AIO Tool_<version>_x64-setup.exe" -Algorithm SHA256).Hash.ToLower()

# Xem toàn bộ chuỗi Signature để copy
Get-Content "apps\client\src-tauri\target\release\bundle\nsis\QA AIO Tool_<version>_x64-setup.exe.sig" -Raw
```

---

### Bước 4: Upload lên GitHub Releases
1. Mở **https://github.com/truongthehoc/QA-Tool/releases** → bấm **Draft a new release**.
2. **Choose a tag:** `client-v<version>` (ví dụ `client-v0.3.11`) → **Create new tag**.
3. **Release title:** `QA AIO Tool v<version>`.
4. Kéo thả **2 file** `.exe` và `.exe.sig` vào mục *Attach binaries*.
5. Bấm **Publish release**.
6. Chuột phải vào file **`QA AIO Tool_<version>_x64-setup.exe`** → **Copy link address**.

---

### Bước 5: Khai báo release trên Web Admin
Mở **https://tool.qastories.com/releases** → bấm **Thêm release**:

| Trường | Giá trị |
| :--- | :--- |
| **Version** | `<version>` *(phải lớn hơn bản cũ để client nhận Auto-Update)* |
| **Platform** | `windows-x86_64` |
| **Download URL** | Link trực tiếp vừa copy từ GitHub Releases |
| **Signature** | Toàn bộ chuỗi nội dung trong file `.exe.sig` |
| **SHA-256** | Chuỗi hex 64 ký tự chữ thường ở Bước 3 |
| **Changelog** | Mỗi dòng 1 gạch đầu dòng `- ...` *(hiển thị trực tiếp ở **Nhật ký thay đổi** trên client)* |
| **Published** | Bật |
| **Force update** | Chỉ bật nếu muốn **bắt buộc** mọi client phải nâng cấp ngay |

Bấm **Lưu**. Các máy client sẽ tự phát hiện bản mới **ngay khi mở app** hoặc khi người dùng bấm nút phiên bản góc phải / **Kiểm tra cập nhật** trong mục Cài đặt.

---

### Bước 6: Commit & push code
```cmd
git add .
git commit -m "chore(client): bump version to <version>"
git push origin main
```

---

## Cập nhật Web Admin & Backend API trên VPS (aaPanel)

Khi có thay đổi trong `apps/admin`, `apps/api` hoặc `packages/shared`, chạy script này (qua SSH hoặc aaPanel **Cron → Shell Script → Execute**):

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/www/wwwroot/QA-Tool"
NODE_BIN="/www/server/nodejs/v20.20.2/bin"
export PATH="$NODE_BIN:$PATH"

NPM_PREFIX="$(npm prefix -g)"
NPM_ROOT="$(npm root -g)"
export PATH="$NPM_PREFIX/bin:$PATH"

PNPM_BIN="$NPM_ROOT/pnpm/bin/pnpm.cjs"
if [ -f "$PNPM_BIN" ]; then
  PNPM_CMD="node $PNPM_BIN"
else
  PNPM_CMD="$(command -v pnpm)"
fi

cd "$APP_DIR"
git pull origin main
$PNPM_CMD install --no-frozen-lockfile --filter @it-tool/shared --filter @it-tool/api --filter @it-tool/admin
$PNPM_CMD --filter @it-tool/shared build
$PNPM_CMD --filter @it-tool/api prisma:generate
$PNPM_CMD --filter @it-tool/api build
$PNPM_CMD --filter @it-tool/admin build
$PNPM_CMD --filter @it-tool/api exec prisma db push --skip-generate
chown -R www:www "$APP_DIR/apps/api/dist" "$APP_DIR/apps/admin/dist"
echo "=== DEPLOY HOAN TAT! ==="
```

Sau khi chạy xong: vào **aaPanel → Website → Node.js Project → `QA_AIO_Tool` → Service status → Restart** (nếu có sửa `apps/api`).

---

## Lưu ý & xử lý lỗi thường gặp

- **`Access is denied` khi `cargo clean` hoặc `tauri build`:** ứng dụng `it-support-tool-client.exe` đang chạy ngầm. Chạy `taskkill /F /IM it-support-tool-client.exe` rồi build lại.
- **`The syntax of the command is incorrect` khi `set` mật khẩu có ký tự `@`:** dùng dấu ngoặc kép bọc cả biểu thức: `set "TAURI_SIGNING_PRIVATE_KEY_PASSWORD=..."`.
- **Desktop Client báo *"Không thể kết nối API"*:** kiểm tra `CORS_ORIGIN` trong `/www/wwwroot/QA-Tool/apps/api/.env` trên VPS phải có origin của Tauri:
  ```env
  CORS_ORIGIN=https://tool.qastories.com,http://tauri.localhost,https://tauri.localhost,tauri://localhost
  ```
- **Icon cũ vẫn hiển thị trên Taskbar Windows sau khi cài lại:** bỏ ghim rồi ghim lại app, hoặc chạy `ie4uinit.exe -show`.
- **Không dùng lệnh `pause` trong script cài đặt `.bat`:** vì client chạy script với cửa sổ ẩn (`CREATE_NO_WINDOW`), lệnh `pause` sẽ làm treo cho tới khi hết timeout.
- **Không bao giờ commit** file `qa-tool.key`, `.env`, hoặc mật khẩu thật lên Git.
