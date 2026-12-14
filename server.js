"use strict";

const path = require("path");
const crypto = require("crypto");
const express = require("express");
const bcrypt = require("bcryptjs");
const Docker = require("dockerode");
const { DatabaseSync } = require("node:sqlite");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DB_PATH = process.env.DB_PATH || "/tmp/database.sqlite";
const SECURE_CONTAINER_NAME = process.env.SECURE_CONTAINER_NAME || "secure-app";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const ROLE_REDIRECTS = {
  employee: "/employee.html",
  hr: "/hr.html",
  security: "/security.html"
};

const sessions = new Map();

/* ------------------------------------------------------------------ */
/* Security headers                                                    */
/* ------------------------------------------------------------------ */

app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-XSS-Protection", "0");
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

/* ------------------------------------------------------------------ */
/* Docker client                                                       */
/* ------------------------------------------------------------------ */

function createDockerClient() {
  const dockerHost = process.env.DOCKER_HOST;

  if (!dockerHost) {
    return new Docker({ socketPath: process.env.DOCKER_SOCKET || "/var/run/docker.sock" });
  }

  if (dockerHost.startsWith("unix://")) {
    return new Docker({ socketPath: dockerHost.slice("unix://".length) });
  }

  try {
    const url = new URL(dockerHost.includes("://") ? dockerHost : `tcp://${dockerHost}`);
    return new Docker({
      host: url.hostname,
      port: Number(url.port || process.env.DOCKER_PORT || 2375),
      protocol: url.protocol === "https:" ? "https" : "http"
    });
  } catch {
    return new Docker({
      host: dockerHost,
      port: Number(process.env.DOCKER_PORT || 2375),
      protocol: "http"
    });
  }
}

const docker = createDockerClient();

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} quá thời gian chờ`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/* ------------------------------------------------------------------ */
/* SQLite                                                              */
/* ------------------------------------------------------------------ */

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    title TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('employee', 'hr', 'security')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    full_name TEXT NOT NULL,
    employee_code TEXT NOT NULL UNIQUE,
    department TEXT NOT NULL,
    position TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'leave', 'remote')),
    attendance_rate INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    work_date TEXT NOT NULL,
    check_in TEXT,
    check_out TEXT,
    UNIQUE(user_id, work_date),
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'company',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS security_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    detail TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info'
      CHECK(severity IN ('info', 'success', 'warning', 'critical')),
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

function seedUser(username, password, fullName, title, role) {
  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
  if (existing) return Number(existing.id);
  const result = db
    .prepare(
      "INSERT INTO users (username, password_hash, full_name, title, role) VALUES (?, ?, ?, ?, ?)"
    )
    .run(username, bcrypt.hashSync(password, 10), fullName, title, role);
  return Number(result.lastInsertRowid);
}

const employeeUserId = seedUser(
  "nhanvien",
  "123",
  "Trần Vĩnh Thịnh",
  "Nhân viên Kinh doanh",
  "employee"
);
const hrUserId = seedUser(
  "admin",
  "admin123",
  "Nguyễn Thị Bích Trâm",
  "HR Manager",
  "hr"
);
seedUser("tram", "123", "Nguyễn Thị Bích Trâm", "Security Admin", "security");

function seedEmployee(employee) {
  const existing = db
    .prepare("SELECT id FROM employees WHERE employee_code = ?")
    .get(employee.employee_code);
  if (existing) return;
  db.prepare(
    `INSERT INTO employees
      (user_id, full_name, employee_code, department, position, email, status, attendance_rate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    employee.user_id || null,
    employee.full_name,
    employee.employee_code,
    employee.department,
    employee.position,
    employee.email,
    employee.status,
    employee.attendance_rate
  );
}

seedEmployee({
  user_id: hrUserId,
  full_name: "Nguyễn Thị Bích Trâm",
  employee_code: "24IT277",
  department: "Phòng Nhân sự",
  position: "HR Manager",
  email: "tram.nguyen@vku.edu.vn",
  status: "active",
  attendance_rate: 98
});

seedEmployee({
  user_id: employeeUserId,
  full_name: "Trần Vĩnh Thịnh",
  employee_code: "24IT260",
  department: "Phòng Kinh doanh",
  position: "Nhân viên Kinh doanh",
  email: "thinh.tran@vku.edu.vn",
  status: "active",
  attendance_rate: 95
});

