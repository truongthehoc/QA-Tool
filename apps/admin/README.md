# Admin Web (`apps/admin`)

React + TypeScript + Vite + Tailwind CSS v4 (Phase V0.2).

## Chạy môi trường dev

```bash
# 1. Cài dependencies (từ thư mục gốc monorepo)
pnpm install

# 2. Tạo file biến môi trường
cp apps/admin/.env.example apps/admin/.env

# 3. Đảm bảo apps/api đang chạy (mặc định http://localhost:3000/api/v1)
pnpm dev:api

# 4. Khởi động Admin Web (http://localhost:5173)
pnpm dev:admin
```

## Build production

```bash
pnpm build:admin
```
