# IT Support, Printer & Audio Fix Tool — Technical Specification (`SPEC.md`)

> Tài liệu thiết kế kiến trúc hệ thống (phiên bản nháp v1.1 — bổ sung **Fix âm thanh** và **Gói cài đặt phần mềm**).
> Mục tiêu: công cụ hỗ trợ IT nội bộ siêu nhẹ cho Windows end-user, tách biệt hoàn toàn mã nguồn khỏi kho bộ cài phần mềm.

---

## 1. Tổng quan & Kiến trúc hệ thống

Hệ thống gồm **3 thành phần ứng dụng** + **1 kho tài nguyên tĩnh tách biệt**:

| Thành phần | Đường dẫn | Tech stack | Vai trò |
| :--- | :--- | :--- | :--- |
| **Desktop Client** | `apps/client` | Tauri v2 (Rust) + React + TypeScript + Vite | File `.exe` cho End User. Chạy với quyền Administrator (`requireAdministrator`). Chỉ chứa UI + logic thực thi; **không** đóng gói sẵn bộ cài. |
| **Backend API** | `apps/api` | Node.js + Express + TypeScript + Prisma + MySQL | Quản lý danh mục phần mềm, `silent_args`, `sha256`, release của Client, auth Admin (JWT), và tiếp nhận `install_logs`. |
| **Admin Web** | `apps/admin` | React + TypeScript + Vite | Giao diện web cho IT/Admin: CRUD phần mềm, phát hành release mới, xem log cài đặt/lỗi từ máy trạm. |
| **Kho tài nguyên** | GitHub Repo riêng | GitHub Releases (`.exe`, `.msi`, `.zip`) | Lưu trữ file cài đặt phần mềm và bản build `.exe` của Desktop Client. Backend chỉ lưu direct download URL. |

> **Ghi chú chọn Express thay vì NestJS:** Với quy mô ~10–15 endpoint và deploy gọn trên 1 VPS nhỏ, Express + TypeScript + Zod + Prisma ít boilerplate, khởi động nhanh và dễ bảo trì. Kiến trúc vẫn tách lớp (`routes -> controllers -> services -> prisma`) để chuyển sang NestJS về sau nếu cần.

### 1.1. Sơ đồ luồng dữ liệu (ASCII)

```text
                       +--------------------------+
                       |        Admin Web         |
                       |  (React + TS + Vite)     |
                       +------------+-------------+
                                    | HTTPS + Bearer JWT
                                    v
+------------------+   HTTPS   +----+---------------------+     SQL     +-------------+
|  Desktop Client  | <-------> |       Backend API        | <---------> |    MySQL    |
|  (Tauri v2 .exe) |  Public   | (Node/Express + Prisma)  |             |  (4 tables) |
|  UAC: Admin      |  APIs     +----+---------------------+             +-------------+
+---+--------------+                |
    |                               | (Tùy chọn: chỉ khi repo
    | Tải trực tiếp .exe/.msi/.zip  |  GitHub là Private — lấy
    | (hoặc qua link tạm từ API)    |  pre-signed redirect URL)
    v                               v
+---+-----------------------------------------------------+
|            GitHub Releases (Repo tài nguyên)            |
|  - Bộ cài phần mềm (Chrome, Office, Zalo, Driver...)    |
|  - Bản phát hành Client Tool (IT_Tool_x.y.z.exe + sig)  |
+---------------------------------------------------------+

Local trên máy trạm End User:
  %TEMP%\IT_Tool_Cache\   -> file cài tạm (tự xóa sau khi cài xong)
  %APPDATA%\ITSupportTool\ -> cache config UI + local error log
```

---

## 2. Cấu trúc thư mục Monorepo đề xuất

Sử dụng `pnpm workspaces` để chia sẻ TypeScript types giữa `client`, `admin`, và `api`.