seedEmployee({
  full_name: "Nguyễn Hồ Anh Thư",
  employee_code: "24NS061",
  department: "Phòng Marketing",
  position: "Chuyên viên Marketing",
  email: "thu.nguyen@vku.edu.vn",
  status: "active",
  attendance_rate: 92
});

seedEmployee({
  full_name: "Trần Kim Thịnh",
  employee_code: "23IT264",
  department: "Phòng Kỹ thuật",
  position: "Kỹ sư DevOps",
  email: "thinh.tran.kim@vku.edu.vn",
  status: "remote",
  attendance_rate: 97
});

const notificationCount = db.prepare("SELECT COUNT(*) AS total FROM notifications").get();
if (Number(notificationCount.total) === 0) {
  const insertNotification = db.prepare(
    "INSERT INTO notifications (title, body, category) VALUES (?, ?, ?)"
  );
  insertNotification.run(
    "Lịch họp tổng kết quý",
    "Cuộc họp toàn công ty diễn ra lúc 9:00 thứ Sáu tại phòng họp A2. Đề nghị nhân viên có mặt đúng giờ.",
    "meeting"
  );
  insertNotification.run(
    "Cập nhật chính sách bảo mật",
    "Toàn bộ nhân viên cần bật xác thực đa yếu tố (MFA) và không chia sẻ tài khoản nội bộ.",
    "security"
  );
  insertNotification.run(
    "Ngày hội VKU Enterprise 2026",
    "Sự kiện công nghệ thường niên sẽ diễn ra vào ngày 20/12. Đăng ký tham gia trước ngày 18/12.",
    "event"
  );
  insertNotification.run(
    "Nhắc nhở chấm công",
    "Hệ thống ghi nhận giờ vào/ra tự động. Vui lòng chấm vào trước 8:30 và chấm ra sau 17:30.",
    "hr"
  );
}

const auditCount = db.prepare("SELECT COUNT(*) AS total FROM security_audit").get();
if (Number(auditCount.total) === 0) {
  const insertAudit = db.prepare(
    "INSERT INTO security_audit (action, detail, severity, actor) VALUES (?, ?, ?, ?)"
  );
  insertAudit.run("Docker Engine", "Kết nối socket proxy thành công", "success", "System");
  insertAudit.run("Hardening Policy", "secure-app đang dùng appuser, read-only và cap_drop ALL", "success", "System");
  insertAudit.run("Vulnerability Scan", "Trivy mô phỏng: 0 Critical Vulnerabilities", "info", "Security Admin");
  insertAudit.run("Access Control", "Đã kiểm tra phân quyền theo role", "success", "System");
}

/* ------------------------------------------------------------------ */
/* Session helpers                                                     */
/* ------------------------------------------------------------------ */

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    title: user.title,
    role: user.role,
    redirect: ROLE_REDIRECTS[user.role]
  };
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, {
    user: publicUser(user),
    expiresAt: Date.now() + SESSION_TTL_MS
  });
  return token;
}

