import { Router } from 'express';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';
import { sendCsv } from '../csv.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);

router.get('/summary', async (req, res, next) => {
  try {
    const result = await queryOne(`
      SELECT
        ISNULL(SUM(CASE WHEN direction = N'income' THEN amount ELSE 0 END), 0) AS total_income,
        ISNULL(SUM(CASE WHEN direction = N'expense' THEN amount ELSE 0 END), 0) AS total_expense,
        ISNULL(SUM(CASE WHEN direction = N'income' THEN amount ELSE -amount END), 0) AS balance,
        (SELECT COUNT(*) FROM dbo.orders WHERE status IN (N'confirmed', N'completed')) AS order_count,
        (SELECT COUNT(*) FROM dbo.products WHERE status = N'active') AS product_count,
        ISNULL((SELECT SUM(i.subtotal - i.cost_amount) FROM dbo.order_items i
          JOIN dbo.orders o ON o.id = i.order_id WHERE o.status IN (N'confirmed', N'completed')), 0) AS gross_profit
      FROM dbo.ledger_entries
    `);
    res.json({ summary: result });
  } catch (err) {
    next(err);
  }
});

router.get('/report', async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 30));
    const [daily, topProducts, topCustomers] = await Promise.all([
      query(`
        SELECT CAST(created_at AS date) AS day,
          ISNULL(SUM(CASE WHEN direction = N'income' THEN amount ELSE 0 END), 0) AS income,
          ISNULL(SUM(CASE WHEN direction = N'expense' THEN amount ELSE 0 END), 0) AS expense
        FROM dbo.ledger_entries
        WHERE created_at >= DATEADD(day, -@days, SYSDATETIME())
        GROUP BY CAST(created_at AS date)
        ORDER BY day`, { days }),
      query(`
        SELECT TOP 10 i.product_name, SUM(i.quantity) AS total_qty, SUM(i.subtotal) AS total_amount
        FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
        WHERE o.status IN (N'confirmed', N'completed')
        GROUP BY i.product_name
        ORDER BY total_amount DESC`),
      query(`
        SELECT TOP 10 customer_name, COUNT(*) AS order_count, SUM(total_amount) AS total_amount
        FROM dbo.orders
        WHERE status IN (N'confirmed', N'completed') AND customer_name IS NOT NULL AND customer_name <> ''
        GROUP BY customer_name
        ORDER BY total_amount DESC`)
    ]);
    res.json({ daily: daily.recordset, top_products: topProducts.recordset, top_customers: topCustomers.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard', async (req, res, next) => {
  try {
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 14));
    const [dailyRaw, statusRows, topProducts, categoryRows] = await Promise.all([
      query(`
        SELECT CONVERT(char(10), CAST(created_at AS date), 23) AS day,
          ISNULL(SUM(CASE WHEN direction = N'income' THEN amount ELSE 0 END), 0) AS income,
          ISNULL(SUM(CASE WHEN direction = N'expense' THEN amount ELSE 0 END), 0) AS expense
        FROM dbo.ledger_entries
        WHERE created_at >= DATEADD(day, -@days, CAST(CAST(SYSDATETIME() AS date) AS datetime2))
        GROUP BY CONVERT(char(10), CAST(created_at AS date), 23)
        ORDER BY day`, { days }),
      query(`SELECT status, COUNT(*) AS cnt, ISNULL(SUM(total_amount), 0) AS amount FROM dbo.orders GROUP BY status`),
      query(`
        SELECT TOP 5 i.product_name, SUM(i.quantity) AS qty, ISNULL(SUM(i.subtotal), 0) AS amount
        FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
        WHERE o.status IN (N'confirmed', N'completed')
        GROUP BY i.product_name ORDER BY amount DESC`),
      query(`
        SELECT ISNULL(NULLIF(LTRIM(RTRIM(p.category)), ''), N'未分类') AS category,
          ISNULL(SUM(i.subtotal), 0) AS amount, SUM(i.quantity) AS qty
        FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
        LEFT JOIN dbo.products p ON p.id = i.product_id
        WHERE o.status IN (N'confirmed', N'completed')
        GROUP BY ISNULL(NULLIF(LTRIM(RTRIM(p.category)), ''), N'未分类')
        ORDER BY amount DESC`)
    ]);
    const byDay = new Map(dailyRaw.recordset.map((r) => [String(r.day).slice(0, 10), r]));
    const daily = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const r = byDay.get(key);
      daily.push({ day: key.slice(5), income: Number(r ? r.income : 0), expense: Number(r ? r.expense : 0) });
    }
    res.json({
      days,
      daily,
      orders_by_status: statusRows.recordset,
      top_products: topProducts.recordset,
      category_sales: categoryRows.recordset
    });
  } catch (err) {
    next(err);
  }
});

