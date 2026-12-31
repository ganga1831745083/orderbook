import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware } from '../auth.js';
import { writeLog } from '../audit.js';

const router = Router();
router.use(authMiddleware);

function profileOf(u) {
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    contact_name: u.contact_name || '',
    phone: u.phone || '',
    address: u.address || '',
    note: u.note || '',
    role: u.role,
    points_available: Number(u.points_available || 0),
    points_frozen: Number(u.points_frozen || 0)
  };
}

router.get('/', async (req, res, next) => {
  try {
    const u = await queryOne(
      `SELECT id, username, display_name, contact_name, phone, address, note, role, points_available, points_frozen
       FROM dbo.users WHERE id = @id`,
      { id: req.user.id }
    );
    if (!u) return res.status(404).json({ error: '用户不存在' });
    res.json({ profile: profileOf(u) });
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const { display_name, contact_name, phone, address, note } = req.body || {};
    const reqDb = (await getPool()).request();
    reqDb.input('id', sql.Int, req.user.id);
    reqDb.input('display_name', sql.NVarChar(100), String(display_name || '').trim() || req.user.display_name);
    reqDb.input('contact_name', sql.NVarChar(100), contact_name ? String(contact_name).trim().slice(0, 100) : null);
    reqDb.input('phone', sql.NVarChar(30), phone ? String(phone).trim().slice(0, 30) : null);
    reqDb.input('address', sql.NVarChar(300), address ? String(address).trim().slice(0, 300) : null);
    reqDb.input('note', sql.NVarChar(500), note ? String(note).trim().slice(0, 500) : null);
    const result = await reqDb.query(`UPDATE dbo.users SET
      display_name=@display_name, contact_name=@contact_name, phone=@phone, address=@address, note=@note
      OUTPUT INSERTED.* WHERE id=@id`);
    res.json({ profile: profileOf(result.recordset[0]) });
  } catch (err) {
    next(err);
  }
});

function normalizeTemplateItems(items) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
  const out = {};
  const keys = Object.keys(items);
  if (!keys.length || keys.length > 100) return null;
  for (const k of keys) {
    const pid = Number(k);
    const qty = Number(items[k]);
    if (!Number.isInteger(pid) || pid <= 0) return null;
    if (!Number.isInteger(qty) || qty <= 0 || qty > 99999) return null;
    out[pid] = qty;
  }
  return out;
}

// 常用采购清单：最多 20 个，每个最多 100 行
router.get('/templates', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT TOP 20 id, name, items, created_at, updated_at
       FROM dbo.order_templates WHERE user_id = @uid ORDER BY updated_at DESC`,
      { uid: req.user.id }
    );
    const items = result.recordset.map((r) => {
      let parsed = {};
      try { parsed = JSON.parse(r.items); } catch {}
      const lines = Object.keys(parsed || {});
      return {
        id: r.id, name: r.name,
        items: parsed,
        kinds: lines.length,
        qty: lines.reduce((s, k) => s + Number(parsed[k] || 0), 0),
        created_at: r.created_at, updated_at: r.updated_at
      };
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 50);
    if (!name) return res.status(400).json({ error: '请输入清单名称' });
    const items = normalizeTemplateItems(req.body?.items);
    if (!items) return res.status(400).json({ error: '清单内容须为 {商品ID: 数量}，且不超过 100 行' });
    const countRes = await queryOne('SELECT COUNT(*) AS cnt FROM dbo.order_templates WHERE user_id = @uid', { uid: req.user.id });
    if (Number(countRes.cnt) >= 20) {
      return res.status(400).json({ error: '常用清单最多保存 20 个，请先删除不再使用的' });
    }
    const pool = await getPool();
    const r = pool.request();
    r.input('uid', sql.Int, req.user.id);
    r.input('name', sql.NVarChar(50), name);
    r.input('items', sql.NVarChar(sql.MAX), JSON.stringify(items));
    const result = await r.query(`INSERT INTO dbo.order_templates (user_id, name, items)
      OUTPUT INSERTED.id, INSERTED.name, INSERTED.created_at VALUES (@uid, @name, @items)`);
    res.status(201).json({ template: result.recordset[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/templates/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const result = await query(
      'DELETE FROM dbo.order_templates OUTPUT INSERTED.id WHERE id = @id AND user_id = @uid',
      { id, uid: req.user.id }
    );
    if (!result.recordset.length) return res.status(404).json({ error: '清单不存在' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/password', async (req, res, next) => {
  try {
    const { old_password, new_password } = req.body || {};
    const oldPwd = String(old_password || '');
    const newPwd = String(new_password || '');
    if (!oldPwd || !newPwd) return res.status(400).json({ error: '请输入原密码和新密码' });
    if (newPwd.length < 6) return res.status(400).json({ error: '新密码至少 6 位' });
    if (newPwd.length > 64) return res.status(400).json({ error: '新密码最长 64 位' });
    if (newPwd === oldPwd) return res.status(400).json({ error: '新密码不能与原密码相同' });
    const row = await queryOne('SELECT id, password_hash FROM dbo.users WHERE id = @id', { id: req.user.id });
    if (!row) return res.status(404).json({ error: '用户不存在' });
    const match = await bcrypt.compare(oldPwd, row.password_hash);
    if (!match) return res.status(400).json({ error: '原密码不正确' });
    const hash = await bcrypt.hash(newPwd, 10);
    await query('UPDATE dbo.users SET password_hash = @hash WHERE id = @id', { hash, id: req.user.id });
    // 日志写入失败不影响密码修改结果
    try { await writeLog(await getPool(), req, '修改密码', req.user.username, '用户自助修改登录密码'); } catch {}
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/points', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT p.*, o.order_no FROM dbo.point_entries p
       LEFT JOIN dbo.orders o ON o.id = p.order_id
       WHERE p.user_id = @id ORDER BY p.id DESC`,
      { id: req.user.id }
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

export default router;
