# 🐳 Docker Enterprise-Grade Platform

**Đồ án môn Linux:** Security Hardening & Production-Ready Container Management on Ubuntu Server

## 📋 Tổng quan

Hệ thống Docker cấp doanh nghiệp với đầy đủ biện pháp bảo mật:
- ✅ Security Hardening theo CIS Docker Benchmark v1.6.0 (Score: 44/105)
- ✅ Container bảo mật (non-root, read-only, cap_drop ALL)
- ✅ Monitoring Stack (Prometheus + Grafana + 3 exporters)
- ✅ Secrets Management (HashiCorp Vault)
- ✅ Vulnerability Scanning (Trivy: 29 → 20 CVE)
- ✅ Web UI Management (Portainer)

## 🎯 Mục tiêu

| # | Mục tiêu | Kết quả |
|---|---|---|
| 1 | Hardening Docker daemon | 44/105 CIS |
| 2 | Container non-root | 8/8 |
| 3 | Quản lý secrets | Vault |
| 4 | Monitoring | 6/6 UP |
| 5 | CVE scanning | 29 → 20 |
| 6 | Web UI | Portainer |
| 7 | Uptime | 48+ giờ |
| 8 | Deploy time | < 5 phút |

## 🏗️ Kiến trúc

Ubuntu Server 22.04 LTS
└── Docker Engine 28.1.1 (Hardened)
    ├── secure-app (Node.js, non-root)
    ├── prometheus + grafana
    ├── node-exporter + cadvisor + blackbox
    ├── vault
    └── portainer

## 🚀 Cài đặt

git clone https://github.com/Chamm286/docker-enterprise-platform.git
cd docker-enterprise-platform
chmod +x scripts/*.sh
sudo bash scripts/01-install-docker.sh

## 📊 Kết quả

| Chỉ số | Giá trị |
|---|---|
| CIS Score | 44/105 (+42%) |
| CVE | 29 → 20 (-31%) |
| Containers | 8 |
| Targets UP | 6/6 |

## 👥 Nhóm thực hiện

| STT | Họ tên | MSSV | Vai trò |
|---|---|---|---|
| 1 | Nguyễn Thị Bích Trâm | 24IT277 | Leader |
| 2 | Nguyễn Hồ Anh Thư | 24NS061 | Member |
| 3 | Trần Kim Thịnh | 23IT264 | Member |
| 4 | Trần Vĩnh Thịnh | 24IT260 | Member |

**GVHD:** TS. Hoàng Hữu Đức

## 📄 License

MIT License