// 按注册账号与按客户名两个维度汇总收入/订单
router.get('/by-user', async (req, res, next) => {
  try {
    const [byAccount, byCustomer] = await Promise.all([
      query(`
        SELECT u.id AS user_id, u.username, u.display_name,
          COUNT(o.id) AS order_count,
          ISNULL(SUM(CASE WHEN o.status = N'confirmed' THEN o.total_amount ELSE 0 END), 0) AS confirmed_amount,
          ISNULL(SUM(CASE WHEN o.status = N'completed' THEN o.total_amount ELSE 0 END), 0) AS completed_amount,
          ISNULL(SUM(o.total_amount), 0) AS total_amount
        FROM dbo.users u LEFT JOIN dbo.orders o ON o.created_by = u.id AND o.status <> N'cancelled'
        GROUP BY u.id, u.username, u.display_name
        ORDER BY total_amount DESC`),
      query(`
        SELECT customer_name, COUNT(*) AS order_count, SUM(total_amount) AS total_amount
        FROM dbo.orders
        WHERE status <> N'cancelled' AND customer_name IS NOT NULL AND customer_name <> ''
        GROUP BY customer_name
        ORDER BY total_amount DESC`)
    ]);
    res.json({ by_account: byAccount.recordset, by_customer: byCustomer.recordset });
  } catch (err) {
    next(err);
  }
});

