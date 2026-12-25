# Backend API (`apps/api`)

Express + TypeScript + Prisma + MySQL (Phase V0.1).

## Thiết lập nhanh

```bash
# 1. Cài dependencies từ thư mục gốc monorepo
pnpm install

# 2. Tạo file biến môi trường
cp apps/api/.env.example apps/api/.env
# Chỉnh DATABASE_URL và JWT_SECRET trong apps/api/.env

# 3. Build shared types + sinh Prisma Client
pnpm build:shared
pnpm prisma:generate

# 4. Chạy migration lên MySQL & seed tài khoản admin đầu tiên
pnpm prisma:migrate --name init
pnpm prisma:seed

# 5. Chạy dev server
pnpm dev:api
```

API mặc định chạy tại: `http://localhost:3000/api/v1`.

## Kiểm tra nhanh

```bash
# Health check
curl http://localhost:3000/api/v1/health

# Danh sách phần mềm (public)
curl http://localhost:3000/api/v1/softwares

# Kiểm tra bản cập nhật client (public)
curl "http://localhost:3000/api/v1/releases/latest?current=0.1.0&platform=windows-x86_64"

# Đăng nhập admin
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"ChangeMe123!"}'
```
