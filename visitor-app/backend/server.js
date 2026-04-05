const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');

const app  = express();
const PORT = process.env.PORT || 3001;
const DB_PATH = path.join(__dirname, 'visitors.db');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend/public')));

// ── Database (sql.js — pure JavaScript, no compilation needed) ───────────────
let db;

async function initDB() {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS visitors (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      name            TEXT NOT NULL,
      company         TEXT,
      email           TEXT,
      phone           TEXT,
      host            TEXT NOT NULL,
      purpose         TEXT,
      notes           TEXT,
      status          TEXT DEFAULT 'checked_in',
      checked_in_at   TEXT DEFAULT (datetime('now','localtime')),
      checked_out_at  TEXT,
      badge_id        TEXT
    );
    CREATE TABLE IF NOT EXISTS preregistrations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      company      TEXT,
      email        TEXT,
      host         TEXT NOT NULL,
      purpose      TEXT,
      expected_at  TEXT NOT NULL,
      invite_sent  INTEGER DEFAULT 0,
      status       TEXT DEFAULT 'expected',
      created_at   TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS hosts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      department TEXT,
      email      TEXT
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id INTEGER,
      host       TEXT,
      message    TEXT,
      type       TEXT,
      created_at TEXT DEFAULT (datetime('now','localtime'))
    );
  `);

  // Always reset hosts to the correct list
  db.run('DELETE FROM hosts');
  const hosts = [
    ['Thilak',  'Finance',            'thilak@tripgain.com'],
    ['Ramu',    'Product Management', 'ramu@tripgain.com'],
    ['Maneesh', 'Engineering',        'maneesh@tripgain.com'],
    ['Fazil',   'Operations',         'fazil@tripgain.com'],
    ['Kiran',   'HR',                 'kiran@tripgain.com'],
  ];
  hosts.forEach(([name, dept, email]) => {
    db.run('INSERT INTO hosts (name, department, email) VALUES (?,?,?)', [name, dept, email]);
  });

  saveDB();
  console.log('Database ready.');
}

function saveDB() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function query(sql, params = []) {
  try {
    const result = db.exec(sql, params);
    if (!result.length) return [];
    const { columns, values } = result[0];
    return values.map(row => {
      const obj = {};
      columns.forEach((col, i) => obj[col] = row[i]);
      return obj;
    });
  } catch (e) { console.error('Query error:', e.message); return []; }
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDB();
}

function genBadgeId() {
  return `VIS-${new Date().getFullYear()}-${String(Math.floor(Math.random()*9000)+1000)}`;
}

// ── Visitors ──────────────────────────────────────────────────────────────────
app.get('/api/visitors', (req, res) => {
  const { status, search, date } = req.query;
  let sql = 'SELECT * FROM visitors WHERE 1=1';
  const params = [];
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  if (search) {
    sql += ' AND (name LIKE ? OR host LIKE ? OR purpose LIKE ? OR company LIKE ?)';
    const s = `%${search}%`;
    params.push(s, s, s, s);
  }
  if (date === 'today')  sql += " AND date(checked_in_at) = date('now','localtime')";
  if (date === 'week')   sql += " AND checked_in_at >= datetime('now','-7 days','localtime')";
  if (date === 'month')  sql += " AND checked_in_at >= datetime('now','-30 days','localtime')";
  sql += ' ORDER BY checked_in_at DESC LIMIT 200';
  res.json(query(sql, params));
});

app.get('/api/visitors/stats', (req, res) => {
  const checkedIn  = query("SELECT COUNT(*) as c FROM visitors WHERE status='checked_in'")[0]?.c || 0;
  const totalToday = query("SELECT COUNT(*) as c FROM visitors WHERE date(checked_in_at)=date('now','localtime')")[0]?.c || 0;
  const expected   = query("SELECT COUNT(*) as c FROM preregistrations WHERE status='expected' AND date(expected_at)=date('now','localtime')")[0]?.c || 0;
  const avgRow     = query("SELECT ROUND(AVG((julianday(checked_out_at)-julianday(checked_in_at))*1440)) as avg FROM visitors WHERE status='checked_out' AND date(checked_in_at)=date('now','localtime')");
  res.json({ checkedIn, totalToday, expected, avgDuration: avgRow[0]?.avg || 0 });
});

app.get('/api/visitors/on-site', (req, res) => {
  res.json(query("SELECT * FROM visitors WHERE status='checked_in' ORDER BY checked_in_at DESC"));
});

app.post('/api/visitors/checkin', (req, res) => {
  const { name, company, email, phone, host, purpose, notes } = req.body;
  if (!name || !host) return res.status(400).json({ error: 'name and host required' });
  const badge_id = genBadgeId();
  run(
    'INSERT INTO visitors (name, company, email, phone, host, purpose, notes, badge_id) VALUES (?,?,?,?,?,?,?,?)',
    [name, company||'', email||'', phone||'', host, purpose||'', notes||'', badge_id]
  );
  const newVisitor = query('SELECT * FROM visitors ORDER BY id DESC LIMIT 1')[0];
  run('INSERT INTO notifications (visitor_id, host, message, type) VALUES (?,?,?,?)',
    [newVisitor.id, host, `${name} has arrived for ${host}`, 'arrival']);
  res.json({ id: newVisitor.id, badge_id, message: 'Checked in successfully' });
});

app.patch('/api/visitors/:id/checkout', (req, res) => {
  const { id } = req.params;
  const visitor = query('SELECT * FROM visitors WHERE id=?', [id])[0];
  if (!visitor) return res.status(404).json({ error: 'Visitor not found' });
  run("UPDATE visitors SET status='checked_out', checked_out_at=datetime('now','localtime') WHERE id=?", [id]);
  run('INSERT INTO notifications (visitor_id, host, message, type) VALUES (?,?,?,?)',
    [id, visitor.host, `${visitor.name} has checked out`, 'checkout']);
  res.json({ message: 'Checked out successfully' });
});

// ── Pre-registrations ─────────────────────────────────────────────────────────
app.get('/api/preregistrations', (req, res) => {
  res.json(query('SELECT * FROM preregistrations ORDER BY expected_at ASC'));
});

app.post('/api/preregistrations', (req, res) => {
  const { name, company, email, host, purpose, expected_at, invite_sent } = req.body;
  if (!name || !host || !expected_at) return res.status(400).json({ error: 'name, host, expected_at required' });
  run('INSERT INTO preregistrations (name, company, email, host, purpose, expected_at, invite_sent) VALUES (?,?,?,?,?,?,?)',
    [name, company||'', email||'', host, purpose||'', expected_at, invite_sent ? 1 : 0]);
  const newReg = query('SELECT * FROM preregistrations ORDER BY id DESC LIMIT 1')[0];
  res.json({ id: newReg.id, message: 'Pre-registered successfully' });
});

app.delete('/api/preregistrations/:id', (req, res) => {
  run('DELETE FROM preregistrations WHERE id=?', [req.params.id]);
  res.json({ message: 'Deleted' });
});

// ── Hosts ─────────────────────────────────────────────────────────────────────
app.get('/api/hosts', (req, res) => {
  res.json(query('SELECT * FROM hosts ORDER BY name'));
});

app.post('/api/hosts', (req, res) => {
  const { name, department, email } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  run('INSERT INTO hosts (name, department, email) VALUES (?,?,?)', [name, department||'', email||'']);
  const newHost = query('SELECT * FROM hosts ORDER BY id DESC LIMIT 1')[0];
  res.json({ id: newHost.id });
});

// ── Notifications ─────────────────────────────────────────────────────────────
app.get('/api/notifications', (req, res) => {
  res.json(query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50'));
});

// ── SPA fallback ──────────────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/public/index.html'));
});

// ── Start ─────────────────────────────────────────────────────────────────────
initDB().then(() => {
  app.listen(PORT, () => console.log(`VisitorDesk running at http://localhost:${PORT}`));
});
