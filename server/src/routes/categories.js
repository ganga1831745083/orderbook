import { Router } from 'express';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';

import { writeLog } from '../audit.js';

const router = Router();
router.use(authMiddleware);

router.get('/', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM dbo.categories ORDER BY sort_order ASC, id ASC');
    res.json({ items: result.recordset });
  } catch (err) {
    if (/Invalid object name.*categories/i.test(err.message || '')) {
      try {
        const { ensureSchema } = await import('../migrate.js');
        await ensureSchema();
        const retry = await query('SELECT * FROM dbo.categories ORDER BY sort_order ASC, id ASC');
        return res.json({ items: retry.recordset });
      } catch (e) { return next(e); }
    }
    next(err);
  }
});

router.post('/', adminMiddleware, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const sortOrder = Number(req.body?.sort_order || 0);
    if (!name) return res.status(400).json({ error: '分类名称不能为空' });
    const exists = await queryOne('SELECT id FROM dbo.categories WHERE name = @name', { name });
    if (exists) return res.status(409).json({ error: '该分类已存在' });
    const reqDb = (await getPool()).request();
    reqDb.input('name', sql.NVarChar(80), name);
    reqDb.input('sort_order', sql.Int, Number.isFinite(sortOrder) ? Math.round(sortOrder) : 0);
    const result = await reqDb.query(`INSERT INTO dbo.categories (name, sort_order)
      OUTPUT INSERTED.* VALUES (@name, @sort_order)`);
    res.status(201).json({ item: result.recordset[0] });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', adminMiddleware, async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const sortOrder = Number(req.body?.sort_order ?? 0);
    if (!name) { await tx.rollback(); return res.status(400).json({ error: '分类名称不能为空' }); }
    const old = (await new sql.Request(tx).input('id', sql.Int, id)
      .query('SELECT * FROM dbo.categories WHERE id = @id')).recordset[0];
    if (!old) { await tx.rollback(); return res.status(404).json({ error: '分类不存在' }); }
    const dup = (await new sql.Request(tx).input('name', sql.NVarChar(80), name).input('id', sql.Int, id)
      .query('SELECT id FROM dbo.categories WHERE name = @name AND id <> @id')).recordset[0];
    if (dup) { await tx.rollback(); return res.status(409).json({ error: '该分类已存在' }); }
    const r = new sql.Request(tx);
    r.input('id', sql.Int, id);
    r.input('name', sql.NVarChar(80), name);
    r.input('sort_order', sql.Int, Number.isFinite(sortOrder) ? Math.round(sortOrder) : 0);
    const result = await r.query(`UPDATE dbo.categories SET name = @name, sort_order = @sort_order
      OUTPUT INSERTED.* WHERE id = @id`);
    if (old.name !== name) {
      const p = new sql.Request(tx);
      p.input('old', sql.NVarChar(80), old.name);
      p.input('new', sql.NVarChar(80), name);
      await p.query(`UPDATE dbo.products SET category = @new WHERE category = @old`);
    }
    await writeLog(tx, req, '编辑分类', name, old.name !== name ? `${old.name} → ${name}` : '排序调整');
    await tx.commit();
    res.json({ item: result.recordset[0] });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

router.delete('/:id', adminMiddleware, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const old = await queryOne('SELECT * FROM dbo.categories WHERE id = @id', { id });
    if (!old) return res.status(404).json({ error: '分类不存在' });
    const used = await queryOne('SELECT COUNT(*) AS cnt FROM dbo.products WHERE category = @name', { name: old.name });
    if (used.cnt > 0) return res.status(400).json({ error: `该分类下还有 ${used.cnt} 个商品，请先修改商品分类` });
    await query('DELETE FROM dbo.categories WHERE id = @id', { id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
