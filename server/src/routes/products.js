import { Router } from 'express';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';
import { sendCsv } from '../csv.js';

const router = Router();
router.use(authMiddleware);

router.get('/', async (req, res, next) => {
  try {
    const { keyword = '', category = '', status = 'active', sort = 'default', page = '', page_size = '' } = req.query;
    const conditions = ['1=1'];
    const params = {};
    if (keyword) {
      conditions.push('(name LIKE @kw OR sku LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    if (category) {
      conditions.push('category = @category');
      params.category = category;
    }
    if (status && status !== 'all') {
      conditions.push('status = @status');
      params.status = status;
    }
    const orderBy = ({
      price_asc: 'price ASC, id DESC',
      price_desc: 'price DESC, id DESC',
      stock_asc: 'stock ASC, id DESC',
      stock_desc: 'stock DESC, id DESC',
      name: 'name ASC, id DESC'
    })[sort] || 'id DESC';
    const pageNum = Math.max(1, Math.min(100000, Math.floor(Number(page) || 1)));
    const pageSize = (req.query.page_size === undefined || req.query.page_size === '')
      ? 0
      : Math.min(100, Math.max(1, Math.floor(Number(req.query.page_size) || 1)));
    const selectCols = req.user.role === 'admin'
      ? '*'
      : 'id, name, sku, category, unit, price, stock, status, remark, image_url, created_at, updated_at';
    const where = conditions.join(' AND ');
    const cnt = await query(`SELECT COUNT(*) AS total FROM dbo.products WHERE ${where}`, params);
    const total = Number(cnt.recordset[0].total || 0);
    const sqlText = pageSize
      ? `SELECT ${selectCols} FROM dbo.products WHERE ${where} ORDER BY ${orderBy} OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY`
      : `SELECT ${selectCols} FROM dbo.products WHERE ${where} ORDER BY ${orderBy}`;
    const result = await query(sqlText, pageSize
      ? { ...params, offset: (pageNum - 1) * pageSize, pageSize }
      : params);
    res.json({ items: result.recordset, total, page: pageNum, page_size: pageSize || total, pages: pageSize ? Math.ceil(total / pageSize) : 1 });
  } catch (err) {
    next(err);
  }
});

router.get('/batches', adminMiddleware, async (req, res, next) => {
  try {
    const { supplier = '', purchase_no = '' } = req.query;
    const cond = ['1=1'];
    const params = {};
    if (supplier) { cond.push('b.supplier LIKE @sup'); params.sup = `%${supplier}%`; }
    if (purchase_no) { cond.push('b.purchase_no LIKE @pno'); params.pno = `%${purchase_no}%`; }
    const result = await query(
      `SELECT b.*, p.name AS product_name FROM dbo.purchase_batches b
       JOIN dbo.products p ON p.id = b.product_id
       WHERE ${cond.join(' AND ')} ORDER BY b.purchased_at DESC, b.id DESC`,
      params
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/purchase-archive', adminMiddleware, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT ISNULL(NULLIF(LTRIM(RTRIM(purchase_no)), ''), '(无单号)') AS purchase_no,
        ISNULL(NULLIF(LTRIM(RTRIM(supplier)), ''), '(无供应商)') AS supplier,
        MIN(purchased_at) AS purchased_at,
        COUNT(*) AS batch_count,
        SUM(quantity) AS total_qty,
        SUM(remaining) AS remaining_qty,
        SUM(quantity * unit_cost) AS total_cost
       FROM dbo.purchase_batches
       GROUP BY ISNULL(NULLIF(LTRIM(RTRIM(purchase_no)), ''), '(无单号)'),
                ISNULL(NULLIF(LTRIM(RTRIM(supplier)), ''), '(无供应商)')
       ORDER BY purchased_at DESC`
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/export.csv', adminMiddleware, async (req, res, next) => {
  try {
    const { keyword = '', category = '', status = 'all', sort = 'default' } = req.query;
    const conditions = ['1=1'];
    const params = {};
    if (keyword) {
      conditions.push('(name LIKE @kw OR sku LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    if (category) {
      conditions.push('category = @category');
      params.category = category;
    }
    if (status && status !== 'all') {
      conditions.push('status = @status');
      params.status = status;
    }
    const orderBy = ({
      price_asc: 'price ASC, id DESC',
      price_desc: 'price DESC, id DESC',
      stock_asc: 'stock ASC, id DESC',
      stock_desc: 'stock DESC, id DESC',
      name: 'name ASC, id DESC'
    })[sort] || 'id DESC';
    const result = await query(
      `SELECT name, sku, category, unit, price, cost_price, stock, status, remark, image_url
       FROM dbo.products WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy}`,
      params
    );
    const rows = result.recordset.map((p) => [
      p.name || '',
      p.sku || '',
      p.category || '',
      p.unit || '',
      Number(p.price || 0).toFixed(2),
      Number(p.cost_price || 0).toFixed(2),
      p.stock ?? 0,
      p.status === 'active' ? '在售' : '已下架',
      p.remark || '',
      p.image_url || ''
    ]);
    sendCsv(res, '商品列表.csv',
      ['商品名称', '商品编号', '分类', '单位', '售价', '成本价', '库存', '状态', '备注', '图片地址'],
      rows);
  } catch (err) {
    next(err);
  }
});

function normalizeStatus(value) {
  const s = String(value ?? '').trim().toLowerCase();
  if (!s) return { valid: true, value: null };
  if (['active', '在售', '上架', '启用', '正常'].includes(s)) return { valid: true, value: 'active' };
  if (['disabled', '下架', '已下架', '停用'].includes(s)) return { valid: true, value: 'disabled' };
  return { valid: false, value: null };
}

router.post('/import', adminMiddleware, async (req, res, next) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (!rows.length) return res.status(400).json({ error: '没有可导入的数据' });
    if (rows.length > 2000) return res.status(400).json({ error: '单次最多导入 2000 行' });
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || {};
      const rowNo = i + 2;
      const name = String(r.name ?? '').trim().slice(0, 200);
      const sku = String(r.sku ?? '').trim().slice(0, 80);
      if (!name) {
        skipped++;
        errors.push(`第 ${rowNo} 行：商品名称为空，已跳过`);
        continue;
      }
      const numField = (raw) => (raw === undefined || raw === null || String(raw).trim() === '' ? null : Number(raw));
      const price = numField(r.price);
      const costPrice = numField(r.cost_price);
      const stock = numField(r.stock);
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        skipped++;
        errors.push(`第 ${rowNo} 行：售价无效，已跳过`);
        continue;
      }
      if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
        skipped++;
        errors.push(`第 ${rowNo} 行：成本价无效，已跳过`);
        continue;
      }
      if (stock !== null && (!Number.isInteger(stock) || stock < 0)) {
        skipped++;
        errors.push(`第 ${rowNo} 行：库存必须为非负整数，已跳过`);
        continue;
      }
      const statusNorm = normalizeStatus(r.status);
      if (!statusNorm.valid) {
        skipped++;
        errors.push(`第 ${rowNo} 行：状态只能是 在售 / 已下架，已跳过`);
        continue;
      }
      const hasText = (v) => v !== undefined && v !== null && String(v).trim() !== '';
      const category = hasText(r.category) ? String(r.category).trim().slice(0, 80) : undefined;
      const unit = hasText(r.unit) ? String(r.unit).trim().slice(0, 20) : undefined;
      const remark = r.remark !== undefined ? (String(r.remark ?? '').trim().slice(0, 500) || null) : undefined;
      const imageUrl = hasText(r.image_url) ? String(r.image_url).trim().slice(0, 500) : undefined;
      try {
        let existing = null;
        if (sku) {
          existing = (await query('SELECT * FROM dbo.products WHERE sku = @sku', { sku })).recordset[0];
        } else {
          existing = (await query('SELECT TOP 1 * FROM dbo.products WHERE name = @name ORDER BY id ASC', { name })).recordset[0];
        }
        if (existing) {
          const nextStock = stock !== null ? stock : Number(existing.stock);
          const reqDb = (await getPool()).request();
          reqDb.input('id', sql.Int, existing.id);
          reqDb.input('name', sql.NVarChar(200), name);
          reqDb.input('sku', sql.NVarChar(80), sku || existing.sku || null);
          reqDb.input('category', sql.NVarChar(80), category !== undefined ? category : (existing.category || null));
          reqDb.input('unit', sql.NVarChar(20), unit !== undefined ? unit : existing.unit);
          reqDb.input('price', sql.Decimal(18, 2), price !== null ? price : Number(existing.price));
          reqDb.input('cost_price', sql.Decimal(18, 2), costPrice !== null ? costPrice : Number(existing.cost_price || 0));
          reqDb.input('stock', sql.Int, nextStock);
          reqDb.input('status', sql.NVarChar(20), statusNorm.value || existing.status);
          reqDb.input('remark', sql.NVarChar(500), remark !== undefined ? remark : (existing.remark || null));
          reqDb.input('image_url', sql.NVarChar(500), imageUrl !== undefined ? imageUrl : (existing.image_url || null));
          await reqDb.query(`UPDATE dbo.products SET
            name=@name, sku=@sku, category=@category, unit=@unit, price=@price, cost_price=@cost_price,
            stock=@stock, status=@status, remark=@remark, image_url=@image_url, updated_at=SYSDATETIME()
            WHERE id=@id`);
          const diff = nextStock - Number(existing.stock);
          if (diff !== 0) {
            const m = (await getPool()).request();
            m.input('product_id', sql.Int, existing.id);
            m.input('diff', sql.Int, diff);
            m.input('created_by', sql.Int, req.user.id);
            await m.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, remark, created_by)
              VALUES (@product_id, @diff, N'adjust', N'CSV 导入调整库存', @created_by)`);
          }
          updated++;
        } else {
          const reqDb = (await getPool()).request();
          reqDb.input('name', sql.NVarChar(200), name);
          reqDb.input('sku', sql.NVarChar(80), sku || null);
          reqDb.input('category', sql.NVarChar(80), category ?? null);
          reqDb.input('unit', sql.NVarChar(20), unit ?? '件');
          reqDb.input('price', sql.Decimal(18, 2), price !== null ? price : 0);
          reqDb.input('cost_price', sql.Decimal(18, 2), costPrice !== null ? costPrice : 0);
          reqDb.input('stock', sql.Int, stock !== null ? stock : 0);
          reqDb.input('status', sql.NVarChar(20), statusNorm.value || 'active');
          reqDb.input('remark', sql.NVarChar(500), remark ?? null);
          reqDb.input('image_url', sql.NVarChar(500), imageUrl ?? null);
          await reqDb.query(`INSERT INTO dbo.products
            (name, sku, category, unit, price, cost_price, stock, status, remark, image_url)
            VALUES (@name, @sku, @category, @unit, @price, @cost_price, @stock, @status, @remark, @image_url)`);
          created++;
        }
      } catch (rowErr) {
        skipped++;
        errors.push(`第 ${rowNo} 行：${rowErr.message || '写入失败'}`);
      }
    }
    res.json({ total: rows.length, created, updated, skipped, errors: errors.slice(0, 50) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const cols = req.user.role === 'admin'
      ? '*'
      : 'id, name, sku, category, unit, price, stock, status, remark, image_url, created_at, updated_at';
    const item = await queryOne(`SELECT ${cols} FROM dbo.products WHERE id = @id`, { id: Number(req.params.id) });
    if (!item) return res.status(404).json({ error: '商品不存在' });
    res.json({ item });
  } catch (err) {
    next(err);
  }
});