// 按商品与按客户的毛利明细（基于 FIFO 成本）
router.get('/profit', async (req, res, next) => {
  try {
    const [byProduct, byCustomer] = await Promise.all([
      query(`
        SELECT i.product_name,
          SUM(i.quantity) AS total_qty,
          ISNULL(SUM(i.subtotal), 0) AS revenue,
          ISNULL(SUM(i.cost_amount), 0) AS cost,
          ISNULL(SUM(i.subtotal - i.cost_amount), 0) AS profit
        FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
        WHERE o.status IN (N'confirmed', N'completed')
        GROUP BY i.product_name
        ORDER BY profit DESC`),
      query(`
        SELECT ISNULL(NULLIF(LTRIM(RTRIM(o.customer_name)), ''), u.display_name) AS customer_name,
          COUNT(o.id) AS order_count,
          ISNULL(SUM(i.subtotal), 0) AS revenue,
          ISNULL(SUM(i.cost_amount), 0) AS cost,
          ISNULL(SUM(i.subtotal - i.cost_amount), 0) AS profit
        FROM dbo.orders o
        LEFT JOIN dbo.users u ON u.id = o.created_by
        LEFT JOIN dbo.order_items i ON i.order_id = o.id
        WHERE o.status IN (N'confirmed', N'completed')
        GROUP BY ISNULL(NULLIF(LTRIM(RTRIM(o.customer_name)), ''), u.display_name)
        ORDER BY profit DESC`)
    ]);
    res.json({ by_product: byProduct.recordset, by_customer: byCustomer.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/profit.csv', async (req, res, next) => {
  try {
    const { from = '', to = '' } = req.query;
    const cond = ["o.status IN (N'confirmed', N'completed')"];
    const params = {};
    if (from) { cond.push('o.created_at >= @from'); params.from = `${from} 00:00:00`; }
    if (to) { cond.push('o.created_at < @to'); params.to = `${to} 23:59:59.999`; }
    const where = cond.join(' AND ');
    const [byProduct, byCustomer] = await Promise.all([
      query(`
        SELECT i.product_name, SUM(i.quantity) AS total_qty,
          ISNULL(SUM(i.subtotal), 0) AS revenue,
          ISNULL(SUM(i.cost_amount), 0) AS cost,
          ISNULL(SUM(i.subtotal - i.cost_amount), 0) AS profit
        FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
        WHERE ${where} GROUP BY i.product_name ORDER BY profit DESC`, params),
      query(`
        SELECT ISNULL(NULLIF(LTRIM(RTRIM(o.customer_name)), ''), u.display_name) AS customer_name,
          COUNT(o.id) AS order_count,
          ISNULL(SUM(i.subtotal), 0) AS revenue,
          ISNULL(SUM(i.cost_amount), 0) AS cost,
          ISNULL(SUM(i.subtotal - i.cost_amount), 0) AS profit
        FROM dbo.orders o
        LEFT JOIN dbo.users u ON u.id = o.created_by
        LEFT JOIN dbo.order_items i ON i.order_id = o.id
        WHERE ${where}
        GROUP BY ISNULL(NULLIF(LTRIM(RTRIM(o.customer_name)), ''), u.display_name)
        ORDER BY profit DESC`, params)
    ]);
    const rows = [];
    rows.push(['按商品毛利', '', '', '', '']);
    for (const p of byProduct.recordset) {
      rows.push([p.product_name, Number(p.total_qty).toFixed(2), Number(p.revenue).toFixed(2), Number(p.cost).toFixed(2), Number(p.profit).toFixed(2)]);
    }
    rows.push(['', '', '', '', '']);
    rows.push(['按客户毛利', '', '', '', '']);
    for (const c of byCustomer.recordset) {
      rows.push([c.customer_name || '未填写', c.order_count, Number(c.revenue).toFixed(2), Number(c.cost).toFixed(2), Number(c.profit).toFixed(2)]);
    }
    const range = `${from || '起始'} 至 ${to || '今日'}`;
    sendCsv(res, `毛利报表_${range}.csv`, ['名称', '数量/订单数', '销售额', 'FIFO成本', '毛利'], rows);
  } catch (err) {
    next(err);
  }
});

router.get('/export.csv', async (req, res, next) => {
  try {
    const { direction = '', category = '', keyword = '' } = req.query;
    const conditions = ['1=1'];
    const params = {};
    if (direction) { conditions.push('l.direction = @direction'); params.direction = direction; }
    if (category) { conditions.push('l.category = @category'); params.category = category; }
    if (keyword) {
      conditions.push('(l.description LIKE @kw OR l.category LIKE @kw OR o.order_no LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    const result = await query(`SELECT l.*, o.order_no, u.display_name AS creator_name
      FROM dbo.ledger_entries l
      LEFT JOIN dbo.orders o ON o.id = l.order_id
      LEFT JOIN dbo.users u ON u.id = l.created_by
      WHERE ${conditions.join(' AND ')}
      ORDER BY l.created_at DESC`, params);
    const rows = result.recordset.map((r) => [
      r.id, r.order_no || '', r.direction === 'income' ? '收入' : '支出',
      Number(r.amount).toFixed(2), r.category || '', r.description || '',
      r.creator_name || '', r.created_at
    ]);
    sendCsv(res, '记账流水.csv', ['ID', '订单号', '方向', '金额', '分类', '说明', '操作人', '时间'], rows);
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const { direction = '', category = '', keyword = '', page = 1, page_size = 20 } = req.query;
    const pageNum = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(page_size) || 20));
    const conditions = ['1=1'];
    const params = {};
    if (direction) { conditions.push('l.direction = @direction'); params.direction = direction; }
    if (category) { conditions.push('l.category = @category'); params.category = category; }
    if (keyword) { conditions.push('(l.description LIKE @kw OR l.category LIKE @kw)'); params.kw = `%${keyword}%`; }
    const where = conditions.join(' AND ');
    const countRes = await queryOne(`SELECT COUNT(*) AS cnt FROM dbo.ledger_entries l WHERE ${where}`, params);
    const result = await query(
      `SELECT l.*, u.display_name AS creator_name, o.order_no
       FROM dbo.ledger_entries l
       LEFT JOIN dbo.users u ON u.id = l.created_by
       LEFT JOIN dbo.orders o ON o.id = l.order_id
       WHERE ${where}
       ORDER BY l.created_at DESC
       OFFSET @offset ROWS FETCH NEXT @pagesize ROWS ONLY`,
      { ...params, offset: (pageNum - 1) * pageSize, pagesize: pageSize }
    );
    res.json({ total: countRes.cnt, page: pageNum, page_size: pageSize, items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { direction, amount, category = null, description = null } = req.body || {};
    if (direction !== 'income' && direction !== 'expense') {
      return res.status(400).json({ error: 'direction 必须为 income 或 expense' });
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ error: '金额必须大于 0' });
    }
    if (value > 99999999) {
      return res.status(400).json({ error: '单笔金额不能超过 99999999' });
    }
    const pool = await getPool();
    const reqDb = pool.request();
    reqDb.input('direction', sql.NVarChar(10), direction);
    reqDb.input('amount', sql.Decimal(18, 2), value);
    reqDb.input('category', sql.NVarChar(80), category ? String(category).trim().slice(0, 80) : (direction === 'income' ? '其他收入' : '其他支出'));
    reqDb.input('description', sql.NVarChar(500), description ? String(description).trim().slice(0, 500) : null);
    reqDb.input('created_by', sql.Int, req.user.id);
    const result = await reqDb.query(`INSERT INTO dbo.ledger_entries
      (direction, amount, category, description, created_by)
      OUTPUT INSERTED.* VALUES (@direction, @amount, @category, @description, @created_by)`);
    res.status(201).json({ entry: result.recordset[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const existing = await queryOne('SELECT * FROM dbo.ledger_entries WHERE id = @id', { id });
    if (!existing) return res.status(404).json({ error: '记录不存在' });
    if (existing.order_id) return res.status(400).json({ error: '订单产生的流水请通过取消订单冲销' });
    await query('DELETE FROM dbo.ledger_entries WHERE id = @id', { id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