```text
QA-Tool/
├── SPEC.md
├── package.json                  # Scripts gốc: dev, build, lint, typecheck
├── pnpm-workspace.yaml
├── .gitignore
├── .env.example                  # Mẫu biến môi trường gốc (nếu cần)
│
├── packages/
│   └── shared/                   # Types, enums, constants dùng chung
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── software.ts       # SoftwareDTO, InstallerType, InstallStatus
│           ├── release.ts        # ReleaseDTO, UpdateCheckResponse
│           └── log.ts            # InstallLogPayload, ActionType
│
├── apps/
│   ├── api/                      # Backend API (VPS)
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── .env.example
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   ├── migrations/
│   │   │   └── seed.ts           # Tạo tài khoản admin đầu tiên
│   │   └── src/
│   │       ├── server.ts
│   │       ├── app.ts
│   │       ├── config/env.ts
│   │       ├── middlewares/
│   │       │   ├── auth.ts       # Verify JWT + role
│   │       │   ├── validate.ts   # Zod schema validation
│   │       │   ├── rateLimit.ts
│   │       │   └── errorHandler.ts
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   ├── softwares/
│   │       │   ├── releases/
│   │       │   ├── logs/
│   │       │   └── assets/       # Proxy/signed URL nếu repo GitHub Private
│   │       └── utils/logger.ts
│   │
│   ├── admin/                    # Admin Web Dashboard
│   │   ├── package.json
│   │   ├── vite.config.ts
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── main.tsx
│   │       ├── App.tsx
│   │       ├── api/http.ts       # Axios/fetch wrapper + attach JWT
│   │       ├── auth/             # Auth context + ProtectedRoute
│   │       ├── pages/
│   │       │   ├── LoginPage.tsx
│   │       │   ├── SoftwaresPage.tsx
│   │       │   ├── ReleasesPage.tsx
│   │       │   └── LogsPage.tsx
│   │       └── components/
│   │
│   └── client/                   # Desktop Client (.exe — Windows)
│       ├── package.json
│       ├── vite.config.ts
│       ├── tsconfig.json
│       ├── src/                  # React UI
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── services/         # Gọi invoke() Rust & API VPS
│       │   ├── pages/
│       │   │   ├── SystemInfoPage.tsx
│       │   │   ├── SoftwarePage.tsx
│       │   │   ├── PrinterFixPage.tsx
│       │   │   └── SettingsPage.tsx
│       │   └── components/
│       └── src-tauri/            # Rust backend (Tauri v2)
│           ├── Cargo.toml
│           ├── tauri.conf.json   # Cấu hình updater, windows manifest, capabilities
│           ├── build.rs
│           ├── windows/
│           │   └── app.manifest  # requestedExecutionLevel="requireAdministrator"
│           └── src/
│               ├── main.rs
│               ├── lib.rs
│               ├── commands/
│               │   ├── system_info.rs
│               │   ├── installer.rs
│               │   ├── printer_fix.rs
│               │   └── updater.rs
│               └── utils/
│                   ├── cache.rs  # Quản lý %TEMP%\IT_Tool_Cache & cleanup
│                   ├── hash.rs   # SHA-256 streaming verifier
│                   └── logger.rs # Ghi local error log
│
└── deploy/                       # Hỗ trợ deploy VPS (tạo ở Phase 2/4)
    ├── docker-compose.yml        # MySQL + API (+ optional Nginx)
    └── nginx.conf.example
```

---

## 3. Thiết kế Database Schema (MySQL)

- Engine: `InnoDB`, Charset: `utf8mb4`, Collation: `utf8mb4_unicode_ci`.
- Thời gian lưu ở UTC (`DATETIME(3)`).

```sql
-- 1. Tài khoản quản trị (Admin Web)
CREATE TABLE `users` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username`      VARCHAR(64)     NOT NULL,
  `email`         VARCHAR(191)    NULL,
  `password_hash` VARCHAR(255)    NOT NULL,
  `role`          ENUM('admin', 'operator') NOT NULL DEFAULT 'admin',
  `is_active`     TINYINT(1)      NOT NULL DEFAULT 1,
  `last_login_at` DATETIME(3)     NULL,
  `created_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`),
  UNIQUE KEY `uk_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Danh mục phần mềm cài đặt ngầm
CREATE TABLE `softwares` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug`            VARCHAR(100)    NOT NULL,
  `name`            VARCHAR(150)    NOT NULL,
  `category`        VARCHAR(64)     NOT NULL,         -- vd: 'browser', 'office', 'utility', 'driver'
  `description`     VARCHAR(500)    NULL,
  `version`         VARCHAR(64)     NOT NULL,
  `installer_type`  ENUM('exe', 'msi', 'zip') NOT NULL DEFAULT 'exe',
  `download_url`    VARCHAR(1024)   NOT NULL,         -- Direct URL từ GitHub Releases hoặc link hãng
  `is_private_repo` TINYINT(1)      NOT NULL DEFAULT 0, -- 1 nếu cần API lấy signed redirect từ GitHub
  `silent_args`     VARCHAR(500)    NOT NULL DEFAULT '', -- vd: '/S', '/quiet /norestart', '/VERYSILENT /NORESTART'
  `sha256`          CHAR(64)        NULL,             -- Hex lowercase, tùy chọn nhưng khuyến nghị
  `file_size_mb`    DECIMAL(10, 2)  NULL,
  `timeout_seconds` INT UNSIGNED    NOT NULL DEFAULT 600,
  `icon_url`        VARCHAR(1024)   NULL,
  `is_auto_install`     TINYINT(1)    NOT NULL DEFAULT 0, -- 1 = tự kiểm tra, cài/update ngầm khi mở Client (vd: Agent quản lý tài sản)
  `detect_service_name` VARCHAR(128)  NULL,               -- Tên Windows Service để nhận diện đã cài
  `detect_registry_key` VARCHAR(255)  NULL,               -- Tên DisplayName / Uninstall key để đọc trạng thái & DisplayVersion
  `detect_exe_path`     VARCHAR(500)  NULL,               -- Đường dẫn file .exe để check tồn tại & FileVersion
  `sort_order`      INT             NOT NULL DEFAULT 0,
  `is_enabled`      TINYINT(1)      NOT NULL DEFAULT 1,
  `created_by`      BIGINT UNSIGNED NULL,
  `created_at`      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_softwares_slug` (`slug`),
  KEY `idx_softwares_enabled_cat` (`is_enabled`, `category`, `sort_order`),
  KEY `idx_softwares_auto_install` (`is_enabled`, `is_auto_install`),
  CONSTRAINT `fk_softwares_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Phiên bản phát hành của Desktop Client (Auto-Update)
