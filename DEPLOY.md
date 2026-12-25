# Hướng dẫn Deploy VPS & Go-Live (Phase V1.0)

Tài liệu triển khai **Backend API + Admin Web + MySQL + Nginx Reverse Proxy** bằng Docker Compose cho môi trường production.

---

## 1. Chuẩn bị trên VPS

Yêu cầu tối thiểu: Ubuntu 22.04/24.04, 1 vCPU, 1–2 GB RAM, đã cài Docker & Docker Compose v2.

```bash
git clone <repo-url> /opt/it-support-tool
cd /opt/it-support-tool

cp .env.prod.example .env.prod
cp deploy/nginx.conf.example deploy/nginx.conf
```

Chỉnh sửa 2 file trên:
1. **`.env.prod`**: đặt mật khẩu mạnh cho `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `SEED_ADMIN_PASSWORD`, sinh `JWT_SECRET` >= 32 ký tự (`openssl rand -base64 36`), và đặt `CORS_ORIGIN=https://it.congty.vn` (**không** dùng `*`).
2. **`deploy/nginx.conf`**: thay `it.congty.vn` bằng domain thật và bật block HTTPS (`443`) sau khi gắn SSL certificate (Certbot hoặc Cloudflare Origin Cert).

---

## 2. Khởi chạy stack Docker

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Kiểm tra trạng thái các container:
```bash
docker compose -f docker-compose.prod.yml ps
```

---

## 3. Chạy Prisma Migration & Seed tài khoản Admin

Thực hiện 1 lần sau khi `mysql` và `api` đã lên trạng thái `healthy`:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  npx prisma migrate deploy

# Hoặc nếu chưa có thư mục migrations:
# docker compose -f docker-compose.prod.yml --env-file .env.prod exec api npx prisma db push --skip-generate

docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  node -e "import('./dist/db/prisma.js').then(() => console.log('DB OK'))"
```

Tạo tài khoản admin đầu tiên:
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  npx tsx prisma/seed.ts
```

*(Đổi mật khẩu admin hoặc gỡ `SEED_ADMIN_PASSWORD` sau khi đăng nhập thành công.)*

---

## 4. Kiểm tra Healthcheck & Security cơ bản

```bash
# 1. API & MySQL health
curl -fsS https://it.congty.vn/api/v1/health

# 2. Kiểm tra security headers
curl -sI https://it.congty.vn/ | grep -iE 'x-content-type-options|x-frame-options|referrer-policy'

# 3. Kiểm tra không lộ stack trace hoặc GITHUB_PAT
curl -sS https://it.congty.vn/api/v1/does-not-exist
```

---

## 5. Checklist phát hành Desktop Client (`.exe`)

Chi tiết lệnh ký `minisign` xem tại [apps/client/RELEASE_GUIDE.md](apps/client/RELEASE_GUIDE.md).

- [ ] `apps/client/.env`: đổi `VITE_API_BASE_URL` sang `https://it.congty.vn/api/v1`.
- [ ] `apps/client/src-tauri/tauri.conf.json`:
  - [ ] Dán **public key** `minisign` vào `plugins.updater.pubkey`.
  - [ ] Đổi `plugins.updater.endpoints` sang `https://it.congty.vn/api/v1/updater/{{target}}/{{arch}}/{{current_version}}`.
  - [ ] Bật `bundle.createUpdaterArtifacts: true`.
- [ ] Build & ký bộ cài bằng `TAURI_SIGNING_PRIVATE_KEY` (`pnpm --filter @it-tool/client tauri:build`).
- [ ] Upload file `.exe` (NSIS) lên GitHub Releases.
- [ ] Nhập bản release mới trên **Admin Web -> Releases** (kèm toàn bộ chuỗi `signature` từ file `.sig`, bật `is_published`; chỉ bật `force_update` khi thực sự cần bắt buộc nâng cấp).
- [ ] Kiểm thử trên 1 máy Windows 10/11 sạch trước khi phát hành toàn công ty.