router.post('/', adminMiddleware, async (req, res, next) => {
  try {
    const { name, sku = null, category = null, unit = '件', price = 0, stock = 0, remark = null, image_url = null } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ error: '商品名称不能为空' });
    if (!Number.isFinite(Number(price)) || Number(price) < 0) return res.status(400).json({ error: '单价不能为负数' });
    if (!Number.isInteger(Number(stock)) || Number(stock) < 0) return res.status(400).json({ error: '库存必须为非负整数' });
    const reqDb = (await getPool()).request();
    reqDb.input('name', sql.NVarChar(200), String(name).trim());
    reqDb.input('sku', sql.NVarChar(80), sku ? String(sku).trim() : null);
    reqDb.input('category', sql.NVarChar(80), category ? String(category).trim() : null);
    reqDb.input('unit', sql.NVarChar(20), String(unit || '件').trim());
    reqDb.input('price', sql.Decimal(18, 2), Number(price) || 0);
    reqDb.input('stock', sql.Int, Number(stock) || 0);
    reqDb.input('remark', sql.NVarChar(500), remark ? String(remark) : null);
    reqDb.input('image_url', sql.NVarChar(500), image_url ? String(image_url).trim() : null);
    const result = await reqDb.query(`INSERT INTO dbo.products (name, sku, category, unit, price, stock, remark, image_url)
      OUTPUT INSERTED.* VALUES (@name, @sku, @category, @unit, @price, @stock, @remark, @image_url)`);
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
    const existing = (await new sql.Request(tx).input('id', sql.Int, id)
      .query('SELECT * FROM dbo.products WITH (UPDLOCK) WHERE id = @id')).recordset[0];
    if (!existing) {
      await tx.rollback();
      return res.status(404).json({ error: '商品不存在' });
    }
    const p = req.body || {};
    if (p.price !== undefined && (!Number.isFinite(Number(p.price)) || Number(p.price) < 0)) {
      await tx.rollback();
      return res.status(400).json({ error: '单价不能为负数' });
    }
    const newStock = p.stock !== undefined ? Number(p.stock) : Number(existing.stock);
    if (!Number.isInteger(newStock) || newStock < 0) {
      await tx.rollback();
      return res.status(400).json({ error: '库存必须为非负整数' });
    }
    try {
      const reqDb = new sql.Request(tx);
      reqDb.input('id', sql.Int, id);
      reqDb.input('name', sql.NVarChar(200), p.name !== undefined ? String(p.name).trim() : existing.name);
      reqDb.input('sku', sql.NVarChar(80), p.sku !== undefined ? (p.sku || null) : existing.sku);
      reqDb.input('category', sql.NVarChar(80), p.category !== undefined ? (p.category || null) : existing.category);
      reqDb.input('unit', sql.NVarChar(20), p.unit !== undefined ? String(p.unit) : existing.unit);
      reqDb.input('price', sql.Decimal(18, 2), p.price !== undefined ? Number(p.price) : existing.price);
      reqDb.input('stock', sql.Int, newStock);
      reqDb.input('status', sql.NVarChar(20), p.status !== undefined ? String(p.status) : existing.status);
      reqDb.input('remark', sql.NVarChar(500), p.remark !== undefined ? (p.remark || null) : existing.remark);
      reqDb.input('image_url', sql.NVarChar(500), p.image_url !== undefined ? (p.image_url || null) : existing.image_url);
      const result = await reqDb.query(`UPDATE dbo.products SET
        name=@name, sku=@sku, category=@category, unit=@unit, price=@price,
        stock=@stock, status=@status, remark=@remark, image_url=@image_url, updated_at=SYSDATETIME()
        OUTPUT INSERTED.* WHERE id=@id`);
      const diff = newStock - Number(existing.stock);
      if (diff !== 0) {
        const m = new sql.Request(tx);
        m.input('product_id', sql.Int, id);
        m.input('diff', sql.Int, diff);
        m.input('created_by', sql.Int, req.user.id);
        await m.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, remark, created_by)
          VALUES (@product_id, @diff, N'adjust', N'编辑商品调整库存', @created_by)`);
      }
      await tx.commit();
      res.json({ item: result.recordset[0] });
    } catch (err) {
      try { await tx.rollback(); } catch {}
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', adminMiddleware, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const result = await query(
      `UPDATE dbo.products SET status = 'disabled', updated_at = SYSDATETIME()
       OUTPUT INSERTED.id WHERE id = @id`,
      { id }
    );
    if (!result.recordset.length) return res.status(404).json({ error: '商品不存在' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/stock', adminMiddleware, async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const id = Number(req.params.id);
    const { quantity, unit_cost = 0, supplier = null, purchase_no = null, remark = null } = req.body || {};
    const qty = Number(quantity);
    const cost = Number(unit_cost || 0);
    if (!Number.isInteger(qty) || qty === 0) {
      await tx.rollback();
      return res.status(400).json({ error: '入库数量必须为非零整数（负数表示盘点调整）' });
    }
    if (!Number.isFinite(cost) || cost < 0) {
      await tx.rollback();
      return res.status(400).json({ error: '采购单价不能为负数' });
    }
    const reqTx = new sql.Request(tx);
    reqTx.input('id', sql.Int, id);
    reqTx.input('qty', sql.Int, qty);
    const updated = await reqTx.query(
      `UPDATE dbo.products SET stock = stock + @qty, updated_at = SYSDATETIME()
       OUTPUT INSERTED.* WHERE id = @id AND stock + @qty >= 0`
    );
    if (!updated.recordset.length) {
      await tx.rollback();
      return res.status(400).json({ error: '库存不足，不能扣减为负数' });
    }
    let batch = null;
    if (qty > 0) {
      // 采购入库：按本次采购单价建立批次，作为先进先出成本依据
      const b = new sql.Request(tx);
      b.input('product_id', sql.Int, id);
      b.input('unit_cost', sql.Decimal(18, 2), cost);
      b.input('qty', sql.Int, qty);
      b.input('created_by', sql.Int, req.user.id);
      b.input('supplier', sql.NVarChar(100), supplier ? String(supplier).trim().slice(0, 100) : null);
      b.input('purchase_no', sql.NVarChar(60), purchase_no ? String(purchase_no).trim().slice(0, 60) : null);
      b.input('remark', sql.NVarChar(300), remark ? String(remark).slice(0, 300) : null);
      batch = (await b.query(`INSERT INTO dbo.purchase_batches
        (product_id, unit_cost, quantity, remaining, created_by, supplier, purchase_no, remark)
        OUTPUT INSERTED.* VALUES (@product_id, @unit_cost, @qty, @qty, @created_by, @supplier, @purchase_no, @remark)`)).recordset[0];
      if (cost > 0) {
        const c = new sql.Request(tx);
        c.input('id', sql.Int, id);
        c.input('cost', sql.Decimal(18, 2), cost);
        await c.query(`UPDATE dbo.products SET cost_price = @cost WHERE id = @id`);
      }
    } else {
      // 盘点扣减：按先进先出冲减批次余量
      let left = Math.abs(qty);
      const batches = (await new sql.Request(tx).input('product_id', sql.Int, id)
        .query(`SELECT id, remaining FROM dbo.purchase_batches WITH (UPDLOCK, HOLDLOCK)
          WHERE product_id = @product_id AND remaining > 0 ORDER BY purchased_at ASC, id ASC`)).recordset;
      for (const bt of batches) {
        if (left <= 0) break;
        const take = Math.min(left, Number(bt.remaining));
        const u = new sql.Request(tx);
        u.input('bid', sql.Int, bt.id);
        u.input('take', sql.Int, take);
        await u.query(`UPDATE dbo.purchase_batches SET remaining = remaining - @take WHERE id = @bid AND remaining >= @take`);
        left -= take;
      }
      if (left > 0) {
        await tx.rollback();
        return res.status(400).json({ error: '采购批次余量不足，无法完成扣减' });
      }
    }
    const m = new sql.Request(tx);
    m.input('product_id', sql.Int, id);
    m.input('qty', sql.Int, qty);
    m.input('reason', sql.NVarChar(20), qty > 0 ? 'purchase' : 'adjust');
    const autoRemark = qty > 0
      ? `采购入库，单价 ¥${cost.toFixed(2)}${supplier ? `，供应商 ${supplier}` : ''}${purchase_no ? `，单号 ${purchase_no}` : ''}`
      : '盘点调整';
    m.input('remark', sql.NVarChar(500), remark ? String(remark) : autoRemark);
    m.input('created_by', sql.Int, req.user.id);
    await m.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, remark, created_by)
      VALUES (@product_id, @qty, @reason, @remark, @created_by)`);
    await tx.commit();
    res.json({ item: updated.recordset[0], batch });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

router.get('/:id/stock', adminMiddleware, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT s.*, u.display_name AS creator_name FROM dbo.stock_movements s
       LEFT JOIN dbo.users u ON u.id = s.created_by
       WHERE s.product_id = @id ORDER BY s.created_at DESC`,
      { id: Number(req.params.id) }
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/batches', adminMiddleware, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT b.*, u.display_name AS creator_name FROM dbo.purchase_batches b
       LEFT JOIN dbo.users u ON u.id = b.created_by
       WHERE b.product_id = @id ORDER BY b.purchased_at ASC, b.id ASC`,
      { id: Number(req.params.id) }
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

export default router;