CREATE TABLE `app_releases` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `version`       VARCHAR(32)     NOT NULL,           -- SemVer: vd '0.2.0', '1.0.0'
  `platform`      VARCHAR(32)     NOT NULL DEFAULT 'windows-x86_64',
  `changelog`     TEXT            NULL,
  `download_url`  VARCHAR(1024)   NOT NULL,           -- URL file .exe / updater bundle trên GitHub Releases
  `signature`     TEXT            NULL,               -- Minisign signature cho tauri-plugin-updater
  `sha256`        CHAR(64)        NULL,
  `force_update`  TINYINT(1)      NOT NULL DEFAULT 0,
  `is_published`  TINYINT(1)      NOT NULL DEFAULT 1,
  `published_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `created_by`    BIGINT UNSIGNED NULL,
  `created_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_app_releases_ver_plat` (`version`, `platform`),
  KEY `idx_app_releases_published` (`is_published`, `platform`, `published_at`),
  CONSTRAINT `fk_app_releases_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Nhật ký cài đặt / sửa lỗi từ các máy trạm
CREATE TABLE `install_logs` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `software_id`     BIGINT UNSIGNED NULL,             -- NULL nếu là printer_fix / audio_fix
  `software_name`   VARCHAR(150)    NULL,             -- Snapshot tên phần mềm tại thời điểm cài
  `action_type`     ENUM('install', 'printer_fix', 'audio_fix', 'update') NOT NULL DEFAULT 'install',
  `action_name`     VARCHAR(100)    NULL,             -- vd: 'reset_spooler', 'fix_0x0000011b', 'restart_audio_services'
  `client_version`  VARCHAR(32)     NOT NULL,
  `hostname`        VARCHAR(128)    NOT NULL,
  `os_version`      VARCHAR(128)    NULL,
  `ipv4`            VARCHAR(45)     NULL,
  `status`          ENUM('success', 'reboot_required', 'failed', 'timeout') NOT NULL,
  `exit_code`       INT             NULL,
  `duration_ms`     INT UNSIGNED    NULL,
  `error_message`   TEXT            NULL,
  `created_at`      DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_logs_created_at` (`created_at`),
  KEY `idx_logs_status` (`status`),
  KEY `idx_logs_hostname` (`hostname`),
  KEY `idx_logs_software_id` (`software_id`),
  CONSTRAINT `fk_install_logs_software`
    FOREIGN KEY (`software_id`) REFERENCES `softwares` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Gói cài đặt phần mềm (gom nhiều phần mềm thành 1 gói)
CREATE TABLE `software_bundles` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `slug`        VARCHAR(100)    NOT NULL,
  `name`        VARCHAR(150)    NOT NULL,
  `description` VARCHAR(500)    NULL,
  `icon_url`    VARCHAR(1024)   NULL,
  `sort_order`  INT             NOT NULL DEFAULT 0,
  `is_enabled`  TINYINT(1)      NOT NULL DEFAULT 1,
  `created_by`  BIGINT UNSIGNED NULL,
  `created_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_software_bundles_slug` (`slug`),
  KEY `idx_software_bundles_enabled_sort` (`is_enabled`, `sort_order`),
  CONSTRAINT `fk_software_bundles_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Bảng nối gói cài đặt <-> phần mềm
