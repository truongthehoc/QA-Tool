# Hướng dẫn phát hành & ký Auto-Update (Minisign)

Tài liệu vận hành ngắn cho **Phase V0.8 (Auto-Update & Private Assets)**.

---

## 1. Sinh cặp key `minisign` (chỉ làm 1 lần)

Chạy lệnh sau tại máy dev bảo mật:

```powershell
pnpm --filter @it-tool/client tauri signer generate -w "$HOME\.tauri\it-tool.key"
```

Lệnh này tạo ra 2 file:
- `it-tool.key` (**PRIVATE KEY**): tuyệt đối **không** commit vào git, chỉ giữ ở máy build/CI.
- `it-tool.key.pub` (**PUBLIC KEY**): dán nội dung vào cấu hình Tauri.

---

## 2. Cấu hình `tauri.conf.json` trước khi build bản phát hành

Mở [apps/client/src-tauri/tauri.conf.json](file:///d:/Code/QA-Tool/apps/client/src-tauri/tauri.conf.json):

1. Dán nội dung của `it-tool.key.pub` vào `plugins.updater.pubkey`.
2. Đổi `plugins.updater.endpoints` sang domain API VPS thật (phải dùng `https://` ở production) và **xóa dòng `"dangerousInsecureTransportProtocol": true`**:
   ```json
   "endpoints": [
     "https://api.congty.vn/api/v1/updater/{{target}}/{{arch}}/{{current_version}}"
   ]
   ```
3. Đổi `bundle.createUpdaterArtifacts` từ `false` -> **`true`**.
4. Cập nhật `version` (vd `0.4.0`) trong cả `tauri.conf.json`, `Cargo.toml`, và `package.json`.

---

## 3. Build & ký bộ cài

Đặt biến môi trường chứa **Private Key** rồi chạy build:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\it-tool.key" -Raw
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<mat-khau-luc-tao-key>"
pnpm --filter @it-tool/client tauri:build
```

Kết quả tại `apps/client/src-tauri/target/release/bundle/nsis/`:
- `IT Support Tool_0.4.0_x64-setup.exe` (file bộ cài)
- `IT Support Tool_0.4.0_x64-setup.exe.sig` (chữ ký `minisign` base64)

Tính thêm SHA-256 (tùy chọn nhưng khuyến nghị):
```powershell
Get-FileHash "apps\client\src-tauri\target\release\bundle\nsis\IT Support Tool_0.4.0_x64-setup.exe" -Algorithm SHA256
```

---

## 4. Upload lên GitHub Releases

1. Vào repo tài nguyên (vd `IT-tool-assets`) -> **Releases -> Create a new release**.
2. Tạo tag mới, vd `client-v0.4.0`.
3. Kéo thả file `IT Support Tool_0.4.0_x64-setup.exe` (và `.sig` nếu muốn lưu kèm) -> **Publish release**.
4. Chuột phải vào file `.exe` -> **Copy link address** để lấy `download_url`.

---

## 5. Nhập bản phát hành mới trên Admin Web (`ReleasesPage`)

Mở **Admin Web -> Releases** (`http://localhost:5173/releases`) -> bấm **Thêm release**:

| Trường | Giá trị mẫu |
| :--- | :--- |
| **Version** | `0.4.0` *(đúng chuẩn SemVer, lớn hơn bản client hiện tại)* |
| **Platform** | `windows-x86_64` |
| **Download URL** | link HTTPS trực tiếp của file `.exe` trên GitHub Releases |
| **Signature** | dán toàn bộ nội dung file `.exe.sig` |
| **SHA-256** | hash 64 ký tự hex chữ thường |
| **Force update** | Tích nếu muốn **khóa UI** bắt buộc user cập nhật ngay |
| **Published** | Bật |
| **Changelog** | Mô tả ngắn các thay đổi hiển thị trên modal cập nhật |

Lưu xong, mọi Desktop Client đang chạy phiên bản cũ sẽ tự phát hiện bản mới khi mở app hoặc khi bấm **Kiểm tra cập nhật**.

---

## 6. Ghi chú về Private GitHub Assets

Nếu repo tài nguyên phần mềm là **Private**:
1. Tạo **Fine-grained Personal Access Token** chỉ có quyền `Contents: Read-only` trên repo đó.
2. Đặt `GITHUB_ASSETS_TOKEN` và `GITHUB_ASSETS_ALLOWED_OWNERS` trong `apps/api/.env`.
3. Trên Admin Web (`Softwares`), tích **Repo GitHub Private (tải qua redirect API)**.
4. API sẽ tự cache URL redirect ngắn hạn (TTL 2 phút) và **không bao giờ** gửi `GITHUB_ASSETS_TOKEN` xuống Desktop Client.