function getSession(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const session = sessions.get(token);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function requireAuth(req, res, next) {
  const session = getSession(req);
  if (!session) {
    return res.status(401).json({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" });
  }
  req.user = session.user;
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    const session = getSession(req);
    if (!session) {
      return res.status(401).json({ error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn" });
    }
    if (!roles.includes(session.user.role)) {
      return res.status(403).json({ error: "Bạn không có quyền truy cập tài nguyên này" });
    }
    req.user = session.user;
    next();
  };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

/* ------------------------------------------------------------------ */
/* Time helpers (Vietnam timezone)                                     */
/* ------------------------------------------------------------------ */

const VN_TIMEZONE = "Asia/Ho_Chi_Minh";

function vnDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: VN_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function vnTimeLabel(isoString) {
  if (!isoString) return null;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(isoString));
}

function attendanceState(record) {
  if (!record || !record.check_in) return "not_checked_in";
  if (!record.check_out) return "working";
  return "completed";
}

function serializeAttendance(record) {
  const state = attendanceState(record);
  let workMinutes = 0;
  if (record?.check_in) {
    const end = record.check_out ? new Date(record.check_out) : new Date();
    workMinutes = Math.max(0, Math.round((end - new Date(record.check_in)) / 60000));
  }
  return {
    id: record?.id || null,
    date: record?.work_date || vnDateKey(),
    checkIn: record?.check_in || null,
    checkOut: record?.check_out || null,
    checkInLabel: vnTimeLabel(record?.check_in),
    checkOutLabel: vnTimeLabel(record?.check_out),
    state,
    workMinutes
  };
}

/* ------------------------------------------------------------------ */
/* Authentication APIs                                                 */
/* ------------------------------------------------------------------ */

app.post("/api/login", (req, res) => {
  const username = String(req.body?.username || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!username || !password) {
    return res.status(400).json({ error: "Vui lòng nhập tên đăng nhập và mật khẩu" });
  }

  const user = db
    .prepare(
      "SELECT id, username, password_hash, full_name, title, role FROM users WHERE username = ?"
    )
    .get(username);

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Tên đăng nhập hoặc mật khẩu không chính xác" });
  }

  const token = createSession(user);
  res.json({
    token,
    user: publicUser(user),
    redirect: ROLE_REDIRECTS[user.role]
  });
});

app.get("/api/me", requireAuth, (req, res) => {
  res.json({ user: req.user, redirect: ROLE_REDIRECTS[req.user.role] });
});

app.post("/api/logout", requireAuth, (req, res) => {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  sessions.delete(token);
  res.json({ ok: true });
});

/* ------------------------------------------------------------------ */
/* Employee APIs                                                       */
/* ------------------------------------------------------------------ */

app.get("/api/employee/notifications", requireRole("employee"), (req, res) => {
  const notifications = db
    .prepare("SELECT id, title, body, category, created_at FROM notifications ORDER BY id DESC")
    .all();
  res.json({ notifications });
});

app.get(
  "/api/employee/security-summary",
  requireRole("employee"),
  asyncRoute(async (req, res) => {
    try {
      const inspect = await inspectSecureContainer();
      const config = inspect.Config || {};
      const hostConfig = inspect.HostConfig || {};
      const rawUser = String(config.User || "").trim();
      const userNonRoot = rawUser !== "" && rawUser !== "root" && !/^0(:0)?$/.test(rawUser);
      const capDrop = Array.isArray(hostConfig.CapDrop) ? hostConfig.CapDrop.map(String) : [];
      const capDropAll = capDrop.some((capability) => capability.toUpperCase() === "ALL");
      const readonlyRootfs = hostConfig.ReadonlyRootfs === true;
      const securityOpt = Array.isArray(hostConfig.SecurityOpt)
        ? hostConfig.SecurityOpt.map(String)
        : [];
      const noNewPrivileges = securityOpt.some((option) =>
        /no-new-privileges(?::true)?/i.test(option)
      );
      const checks = [
        { label: "Người dùng không phải root", pass: userNonRoot },
        { label: "Hệ thống tệp chỉ đọc", pass: readonlyRootfs },
        { label: "Loại bỏ toàn bộ quyền Linux", pass: capDropAll },
        { label: "Không cấp quyền mới", pass: noNewPrivileges }
      ];

      res.json({
        container: SECURE_CONTAINER_NAME,
        cisScore: 44,
        cisMax: 100,
        passedChecks: checks.filter((check) => check.pass).length,
        totalChecks: checks.length,
        checks,
        status: checks.every((check) => check.pass) ? "Đạt chuẩn" : "Cần kiểm tra",
        checkedAt: new Date().toISOString()
      });
    } catch (error) {
      res.status(503).json({
        container: SECURE_CONTAINER_NAME,
        cisScore: 44,
        cisMax: 100,
        passedChecks: 0,
        totalChecks: 4,
        checks: [],
        status: "Không thể kiểm tra",
        error: dockerErrorMessage(error)
      });
    }
  })
);

app.get("/api/employee/attendance/today", requireRole("employee"), (req, res) => {
  const record = db
    .prepare("SELECT * FROM attendance WHERE user_id = ? AND work_date = ?")
    .get(req.user.id, vnDateKey());
  res.json({ attendance: serializeAttendance(record) });
});

app.post("/api/employee/check-in", requireRole("employee"), (req, res) => {
  const today = vnDateKey();
  const existing = db
    .prepare("SELECT * FROM attendance WHERE user_id = ? AND work_date = ?")
    .get(req.user.id, today);

  if (existing?.check_in) {
    return res.status(409).json({
      error: "Bạn đã check-in hôm nay",
      attendance: serializeAttendance(existing)
    });
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO attendance (user_id, work_date, check_in)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, work_date) DO UPDATE SET check_in = excluded.check_in`
  ).run(req.user.id, today, now);

  const record = db
    .prepare("SELECT * FROM attendance WHERE user_id = ? AND work_date = ?")
    .get(req.user.id, today);

  res.status(201).json({
    message: `Check-in thành công lúc ${vnTimeLabel(now)}`,
    attendance: serializeAttendance(record)
  });
});

app.post("/api/employee/check-out", requireRole("employee"), (req, res) => {
  const today = vnDateKey();
  const record = db
    .prepare("SELECT * FROM attendance WHERE user_id = ? AND work_date = ?")
    .get(req.user.id, today);

  if (!record?.check_in) {
    return res.status(409).json({ error: "Bạn chưa check-in hôm nay" });
  }
  if (record.check_out) {
    return res.status(409).json({
      error: "Bạn đã check-out hôm nay",
      attendance: serializeAttendance(record)
    });
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE attendance SET check_out = ? WHERE id = ?").run(now, record.id);
  const updated = db.prepare("SELECT * FROM attendance WHERE id = ?").get(record.id);

  res.json({
    message: `Check-out thành công lúc ${vnTimeLabel(now)}`,
    attendance: serializeAttendance(updated)
  });
});

/* ------------------------------------------------------------------ */
/* HR APIs                                                             */
/* ------------------------------------------------------------------ */

app.get("/api/hr/dashboard", requireRole("hr"), (req, res) => {
  const employees = db
    .prepare(
      `SELECT id, full_name, employee_code, department, position, email, status, attendance_rate
       FROM employees ORDER BY id ASC`
    )
    .all();

  const total = employees.length;
  const active = employees.filter((item) => item.status === "active").length;
  const remote = employees.filter((item) => item.status === "remote").length;
  const leave = employees.filter((item) => item.status === "leave").length;
  const avgAttendance = total
    ? Math.round(employees.reduce((sum, item) => sum + item.attendance_rate, 0) / total)
    : 0;

  const departmentMap = new Map();
  for (const employee of employees) {
    departmentMap.set(employee.department, (departmentMap.get(employee.department) || 0) + 1);
  }

  const departments = [...departmentMap.entries()].map(([name, count]) => ({ name, count }));

  res.json({
    employees,
    summary: {
      total,
      active,
      remote,
      leave,
      presentToday: active + remote,
      avgAttendance
    },
    trend: [
      { label: "T2", value: 94 },
      { label: "T3", value: 97 },
      { label: "T4", value: 92 },
      { label: "T5", value: 98 },
      { label: "T6", value: 96 },
      { label: "T7", value: 88 },
      { label: "CN", value: 90 }
    ],
    departments
  });
});

app.post("/api/hr/employees", requireRole("hr"), (req, res) => {
  const fullName = String(req.body?.full_name || "").trim();
  const employeeCode = String(req.body?.employee_code || "").trim().toUpperCase();
  const department = String(req.body?.department || "").trim();
  const position = String(req.body?.position || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const status = String(req.body?.status || "active").trim().toLowerCase();
  const attendanceRate = Number(req.body?.attendance_rate);

  if (
    !fullName ||
    !employeeCode ||
    !department ||
    !position ||
    !email ||
    !["active", "remote", "leave"].includes(status) ||
    !Number.isInteger(attendanceRate) ||
    attendanceRate < 0 ||
    attendanceRate > 100
  ) {
    return res.status(400).json({ error: "Thông tin nhân viên không hợp lệ" });
  }

  try {
    const result = db.prepare(
      `INSERT INTO employees
        (full_name, employee_code, department, position, email, status, attendance_rate)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(fullName, employeeCode, department, position, email, status, attendanceRate);

    res.status(201).json({
      employee: db.prepare(
        `SELECT id, full_name, employee_code, department, position, email, status, attendance_rate
         FROM employees WHERE id = ?`
      ).get(result.lastInsertRowid)
    });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.status(409).json({ error: "Mã nhân viên hoặc email đã tồn tại" });
    }
    throw error;
  }
});

app.put("/api/hr/employees/:id/status", requireRole("hr"), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || "").trim().toLowerCase();

  if (!Number.isInteger(id) || id <= 0 || !["active", "remote", "leave"].includes(status)) {
    return res.status(400).json({ error: "Trạng thái nhân viên không hợp lệ" });
  }

  const result = db.prepare("UPDATE employees SET status = ? WHERE id = ?").run(status, id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Không tìm thấy nhân viên" });
  }

  res.json({
    employee: db.prepare(
      `SELECT id, full_name, employee_code, department, position, email, status, attendance_rate
       FROM employees WHERE id = ?`
    ).get(id)
  });
});