CREATE TABLE `software_bundle_items` (
  `bundle_id`   BIGINT UNSIGNED NOT NULL,
  `software_id` BIGINT UNSIGNED NOT NULL,
  `sort_order`  INT             NOT NULL DEFAULT 0,
  PRIMARY KEY (`bundle_id`, `software_id`),
  KEY `idx_bundle_items_software_id` (`software_id`),
  CONSTRAINT `fk_bundle_items_bundle`
    FOREIGN KEY (`bundle_id`) REFERENCES `software_bundles` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_bundle_items_software`
    FOREIGN KEY (`software_id`) REFERENCES `softwares` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

---

## 4. Danh sách REST API Endpoints

Base URL: `/api/v1`

### 4.1. Public Endpoints (Desktop Client — không yêu cầu JWT)

| Method | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `GET` | `/health` | Kiểm tra trạng thái API và kết nối MySQL. |
| `GET` | `/softwares` | Lấy danh sách phần mềm đang bật (`is_enabled = 1`). Hỗ trợ query `?category=&q=&auto_install=true`. |
| `GET` | `/softwares/:id/download` | Tùy chọn cho repo Private: API trả HTTP `302` redirect sang pre-signed URL ngắn hạn từ GitHub Releases. |
| `GET` | `/bundles` | Lấy danh sách gói cài đặt đang bật kèm các phần mềm đang bật trong gói (khi chọn gói sẽ mặc định cài tất cả phần mềm trong gói). |
| `GET` | `/releases/latest` | Kiểm tra bản mới nhất theo `?current=0.1.0&platform=windows-x86_64`. Trả thông tin cập nhật + `force_update`. |
| `GET` | `/updater/:target/:arch/:current_version` | Endpoint định dạng chuẩn cho `tauri-plugin-updater` (`204 No Content` nếu đã mới nhất, `200 JSON` nếu có bản mới). |
| `POST` | `/logs` | Client gửi log kết quả cài đặt / printer fix / audio fix (có rate-limit & validate kích thước payload). |

### 4.2. Auth Endpoints

| Method | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `POST` | `/auth/login` | Đăng nhập Admin, trả `access_token` (JWT) và thông tin user. |
| `GET` | `/auth/me` | *(Protected)* Lấy thông tin user đang đăng nhập. |

### 4.3. Protected Endpoints (Admin Web — yêu cầu `Authorization: Bearer <jwt>`)

| Method | Endpoint | Mô tả |
| :--- | :--- | :--- |
| `GET` | `/admin/softwares` | Danh sách toàn bộ phần mềm (kể cả đã tắt), phân trang & lọc. |
| `GET` | `/admin/softwares/:id` | Chi tiết 1 phần mềm. |
| `POST` | `/admin/softwares` | Tạo mới phần mềm. |
| `PATCH` | `/admin/softwares/:id` | Cập nhật thông tin phần mềm (`download_url`, `silent_args`, `sha256`, `is_enabled`, ...). |
| `DELETE` | `/admin/softwares/:id` | Xóa phần mềm (khuyến nghị ưu tiên toggle `is_enabled = 0`). |
| `GET` | `/admin/bundles` | Danh sách gói cài đặt (kèm phần mềm bên trong), phân trang & lọc. |
| `GET` | `/admin/bundles/:id` | Chi tiết 1 gói cài đặt. |
| `POST` | `/admin/bundles` | Tạo gói cài đặt mới + gắn danh sách `software_ids`. |
| `PATCH` | `/admin/bundles/:id` | Cập nhật gói cài đặt / thay đổi danh sách phần mềm trong gói. |
| `DELETE` | `/admin/bundles/:id` | Xóa gói cài đặt (không xóa phần mềm bên trong). |
| `GET` | `/admin/releases` | Danh sách các bản phát hành Client Tool. |
| `POST` | `/admin/releases` | Tạo bản phát hành mới (`version`, `changelog`, `download_url`, `signature`, `force_update`). |
| `PATCH` | `/admin/releases/:id` | Sửa release (vd bật/tắt `is_published`, `force_update`). |
| `DELETE` | `/admin/releases/:id` | Xóa bản phát hành. |
| `GET` | `/admin/logs` | Xem lịch sử cài đặt / lỗi từ máy trạm. Hỗ trợ lọc `?status=&hostname=&action_type=&from=&to=&page=&limit=`. |

---

## 5. Cấu trúc JSON giao tiếp

### 5.1. `GET /api/v1/softwares`
```json
{
  "data": [
    {
      "id": 1,
      "slug": "google-chrome",
      "name": "Google Chrome Enterprise",
      "category": "browser",
      "description": "Trình duyệt Google Chrome bản MSI cài đặt offline",
      "version": "131.0.6778.205",
      "installer_type": "msi",
      "download_url": "https://github.com/<org>/<assets-repo>/releases/download/v1.0/chrome.msi",
      "is_private_repo": false,
      "silent_args": "/qn /norestart",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "file_size_mb": 115.4,
      "timeout_seconds": 300,
      "icon_url": null
    }
  ]
}
```

### 5.2. `GET /api/v1/releases/latest?current=0.1.0&platform=windows-x86_64`
```json
{
  "has_update": true,
  "force_update": false,
  "current_version": "0.1.0",
  "latest": {
    "version": "0.2.0",
    "platform": "windows-x86_64",
    "changelog": "- Fix lỗi Spooler trên Windows 11 24H2\n- Tối ưu tiến độ tải phần mềm",
    "download_url": "https://github.com/<org>/<assets-repo>/releases/download/client-v0.2.0/IT_Tool_0.2.0_x64-setup.exe",
    "sha256": "a1b2c3...",
    "published_at": "2026-12-25T01:00:00.000Z"
  }
}
```

### 5.3. `GET /api/v1/updater/:target/:arch/:current_version` (`tauri-plugin-updater`)
- Đã mới nhất: HTTP `204 No Content`.
- Có bản mới: HTTP `200 OK`:
```json
{
  "version": "0.2.0",
  "notes": "Fix lỗi Spooler trên Windows 11 24H2",
  "pub_date": "2026-12-25T01:00:00.000Z",
  "url": "https://github.com/<org>/<assets-repo>/releases/download/client-v0.2.0/IT_Tool_0.2.0_x64-setup.exe",
  "signature": "<base64-minisign-signature>"
}
```

### 5.4. `POST /api/v1/logs`
```json
{
  "software_id": 1,
  "software_name": "Google Chrome Enterprise",
  "action_type": "install",
  "action_name": null,
  "client_version": "0.2.0",
  "hostname": "PC-KETOAN-05",
  "os_version": "Windows 11 Pro 24H2 (26100)",
  "ipv4": "192.168.1.45",
  "status": "success",
  "exit_code": 0,
  "duration_ms": 18420,
  "error_message": null
}
```
Response: HTTP `201 Created` `{ "id": 1024 }`.

### 5.5. `POST /api/v1/auth/login`
Request:
```json
{
  "username": "admin",
  "password": "********"
}
```
Response:
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "token_type": "Bearer",
  "expires_in": 28800,
  "user": {
    "id": 1,
    "username": "admin",
    "role": "admin"
  }
}
```

### 5.6. Định dạng lỗi chuẩn
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "download_url phải là URL HTTPS hợp lệ",
    "details": []
  }
}
```

---

## 6. Luồng chức năng cốt lõi trên Desktop Client (Rust)

### 6.1. System Info
- Dùng crate `sysinfo` cho CPU, RAM (used/total), Hostname, OS version, Ổ cứng, Network interfaces.
- Dùng PowerShell/WMI (chạy ẩn `CREATE_NO_WINDOW`) để bổ sung những thông tin `sysinfo` thiếu hoặc kém chính xác trên Windows: **GPU name**, **MAC Address** (gắn đúng với card có IPv4 active), **Windows Build/Edition**.
- Chạy song song & cache trong RAM UI, có nút "Làm mới".

### 6.2. Silent Install Queue
Chạy tuần tự từng phần mềm trong hàng đợi để tránh xung đột Windows Installer (`ERROR_INSTALL_ALREADY_RUNNING = 1618`).

```text
[Queue Item]
   │
   ├─ 1. Tạo/dọn thư mục %TEMP%\IT_Tool_Cache\<slug>\
   ├─ 2. Tải stream HTTP (reqwest) -> emit event Tauri progress (%) theo app
   ├─ 3. Nếu server có `sha256` -> tính SHA-256 streaming & so khớp
   │       └─ Lệch hash -> xóa file tạm -> status: failed -> next item
   ├─ 4. Thực thi ngầm theo `installer_type` (có timeout từ `timeout_seconds`):
   │       • .exe : Command::new(exe_path).args(parsed_args)
   │       • .msi : Command::new("msiexec.exe").args(["/i", msi_path, ...parsed_args])
   │       • .zip : giải nén vào subfolder rồi tìm entry installer (hoặc copy tool portable)
   ├─ 5. Kiểm tra Exit Code:
   │       • 0            -> success
   │       • 3010 / 1641  -> reboot_required
   │       • timeout      -> kill process tree -> timeout
   │       • khác         -> failed (kèm exit_code)
   ├─ 6. Xóa file cài tạm trong %TEMP%\IT_Tool_Cache\<slug>\ (kể cả khi lỗi)
   ├─ 7. Ghi local log + gửi POST /api/v1/logs (best-effort, không chặn queue nếu mất mạng)
   └─ 8. Hết queue -> bắn Windows Toast Notification tổng kết (thành công / cần reboot / lỗi)
