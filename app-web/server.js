const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const Docker = require('dockerode');

const app = express();
const docker = new Docker({ socketPath: '/var/run/docker.sock' });

app.use(express.json());
app.use(express.static(__dirname));

const db = new sqlite3.Database('/tmp/database.sqlite');

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password TEXT, role TEXT DEFAULT 'user')`);
    db.run(`CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, username TEXT, product TEXT, price INTEGER, status TEXT DEFAULT 'Chờ duyệt')`);
    const hash = bcrypt.hashSync('admin123', 10);
    db.run(`INSERT OR IGNORE INTO users (username, password, role) VALUES ('admin', '${hash}', 'admin')`);
});

app.post('/api/register', (req, res) => {
    const hash = bcrypt.hashSync(req.body.password, 10);
    db.run(`INSERT INTO users (username, password) VALUES (?, ?)`, [req.body.username, hash], function(err) {
        if (err) return res.status(400).json({ error: "Tài khoản đã tồn tại!" });
        res.json({ success: true });
    });
});

app.post('/api/login', (req, res) => {
    db.get(`SELECT * FROM users WHERE username = ?`, [req.body.username], (err, user) => {
        if (!user || !bcrypt.compareSync(req.body.password, user.password)) 
            return res.status(400).json({ error: "Sai tài khoản hoặc mật khẩu!" });
        res.json({ success: true, role: user.role, username: user.username });
    });
});

app.post('/api/order', (req, res) => {
    const { username, product, price } = req.body;
    db.run(`INSERT INTO orders (username, product, price) VALUES (?, ?, ?)`, [username, product, price], function(err) {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true });
    });
});

// Chỉ Admin mới được xem đơn
app.get('/api/admin/orders', (req, res) => {
    db.all(`SELECT * FROM orders ORDER BY id DESC`, [], (err, rows) => res.json(rows));
});

// Lấy thông số Docker thật
app.get('/api/admin/docker-info', async (req, res) => {
    try {
        const containers = await docker.listContainers();
        const info = await docker.info();
        res.json({
            containers: containers.length,
            ncpu: info.NCPU,
            mem: (info.MemTotal / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.listen(3000, () => console.log('Server chạy cổng 3000'));