/* ------------------------------------------------------------------ */
/* Security / Docker APIs                                              */
/* ------------------------------------------------------------------ */

function dockerErrorMessage(error) {
  if (error?.code === "ENOENT") return "Không tìm thấy Docker Socket";
  if (error?.code === "EACCES") return "Không có quyền truy cập Docker Socket";
  if (error?.statusCode === 403) return "Docker Socket Proxy từ chối quyền truy cập";
  return error?.message || "Không thể kết nối Docker Engine";
}

app.get(
  "/api/admin/docker-info",
  requireRole("security"),
  asyncRoute(async (req, res) => {
    try {
      const [info, containers, images] = await withTimeout(
        Promise.all([
          docker.info(),
          docker.listContainers({ all: true }),
          docker.listImages()
        ]),
        8000,
        "Docker Engine"
      );

      const running = containers.filter((container) => container.State === "running").length;
      const stopped = containers.length - running;

      res.json({
        connected: true,
        containers: running,
        totalContainers: containers.length,
        stoppedContainers: stopped,
        images: images.length,
        os: info.OperatingSystem || "Linux",
        kernel: info.KernelVersion || null,
        serverVersion: info.ServerVersion || null,
        architecture: info.Architecture || null,
        cpus: info.NCPU || null,
        memory: info.MemTotal || null,
        status: running > 0 ? "Healthy" : "Degraded",
        checkedAt: new Date().toISOString()
      });
    } catch (error) {
      res.status(200).json({
        connected: false,
        containers: 0,
        totalContainers: 0,
        stoppedContainers: 0,
        images: 0,
        os: "Không xác định",
        kernel: null,
        serverVersion: null,
        architecture: null,
        cpus: null,
        memory: null,
        status: "Offline",
        error: dockerErrorMessage(error),
        checkedAt: new Date().toISOString()
      });
    }
  })
);

