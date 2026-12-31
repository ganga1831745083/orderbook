import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    role: u.role,
    status: u.status,
    created_at: u.created_at,
    points_available: Number(u.points_available || 0),
    points_frozen: Number(u.points_frozen || 0)
  };
}

router.get('/', async (req, res, next) => {
  try {
    const { role = '', status = '', keyword = '' } = req.query;
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit) || 1000));
    const conditions = ['1=1'];
    const params = {};
    if (role) { conditions.push('role = @role'); params.role = role; }
    if (status) { conditions.push('status = @status'); params.status = status; }
    if (keyword) {
      conditions.push('(username LIKE @kw OR display_name LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    const result = await query(
      `SELECT TOP (@limit) id, username, display_name, role, status, created_at, points_available, points_frozen
       FROM dbo.users WHERE ${conditions.join(' AND ')} ORDER BY id ASC`,
      { ...params, limit }
    );
    res.json({ items: result.recordset.map(publicUser) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/points', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const user = await queryOne('SELECT id, username, display_name, points_available, points_frozen FROM dbo.users WHERE id = @id', { id });
    if (!user) return res.status(404).json({ error: '用户不存在' });
    const result = await query(
      `SELECT p.*, o.order_no FROM dbo.point_entries p
       LEFT JOIN dbo.orders o ON o.id = p.order_id
       WHERE p.user_id = @id ORDER BY p.id DESC`,
      { id }
    );
    res.json({ user: publicUser(user), items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/status', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (status !== 'active' && status !== 'disabled') {
      return res.status(400).json({ error: 'status 须为 active 或 disabled' });
    }
    if (id === req.user.id && status === 'disabled') {
      return res.status(400).json({ error: '不能停用当前登录账号' });
    }
    const result = await query(
      'UPDATE dbo.users SET status = @status OUTPUT INSERTED.* WHERE id = @id',
      { status, id }
    );
    if (!result.recordset.length) return res.status(404).json({ error: '用户不存在' });
    res.json({ user: publicUser(result.recordset[0]) });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM dbo.users WHERE id = @id', { id });
    if (!existing) return res.status(404).json({ error: '用户不存在' });
    const { display_name, role, status, password } = req.body || {};
    if (role !== undefined && !['admin', 'customer'].includes(String(role))) {
      return res.status(400).json({ error: 'role 须为 admin 或 customer' });
    }
    if (status !== undefined && !['active', 'disabled'].includes(String(status))) {
      return res.status(400).json({ error: 'status 须为 active 或 disabled' });
    }
    if (id === req.user.id && (status === 'disabled' || (role && role !== 'admin'))) {
      return res.status(400).json({ error: '不能修改当前登录账号的启用状态或管理员角色' });
    }
    const pool = await getPool();
    const r = pool.request();
    r.input('id', sql.Int, id);
    r.input('display_name', sql.NVarChar(100), display_name !== undefined ? String(display_name).trim() : existing.display_name);
    r.input('role', sql.NVarChar(20), role !== undefined ? String(role) : existing.role);
    r.input('status', sql.NVarChar(20), status !== undefined ? String(status) : existing.status);
    let setSql = 'display_name=@display_name, role=@role, status=@status';
    if (password) {
      if (String(password).length < 6) return res.status(400).json({ error: '密码至少 6 位' });
      const hash = await bcrypt.hash(String(password), 10);
      r.input('password_hash', sql.NVarChar(255), hash);
      setSql += ', password_hash=@password_hash';
    }
    const result = await r.query(`UPDATE dbo.users SET ${setSql} OUTPUT INSERTED.* WHERE id=@id`);
    res.json({ user: publicUser(result.recordset[0]) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) return res.status(400).json({ error: '不能删除当前登录账号' });
    const result = await query('DELETE FROM dbo.users OUTPUT INSERTED.id WHERE id = @id', { id });
    if (!result.recordset.length) return res.status(404).json({ error: '用户不存在' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
