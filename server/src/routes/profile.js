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
    await writeLog((await getPool()).request(), req, '修改密码', req.user.username, '用户自助修改登录密码');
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