app.get(
  "/api/admin/container-inventory",
  requireRole("security"),
  asyncRoute(async (req, res) => {
    try {
      const containers = await withTimeout(
        docker.listContainers({ all: true }),
        8000,
        "Docker Containers"
      );

      res.json({
        connected: true,
        containers: containers.map((container) => ({
          id: String(container.Id || "").slice(0, 12),
          names: (container.Names || []).map((name) => name.replace(/^\/+/, "")),
          image: container.Image || "",
          state: container.State || "unknown",
          status: container.Status || "",
          createdAt: container.Created ? new Date(container.Created * 1000).toISOString() : null
        })),
        checkedAt: new Date().toISOString()
      });
    } catch (error) {
      res.status(503).json({
        connected: false,
        containers: [],
        error: dockerErrorMessage(error),
        checkedAt: new Date().toISOString()
      });
    }
  })
);

app.get("/api/admin/security-events", requireRole("security"), (req, res) => {
  const events = db
    .prepare(
      `SELECT id, action, detail, severity, actor, created_at
       FROM security_audit ORDER BY id DESC LIMIT 100`
    )
    .all();
  res.json({ events });
});

app.post("/api/admin/security-events", requireRole("security"), (req, res) => {
  const action = String(req.body?.action || "").trim();
  const detail = String(req.body?.detail || "").trim();
  const severity = String(req.body?.severity || "info").trim().toLowerCase();

  if (!action || !detail || !["info", "success", "warning", "critical"].includes(severity)) {
    return res.status(400).json({ error: "Sự kiện bảo mật không hợp lệ" });
  }

  const result = db.prepare(
    "INSERT INTO security_audit (action, detail, severity, actor) VALUES (?, ?, ?, ?)"
  ).run(action, detail, severity, req.user.fullName || req.user.username);

  res.status(201).json({
    event: db.prepare(
      `SELECT id, action, detail, severity, actor, created_at
       FROM security_audit WHERE id = ?`
    ).get(result.lastInsertRowid)
  });
});

async function inspectSecureContainer() {
  let containerId = null;

  try {
    const containers = await withTimeout(
      docker.listContainers({ all: true }),
      8000,
      "Docker Containers"
    );
    const target = containers.find((container) =>
      (container.Names || []).some(
        (name) => name.replace(/^\/+/, "") === SECURE_CONTAINER_NAME
      )
    );
    if (target) containerId = target.Id;
  } catch {
    containerId = null;
  }

  if (containerId) {
    return withTimeout(
      docker.getContainer(containerId).inspect(),
      8000,
      "Docker Inspect"
    );
  }

  return withTimeout(
    docker.getContainer(SECURE_CONTAINER_NAME).inspect(),
    8000,
    "Docker Inspect"
  );
}

