import { Router } from 'express';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';
import { writeLog } from '../audit.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);

function makeStocktakeNo() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `PD${ymd}${String(Date.now()).slice(-6)}${String(Math.floor(Math.random() * 90) + 10)}`;
}

router.get('/', async (req, res, next) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 500));
    const result = await query(
      `SELECT TOP (@limit) o.*, u.display_name AS creator_name,
        (SELECT COUNT(*) FROM dbo.stocktake_items i WHERE i.stocktake_id = o.id) AS item_count,
        (SELECT SUM(ABS(i.diff)) FROM dbo.stocktake_items i WHERE i.stocktake_id = o.id) AS total_diff
       FROM dbo.stocktake_orders o LEFT JOIN dbo.users u ON u.id = o.created_by
       ORDER BY o.id DESC`,
      { limit }
    );
    res.json({ items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const order = await queryOne(
      `SELECT o.*, u.display_name AS creator_name FROM dbo.stocktake_orders o
       LEFT JOIN dbo.users u ON u.id = o.created_by WHERE o.id = @id`,
      { id }
    );
    if (!order) return res.status(404).json({ error: '盘点单不存在' });
    const items = await query('SELECT * FROM dbo.stocktake_items WHERE stocktake_id = @id ORDER BY id', { id });
    res.json({ order, items: items.recordset });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!rawItems.length) { await tx.rollback(); return res.status(400).json({ error: '请至少录入一项商品的实盘数量' }); }
    if (rawItems.length > 500) { await tx.rollback(); return res.status(400).json({ error: '盘点单一次最多 500 行商品' }); }
    const seenIds = new Set();
    const remark = req.body?.remark ? String(req.body.remark).slice(0, 500) : null;
    const orderNo = makeStocktakeNo();
    const o = new sql.Request(tx);
    o.input('order_no', sql.NVarChar(40), orderNo);
    o.input('remark', sql.NVarChar(500), remark);
    o.input('created_by', sql.Int, req.user.id);
    const orderRes = await o.query(`INSERT INTO dbo.stocktake_orders (order_no, remark, created_by)
      OUTPUT INSERTED.* VALUES (@order_no, @remark, @created_by)`);
    const order = orderRes.recordset[0];

    const rows = [];
    for (const it of rawItems) {
      const pid = Number(it.product_id);
      const actual = Number(it.actual_stock);
      if (!Number.isInteger(pid) || !Number.isInteger(actual) || actual < 0) {
        await tx.rollback();
        return res.status(400).json({ error: '实盘数量须为非负整数' });
      }
      if (seenIds.has(pid)) {
        await tx.rollback();
        return res.status(400).json({ error: `商品 ${pid} 在盘点单中重复出现，请合并为一行` });
      }
      seenIds.add(pid);
      const pReq = new sql.Request(tx);
      pReq.input('id', sql.Int, pid);
      const prod = (await pReq.query(`SELECT * FROM dbo.products WITH (UPDLOCK) WHERE id = @id`)).recordset[0];
      if (!prod) { await tx.rollback(); return res.status(400).json({ error: `商品 ${pid} 不存在` }); }
      const systemStock = Number(prod.stock);
      const diff = actual - systemStock;
      const unitCost = Number(prod.cost_price || 0);
      const lineRemark = it.remark ? String(it.remark).slice(0, 300) : null;

      const iReq = new sql.Request(tx);
      iReq.input('stocktake_id', sql.Int, order.id);
      iReq.input('product_id', sql.Int, pid);
      iReq.input('product_name', sql.NVarChar(200), prod.name);
      iReq.input('system_stock', sql.Int, systemStock);
      iReq.input('actual_stock', sql.Int, actual);
      iReq.input('diff', sql.Int, diff);
      iReq.input('unit_cost', sql.Decimal(18, 2), unitCost);
      iReq.input('remark', sql.NVarChar(300), lineRemark);
      await iReq.query(`INSERT INTO dbo.stocktake_items
        (stocktake_id, product_id, product_name, system_stock, actual_stock, diff, unit_cost, remark)
        VALUES (@stocktake_id, @product_id, @product_name, @system_stock, @actual_stock, @diff, @unit_cost, @remark)`);

      if (diff !== 0) {
        const u = new sql.Request(tx);
        u.input('id', sql.Int, pid);
        u.input('stock', sql.Int, actual);
        await u.query(`UPDATE dbo.products SET stock = @stock, updated_at = SYSDATETIME() WHERE id = @id`);
        if (diff > 0) {
          // 盘盈：按当前成本价补建批次
          const b = new sql.Request(tx);
          b.input('product_id', sql.Int, pid);
          b.input('unit_cost', sql.Decimal(18, 2), unitCost);
          b.input('qty', sql.Int, diff);
          b.input('created_by', sql.Int, req.user.id);
          b.input('remark', sql.NVarChar(300), `盘点单 ${orderNo} 盘盈`);
          await b.query(`INSERT INTO dbo.purchase_batches
            (product_id, unit_cost, quantity, remaining, created_by, remark)
            VALUES (@product_id, @unit_cost, @qty, @qty, @created_by, @remark)`);
        } else {
          // 盘亏：按先进先出冲减批次余量
          let left = Math.abs(diff);
          const batches = (await new sql.Request(tx).input('product_id', sql.Int, pid)
            .query(`SELECT id, remaining FROM dbo.purchase_batches WITH (UPDLOCK)
              WHERE product_id = @product_id AND remaining > 0 ORDER BY purchased_at ASC, id ASC`)).recordset;
          for (const bt of batches) {
            if (left <= 0) break;
            const take = Math.min(left, Number(bt.remaining));
            const rb = new sql.Request(tx);
            rb.input('bid', sql.Int, bt.id);
            rb.input('take', sql.Int, take);
            const rbRes = await rb.query(`UPDATE dbo.purchase_batches SET remaining = remaining - @take WHERE id = @bid AND remaining >= @take`);
            if (!rbRes.rowsAffected[0]) continue;
            left -= take;
          }
        }
        const m = new sql.Request(tx);
        m.input('product_id', sql.Int, pid);
        m.input('diff', sql.Int, diff);
        m.input('ref_id', sql.Int, order.id);
        m.input('created_by', sql.Int, req.user.id);
        m.input('remark', sql.NVarChar(500), `盘点单 ${orderNo} ${diff > 0 ? '盘盈' : '盘亏'}`);
        await m.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, ref_id, remark, created_by)
          VALUES (@product_id, @diff, N'adjust', @ref_id, @remark, @created_by)`);
      }
      rows.push({ product_id: pid, product_name: prod.name, system_stock: systemStock, actual_stock: actual, diff });
    }
    await writeLog(tx, req, '库存盘点', orderNo, `共 ${rows.length} 项，差异 ${rows.filter((r) => r.diff !== 0).length} 项`);
    await tx.commit();
    res.status(201).json({ order, items: rows });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

export default router;
