# VKU Access Control Manager

Demo đồ án **Docker Enterprise Security Hardening**: hệ thống quản lý truy cập
doanh nghiệp chạy trên Node.js, Express, SQLite và Dockerode.

## Chức năng

- Đăng nhập / đăng ký với bcryptjs và eye-toggle mật khẩu.
- Tài khoản Admin mặc định: `admin / admin123`.
- Dashboard tổng quan nhân viên, vai trò và audit logs.
- Quản lý nhân viên: thêm, xem, xóa trong SQLite.
- Phân quyền Admin, Manager, Staff.
- Kiểm tra bảo mật Docker thật qua Dockerode.
- Audit logs lưu trong SQLite.

## Chạy ứng dụng

```bash
docker compose up -d --build
```

Mở: http://localhost:3000/

Container `secure-app` chạy bằng user `appuser`, root filesystem read-only,
`cap_drop: ALL`, và `no-new-privileges`. Docker API được giới hạn qua
`docker-socket-proxy`.

## API chính

- `POST /api/login`
- `POST /api/register`
- `GET /api/users`
- `POST /api/users`
- `PUT /api/users/:id/role`
- `DELETE /api/users/:id`
- `GET /api/roles`
- `GET /api/security-check`
- `GET /api/logs`

Database mặc định: `/tmp/database.sqlite`.

## Công cụ quản trị Docker

- Portainer: https://localhost:9443
- Grafana: http://localhost:3001
- Prometheus: http://localhost:9090

## Nhóm thực hiện

| STT | Họ tên | MSSV | Vai trò |
|---|---|---|---|
| 1 | Nguyễn Thị Bích Trâm | 24IT277 | Leader |
| 2 | Nguyễn Hồ Anh Thư | 24NS061 | Member |
| 3 | Trần Kim Thịnh | 23IT264 | Member |
| 4 | Trần Vĩnh Thịnh | 24IT260 | Member |