```

### 6.3. Bộ công cụ Fix lỗi máy in 1-Click
Mỗi nút thực thi 1 hàm Rust riêng, trả về `{ ok, steps: [{ label, status, detail }], message }` để hiển thị rõ trên UI.

1. **Reset Print Spooler & Xóa kẹt lệnh in:**
   - `Stop-Service -Name Spooler -Force` (hoặc Windows Service API).
   - Xóa toàn bộ file trong `C:\Windows\System32\spool\PRINTERS\*`.
   - `Start-Service -Name Spooler`.
2. **Fix lỗi chia sẻ máy in mạng LAN (`0x0000011b`, `0x00000709`, `0x0000007c`):**
   - `HKLM\SYSTEM\CurrentControlSet\Control\Print` → `RpcAuthnLevelPrivacyEnabled = 0` (`REG_DWORD`) — fix `0x0000011b`.
   - `HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\PointAndPrint` → `RestrictDriverInstallationToAdministrators = 0` (`REG_DWORD`) — fix `0x0000007c` / prompt driver.
   - `HKLM\SOFTWARE\Policies\Microsoft\Windows NT\Printers\RPC` → `RpcUseNamedPipeProtocol = 1` (`REG_DWORD`) — hỗ trợ máy in chia sẻ trên Windows 11 22H2+.
   - `HKLM\SYSTEM\CurrentControlSet\Control\Print` → `DnsOnWire = 1` (tùy chọn cho `0x00000709` qua hostname).
   - Tự động restart dịch vụ `Spooler` sau khi áp dụng Registry.
   - *Lưu ý:* Ghi rõ mô tả bảo mật nhẹ trên UI vì các khóa này hạ mức xác thực RPC in ấn trong mạng LAN.
3. **Kiểm tra & sửa dịch vụ máy in:**
   - Đảm bảo `Spooler` có `StartType = Automatic` và `Status = Running`.
   - Kiểm tra thêm dịch vụ phụ thuộc: `RPCSS`.
4. **Tiện ích nhanh:**
   - Mở `Devices & Printers` (`control printers`).
   - Restart nhóm dịch vụ mạng LAN liên quan (`LanmanWorkstation`, `LanmanServer`, `FDResPub`, `fdPHost`).

### 6.4. Bộ công cụ Fix âm thanh 1-Click (Audio Fix)
Mỗi nút thực thi 1 hàm Rust riêng, trả về `{ ok, steps: [{ label, status, detail }], message }` và gửi log `action_type: 'audio_fix'` (best-effort):

1. **Khởi động lại dịch vụ âm thanh (`Audiosrv`, `AudioEndpointBuilder`):**
   - Đảm bảo `StartType = Automatic` cho cả hai dịch vụ.
   - Restart `AudioEndpointBuilder` trước, sau đó `Audiosrv` để khôi phục loa/tai nghe bị mất tiếng hoặc treo dịch vụ.
2. **Quét lại thiết bị âm thanh (`pnputil /scan-devices`):**
   - Phát hiện lại card âm thanh / tai nghe USB / Bluetooth sau khi sleep hoặc lỗi driver.
3. **Chạy Windows Audio Troubleshooter:**
   - Mở `msdt.exe /id AudioPlaybackDiagnostic`.
4. **Tiện ích nhanh:**
   - Mở **Sound Settings** (`ms-settings:sound`), **Sound Control Panel** (`mmsys.cpl`), **Volume Mixer** (`ms-settings:apps-volume`), và **Device Manager** (`devmgmt.msc`).

### 6.5. Auto-Update (`tauri-plugin-updater`)
1. Khi mở app, Client gọi `GET /api/v1/releases/latest?current=<ver>&platform=windows-x86_64`.
2. Nếu `has_update = true`:
   - `force_update = false`: hiện banner/modal cho phép người dùng chọn "Cập nhật ngay" hoặc "Để sau".
   - `force_update = true`: khóa màn hình thao tác chính, chỉ hiển thị nút "Cập nhật ngay" và changelog.
3. Khi người dùng bấm cập nhật, `tauri-plugin-updater` gọi endpoint updater, tải file cài đặt `.exe` từ GitHub Releases, **xác minh chữ ký `minisign`** bằng public key nhúng sẵn trong app, cài đè và khởi động lại app.

### 6.6. Chế độ Offline & Đóng gói bản Offline (`build:offline`)
Hỗ trợ 2 chế độ phát hành từ cùng một mã nguồn:
- **Bản Online (mặc định):** Chỉ chứa `IT_Tool.exe` siêu nhẹ, tải bộ cài từ GitHub Releases khi cần.
- **Bản Offline (đầy đủ để chép USB / cài máy không có Internet):** Đóng gói bằng lệnh `pnpm build:offline`, tạo thư mục `dist-offline/` (và tùy chọn `.zip`):
  ```text
  dist-offline/
  ├── IT_Tool.exe
  ├── README.txt
  └── offline_packages/
      ├── manifest.json            # Sinh từ GET /api/v1/offline-manifest
      ├── google-chrome.msi        # Đặt tên theo <slug>.<installer_type>
      └── winrar.exe
  ```
- **Quy tắc chạy trên Client khi Offline:**
  - Timeout ngắn (`3–5s`) khi gọi API VPS; nếu mất mạng thì chuyển sang badge `Offline Mode`, **không** chặn màn hình kể cả `force_update`.
  - Đọc `offline_packages/manifest.json` (ưu tiên thư mục cạnh `IT_Tool.exe`, sau đó fallback cache `%APPDATA%\ITSupportTool\cache\`).
  - Với mỗi phần mềm trong hàng đợi: kiểm tra `offline_packages/<local_filename>` trước → verify `sha256` (nếu có) → chạy `silent_args` → **không xóa** file gốc trong `offline_packages\`.
  - Log chưa gửi được ghi vào `%APPDATA%\ITSupportTool\pending_logs.jsonl` và đồng bộ bù khi có mạng lại.

### 6.7. Tự động cài đặt & cập nhật ngầm Agent (vd: Agent quản lý tài sản)
Chạy ngầm ở background ngay khi mở `IT_Tool.exe` (không chặn giao diện chính):

1. Lấy danh sách phần mềm có `is_auto_install = true` từ `GET /api/v1/softwares?auto_install=true` (nếu offline → đọc từ `offline_packages/manifest.json` hoặc cache).
2. Với từng Agent, quét phát hiện cục bộ trên Windows:
   - Kiểm tra `detect_registry_key` (`HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall` và `WOW6432Node`) để lấy `DisplayVersion`.
   - Kiểm tra `detect_service_name` (Windows Service có tồn tại / đang chạy không).
   - Kiểm tra `detect_exe_path` (file tồn tại + đọc FileVersion nếu chưa có version từ registry).
3. Ra quyết định:
   - **Chưa cài đặt:** ưu tiên file trong `offline_packages\<local_filename>` hoặc tải từ `download_url` → verify `sha256` → cài ngầm bằng `silent_args` → gửi log `action_type: 'install'`.
   - **Đã cài nhưng version < server (`software.version`):** tải & **cập nhật ngầm** đè lên → gửi log `action_type: 'update'`.
   - **Đã cài và >= server:** bỏ qua (không tải, không làm phiền user).
4. Hiển thị trạng thái gọn trên góc UI (đang kiểm tra / đã cài mới / đã cập nhật / đã là bản mới nhất / lỗi).

---

## 7. Cơ chế bảo mật cơ bản

| Hạng mục | Biện pháp |
| :--- | :--- |
| **Xác thực Admin (JWT)** | Mật khẩu băm bằng `bcrypt` (cost >= 10) hoặc `argon2id`. Access token JWT hết hạn ngắn (vd `8h`), ký bằng `JWT_SECRET` >= 32 bytes từ biến môi trường. Admin Web lưu token trong memory/sessionStorage (hoặc HttpOnly cookie nếu cùng domain qua Nginx). |
| **API hardening** | `helmet`, CORS chỉ cho phép origin của `apps/admin`, rate-limit mạnh cho `/auth/login` và `/logs`, validate mọi input bằng `zod`. |
| **Kho GitHub Private** | **Tuyệt đối không** nhúng GitHub PAT vào Desktop Client. Nếu repo tài nguyên là Private: Client gọi `GET /api/v1/softwares/:id/download`; API dùng fine-grained read-only PAT (lưu trong `.env` trên VPS) gọi GitHub API (`Accept: application/octet-stream`, `redirect: manual`) để lấy pre-signed redirect URL có thời hạn ngắn rồi trả `302` cho Client. Nếu là Public Releases, Client tải thẳng từ URL HTTPS. |
| **An toàn Silent Install** | Chỉ chấp nhận `download_url` HTTPS. Kiểm tra `sha256` nếu có trước khi chạy. Tách `silent_args` thành mảng token (`shell_words`) và gọi `Command::new(exe).args(args)` **trực tiếp**, tránh nối chuỗi qua `cmd /c` để chống command injection. Luôn áp dụng `timeout_seconds` và kill process tree nếu treo. |
| **Chống giả mạo Auto-Update** | Bắt buộc ký release bằng Tauri updater keypair (`minisign`). Private key chỉ giữ ở CI/máy dev bảo mật; Public key nhúng trong `tauri.conf.json`. |
| **Quyền thực thi Windows** | Manifest `requireAdministrator` cho Client; kiểm tra token admin trong Rust trước khi chạy thao tác Registry / Service / xóa spooler. |
| **Bảo vệ dữ liệu log** | Endpoint `POST /logs` không nhận thông tin nhạy cảm (không gửi mật khẩu, token, nội dung file cá nhân); giới hạn độ dài `error_message` (vd 4KB). |

---

## 8. Lộ trình triển khai (V0.1 → V1.0)

| Phase | Phiên bản | Mục tiêu & Deliverables chính | Tiêu chí hoàn thành |
| :--- | :--- | :--- | :--- |
| **Phase 1: Khởi tạo & MVP Backend** | `V0.1` | Khởi tạo monorepo `pnpm`, `packages/shared`, `apps/api` (Express + Prisma + MySQL), migration 4 bảng, seed user admin, API login + CRUD `softwares` + public `GET /softwares` + `POST /logs`. | Test pass toàn bộ endpoints qua Postman/curl; Swagger/collection cơ bản sẵn sàng. |
| **Phase 2: Admin Web MVP** | `V0.2` | `apps/admin` (React + TS + Vite): trang Login, quản lý phần mềm (CRUD, bật/tắt, nhập `silent_args` & `sha256`), quản lý Releases, xem bảng `install_logs` có filter cơ bản. | IT có thể thêm/sửa/bật/tắt phần mềm và xem log trên web mà không đụng DB. |
| **Phase 3: Desktop Client Core** | `V0.3` | `apps/client` (Tauri v2 + React + TS) có UAC `requireAdministrator`: trang **System Info** + trang **Printer Fix 1-Click** (Spooler, Registry LAN `0x0000011b`/`0x00000709`/`0x0000007c`, services, Devices & Printers). | Build `.exe` chạy ổn trên Windows 10/11, sửa lỗi máy in trả log rõ ràng trên UI. |
| **Phase 4: Silent Install Queue** | `V0.5` | Kết nối Client với API VPS: danh sách app, checkbox chọn nhiều, hàng đợi tải ngầm vào `%TEMP%\IT_Tool_Cache` có progress `%`, verify `sha256`, chạy `.exe`/`.msi`/`.zip`, timeout, exit code, cleanup, Windows Toast, gửi `install_logs` về VPS. | Cài đặt thành công hàng đợi 3–5 app thực tế từ GitHub Releases, không hiện popup, log xuất hiện trên Admin Web. |
| **Phase 5: Auto-Update & Private Assets** | `V0.8` | Tích hợp `tauri-plugin-updater` + ký `minisign`, API `/releases/latest` & `/updater/...`, xử lý `force_update`, endpoint `/softwares/:id/download` nếu dùng repo Private. | Nâng version từ `0.7.0` → `0.8.0` tự động thành công trên máy test. |
| **Phase 6: Hardening & Phát hành** | `V1.0` | Docker Compose + Nginx SSL cho VPS, kiểm thử trên Windows 10/11 sạch, rà soát bảo mật/edge cases (mất mạng giữa chừng, app đang chạy khi cài đè, ổ cứng đầy), tài liệu vận hành & hướng dẫn thêm bộ cài mới. | Sẵn sàng triển khai thực tế cho đội IT sử dụng hàng ngày. |