app.get(
  "/api/admin/security-check",
  requireRole("security"),
  asyncRoute(async (req, res) => {
    try {
      const inspect = await inspectSecureContainer();
      const config = inspect.Config || {};
      const hostConfig = inspect.HostConfig || {};
      const state = inspect.State || {};

      const rawUser = String(config.User || "").trim();
      const user = rawUser || "root";
      const userNonRoot = user !== "root" && !/^0(:0)?$/.test(user);

      const capDrop = Array.isArray(hostConfig.CapDrop) ? hostConfig.CapDrop.map(String) : [];
      const capDropAll = capDrop.some((capability) => capability.toUpperCase() === "ALL");

      const readonlyRootfs = hostConfig.ReadonlyRootfs === true;

      const securityOpt = Array.isArray(hostConfig.SecurityOpt)
        ? hostConfig.SecurityOpt.map(String)
        : [];
      const noNewPrivileges = securityOpt.some((option) =>
        /no-new-privileges(?::true)?/i.test(option)
      );

      const compliant = userNonRoot && readonlyRootfs && capDropAll;
      const name = String(inspect.Name || SECURE_CONTAINER_NAME).replace(/^\/+/, "");

      const checklist = [
        {
          key: "container",
          label: "Container",
          value: name,
          pass: true
        },
        {
          key: "user",
          label: "User",
          value: userNonRoot ? `${user} (Non-root)` : user,
          pass: userNonRoot
        },
        {
          key: "filesystem",
          label: "Filesystem",
          value: readonlyRootfs ? "Read-only" : "Read-write",
          pass: readonlyRootfs
        },
        {
          key: "capabilities",
          label: "Capabilities",
          value: capDropAll
            ? "ALL dropped"
            : capDrop.length
              ? `${capDrop.join(", ")} dropped`
              : "Not dropped",
          pass: capDropAll
        },
        {
          key: "no-new-privileges",
          label: "No-New-Privileges",
          value: noNewPrivileges ? "Enabled" : "Disabled",
          pass: noNewPrivileges
        }
      ];

      res.json({
        found: true,
        checkedAt: new Date().toISOString(),
        container: {
          id: String(inspect.Id || "").slice(0, 12),
          name,
          image: config.Image || null,
          state: state.Status || "unknown",
          startedAt: state.StartedAt || null,
          user,
          userNonRoot,
          readonlyRootfs,
          capDrop,
          capDropAll,
          noNewPrivileges,
          securityOpt,
          privileged: hostConfig.Privileged === true
        },
        checklist,
        cis: {
          score: 44,
          max: 100,
          compliant,
          label: compliant
            ? "Đạt chuẩn CIS Benchmark 44/100"
            : "Chưa đạt chuẩn CIS Benchmark"
        }
      });
    } catch (error) {
      res.status(503).json({
        found: false,
        error: dockerErrorMessage(error),
        message: `Không thể kiểm tra container ${SECURE_CONTAINER_NAME}`
      });
    }
  })
);

app.get(
  "/api/admin/vulnerability-scan",
  requireRole("security"),
  asyncRoute(async (req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));

    res.json({
      target: SECURE_CONTAINER_NAME,
      scanner: "Trivy",
      mode: "simulated",
      status: "clean",
      critical: 0,
      high: 0,
      medium: 2,
      low: 5,
      unknown: 0,
      scannedPackages: 148,
      summary: "0 Critical Vulnerabilities",
      scannedAt: new Date().toISOString()
    });
  })
);

/* ------------------------------------------------------------------ */
/* Static pages                                                        */
/* ------------------------------------------------------------------ */

const staticPages = {
  "/": "index.html",
  "/index.html": "index.html",
  "/employee.html": "employee.html",
  "/hr.html": "hr.html",
  "/security.html": "security.html"
};

for (const [route, file] of Object.entries(staticPages)) {
  app.get(route, (req, res) => {
    res.sendFile(path.join(__dirname, file));
  });
}

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API không tồn tại" });
  }
  res.status(404).sendFile(path.join(__dirname, "index.html"));
});

app.use((error, req, res, next) => {
  console.error("[server]", error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: "Lỗi hệ thống, vui lòng thử lại" });
});

app.listen(PORT, () => {
  console.log(`VKU Enterprise running at http://localhost:${PORT}`);
  console.log("Demo accounts: nhanvien/123 | admin/admin123 | tram/123");
});
