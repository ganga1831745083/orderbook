import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getPool, queryOne, sql } from '../db.js';
import { signToken, authMiddleware } from '../auth.js';

const router = Router();

// 登录失败限流：同一 IP + 账号在 15 分钟内失败超过 8 次，锁定 5 分钟
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCK_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILS = 8;
const loginFails = new Map();
let lastCleanup = Date.now();

function cleanupLoginFails(now) {
  if (now - lastCleanup < 10 * 60 * 1000) return;
  lastCleanup = now;
  for (const [key, rec] of loginFails) {
    if (now - rec.lastAt > LOGIN_WINDOW_MS) loginFails.delete(key);
  }
}

function isLoginLocked(key) {
  const rec = loginFails.get(key);
  if (!rec) return false;
  const now = Date.now();
  if (rec.count >= LOGIN_MAX_FAILS && now - rec.lastAt < LOGIN_LOCK_MS) return true;
  if (now - rec.lastAt > LOGIN_WINDOW_MS) loginFails.delete(key);
  return false;
}

function recordLoginFail(key) {
  const now = Date.now();
  cleanupLoginFails(now);
  const rec = loginFails.get(key);
  if (!rec || now - rec.lastAt > LOGIN_WINDOW_MS) {
    loginFails.set(key, { count: 1, lastAt: now });
  } else {
    rec.count += 1;
    rec.lastAt = now;
  }
}

function loginKey(req, username) {
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
  return `${ip}|${String(username || '').toLowerCase()}`;
}

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    role: u.role,
    status: u.status,
    points_available: Number(u.points_available || 0),
    points_frozen: Number(u.points_frozen || 0),
    contact_name: u.contact_name || '',
    phone: u.phone || '',
    address: u.address || '',
    note: u.note || ''
  };
}

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: '请输入账号和密码' });
    const key = loginKey(req, username);
    if (isLoginLocked(key)) {
      return res.status(429).json({ error: '登录尝试次数过多，请 5 分钟后再试' });
    }
    const user = await queryOne('SELECT * FROM dbo.users WHERE username = @username', { username });
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      recordLoginFail(key);
      return res.status(401).json({ error: '账号或密码错误' });
    }
    if (user.status === 'disabled') {
      return res.status(403).json({ error: '账号已被停用，请联系管理员' });
    }
    loginFails.delete(key);
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const { username, password, display_name } = req.body || {};
    const u = String(username || '').trim();
    const p = String(password || '');
    if (!/^[A-Za-z0-9_]{3,30}$/.test(u)) {
      return res.status(400).json({ error: '账号需为 3-30 位字母、数字或下划线' });
    }
    if (p.length < 6) {
      return res.status(400).json({ error: '密码至少 6 位' });
    }
    const exists = await queryOne('SELECT id FROM dbo.users WHERE username = @username', { username: u });
    if (exists) return res.status(409).json({ error: '该账号已存在' });

    const hash = await bcrypt.hash(p, 10);
    const reqDb = (await getPool()).request();
    reqDb.input('username', sql.NVarChar(50), u);
    reqDb.input('password_hash', sql.NVarChar(255), hash);
    reqDb.input('display_name', sql.NVarChar(100), String(display_name || '').trim() || u);
    reqDb.input('role', sql.NVarChar(20), 'customer');
    const result = await reqDb.query(`INSERT INTO dbo.users (username, password_hash, display_name, role)
      OUTPUT INSERTED.* VALUES (@username, @password_hash, @display_name, @role)`);
    const user = result.recordset[0];
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authMiddleware, async (req, res, next) => {
  try {
    const user = await queryOne(
      'SELECT id, username, display_name, role, status, created_at, points_available, points_frozen, contact_name, phone, address, note FROM dbo.users WHERE id = @id',
      { id: req.user.id }
    );
    if (!user) return res.status(401).json({ error: '账号不存在' });
    if (user.status === 'disabled') return res.status(403).json({ error: '账号已被停用' });
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.post('/wecom/login', (req, res) => {
  res.status(501).json({ error: '企业微信登录接口已预留，配置 WECOM_* 后可启用' });
});

export default router;
