import { Router } from 'express';
import { getPool, query, queryOne, sql } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';
import { isAiConfigured, parseOrderText, parseOrderImage, transcribeAudio } from '../ai.js';
import { sendCsv } from '../csv.js';
import { writeLog, writePointEntry } from '../audit.js';

const router = Router();
router.use(authMiddleware);

const statusLabel = (s) => (s === 'completed' ? '已完成' : s === 'cancelled' ? '已取消' : '已确认');

function makeOrderNo() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const ts = String(Date.now()).slice(-9);
  const rand = String(Math.floor(Math.random() * 9000) + 1000);
  return `ORD${ymd}${ts}${rand}`;
}

async function getActiveProducts() {
  const res = await query(`SELECT id, name, unit, price, stock FROM dbo.products WHERE status = 'active'`);
  return res.recordset;
}

// 先进先出扣减采购批次，返回本次出库成本；无批次覆盖的历史库存按当前成本价兜底
async function consumeFifo(tx, { productId, orderId, orderItemId, qty, fallbackCost = 0 }) {
  const batches = (await new sql.Request(tx).input('product_id', sql.Int, productId)
    .query(`SELECT id, unit_cost, remaining FROM dbo.purchase_batches WITH (UPDLOCK, HOLDLOCK)
      WHERE product_id = @product_id AND remaining > 0 ORDER BY purchased_at ASC, id ASC`)).recordset;
  let left = qty;
  let cost = 0;
  for (const bt of batches) {
    if (left <= 0) break;
    const take = Math.min(left, Number(bt.remaining));
    const unitCost = Number(bt.unit_cost || 0);
    const upd = await new sql.Request(tx).input('bid', sql.Int, bt.id).input('take', sql.Int, take)
      .query(`UPDATE dbo.purchase_batches SET remaining = remaining - @take WHERE id = @bid AND remaining >= @take`);
    if (!upd.rowsAffected[0]) continue;
    const u = new sql.Request(tx);
    u.input('order_id', sql.Int, orderId);
    u.input('order_item_id', sql.Int, orderItemId);
    u.input('batch_id', sql.Int, bt.id);
    u.input('quantity', sql.Int, take);
    u.input('unit_cost', sql.Decimal(18, 2), unitCost);
    await u.query(`INSERT INTO dbo.order_batch_usages (order_id, order_item_id, batch_id, quantity, unit_cost)
      VALUES (@order_id, @order_item_id, @batch_id, @quantity, @unit_cost)`);
    cost += take * unitCost;
    left -= take;
  }
  if (left > 0) cost += left * Number(fallbackCost || 0);
  return Math.round(cost * 100) / 100;
}

router.get('/', async (req, res, next) => {
  try {
    const { status = '', source = '', keyword = '', page = 1, page_size = 20 } = req.query;
    const pageNum = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(page_size) || 20));
    const conditions = ['1=1'];
    const params = {};
    if (status) { conditions.push('o.status = @status'); params.status = status; }
    if (source) { conditions.push('o.source = @source'); params.source = source; }
    if (keyword) { conditions.push('(o.order_no LIKE @kw OR o.customer_name LIKE @kw)'); params.kw = `%${keyword}%`; }
    if (req.user.role !== 'admin') { conditions.push('o.created_by = @uid'); params.uid = req.user.id; }
    const where = conditions.join(' AND ');
    const countRes = await queryOne(`SELECT COUNT(*) AS cnt FROM dbo.orders o WHERE ${where}`, params);
    const result = await query(
      `SELECT o.*, u.display_name AS creator_name,
              (SELECT COUNT(*) FROM dbo.order_items i WHERE i.order_id = o.id) AS item_count
       FROM dbo.orders o LEFT JOIN dbo.users u ON u.id = o.created_by
       WHERE ${where}
       ORDER BY o.created_at DESC
       OFFSET @offset ROWS FETCH NEXT @pagesize ROWS ONLY`,
      { ...params, offset: (pageNum - 1) * pageSize, pagesize: pageSize }
    );
    res.json({ total: countRes.cnt, page: pageNum, page_size: pageSize, items: result.recordset });
  } catch (err) {
    next(err);
  }
});

router.get('/export.csv', adminMiddleware, async (req, res, next) => {
  try {
    const { status = '', source = '', keyword = '' } = req.query;
    const conditions = ['1=1'];
    const params = {};
    if (status) { conditions.push('o.status = @status'); params.status = status; }
    if (source) { conditions.push('o.source = @source'); params.source = source; }
    if (keyword) {
      conditions.push('(o.order_no LIKE @kw OR o.customer_name LIKE @kw OR o.remark LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    const result = await query(`SELECT o.*, u.display_name AS creator_name
      FROM dbo.orders o LEFT JOIN dbo.users u ON u.id = o.created_by
      WHERE ${conditions.join(' AND ')}
      ORDER BY o.created_at DESC`, params);
    const rows = result.recordset.map((r) => [
      r.order_no, r.customer_name || '', r.source, statusLabel(r.status),
      Number(r.original_amount || 0).toFixed(2),
      Number(r.points_used || 0), Number(r.points_discount || 0).toFixed(2),
      Number(r.total_amount).toFixed(2), Number(r.points_reward || 0),
      r.remark || '', r.creator_name || '', r.created_at
    ]);
    sendCsv(res, '订单记录.csv',
      ['订单号', '客户', '来源', '状态', '商品原价', '使用积分', '积分抵扣', '实付金额', '获得积分', '备注', '操作人', '时间'],
      rows);
  } catch (err) {
    next(err);
  }
});

router.get('/export-detail.csv', adminMiddleware, async (req, res, next) => {
  try {
    const { status = '', source = '', keyword = '', from = '', to = '' } = req.query;
    const conditions = ['1=1'];
    const params = {};
    if (status) { conditions.push('o.status = @status'); params.status = status; }
    if (source) { conditions.push('o.source = @source'); params.source = source; }
    if (keyword) {
      conditions.push('(o.order_no LIKE @kw OR o.customer_name LIKE @kw OR o.remark LIKE @kw)');
      params.kw = `%${keyword}%`;
    }
    if (from) { conditions.push('o.created_at >= @from'); params.from = `${from} 00:00:00`; }
    if (to) { conditions.push('o.created_at < @to'); params.to = `${to} 23:59:59.999`; }
    const result = await query(`SELECT o.order_no, o.customer_name, o.source, o.status,
        o.points_used, o.points_discount, o.total_amount, o.remark, o.created_at,
        u.display_name AS creator_name,
        i.product_name, i.unit, i.unit_price, i.quantity, i.subtotal, i.cost_amount
      FROM dbo.orders o
      LEFT JOIN dbo.users u ON u.id = o.created_by
      JOIN dbo.order_items i ON i.order_id = o.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY o.created_at DESC, i.id`, params);
    const rows = result.recordset.map((r) => [
      r.order_no, r.customer_name || '', r.source, statusLabel(r.status),
      r.product_name || '', r.unit || '',
      Number(r.unit_price || 0).toFixed(2), Number(r.quantity || 0), Number(r.subtotal || 0).toFixed(2),
      Number(r.cost_amount || 0).toFixed(2),
      Number(r.total_amount || 0).toFixed(2), Number(r.points_used || 0),
      r.remark || '', r.creator_name || '', r.created_at
    ]);
    sendCsv(res, '订单明细.csv',
      ['订单号', '客户', '来源', '状态', '商品', '单位', '单价', '数量', '小计', '成本', '订单实付', '使用积分', '备注', '操作人', '时间'],
      rows);
  } catch (err) {
    next(err);
  }
});

// 有客户名的去重清单（对账单选择用）
router.get('/customers', adminMiddleware, async (req, res, next) => {
  try {
    const result = await query(`SELECT DISTINCT LTRIM(RTRIM(customer_name)) AS customer_name
      FROM dbo.orders
      WHERE customer_name IS NOT NULL AND LTRIM(RTRIM(customer_name)) <> N''
      ORDER BY customer_name`);
    res.json({ items: result.recordset.map((r) => r.customer_name) });
  } catch (err) {
    next(err);
  }
});

// 客户月度对账单：订单汇总 + 商品明细 + 合计（不含已取消订单）
router.get('/statement.csv', adminMiddleware, async (req, res, next) => {
  try {
    const customer = String(req.query.customer || '').trim();
    const month = String(req.query.month || '').trim();
    if (!customer) return res.status(400).json({ error: '请选择客户名称' });
    if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: '月份格式须为 YYYY-MM，如 2026-12' });
    const [y, m] = month.split('-').map(Number);
    if (m < 1 || m > 12) return res.status(400).json({ error: '月份不正确' });
    const from = `${month}-01 00:00:00`;
    const nextY = m === 12 ? y + 1 : y;
    const nextM = m === 12 ? 1 : m + 1;
    const to = `${nextY}-${String(nextM).padStart(2, '0')}-01 00:00:00`;
    const params = { customer, from, to };

    const ordersRes = await query(`SELECT o.*, u.display_name AS creator_name
      FROM dbo.orders o LEFT JOIN dbo.users u ON u.id = o.created_by
      WHERE o.customer_name = @customer AND o.status <> N'cancelled'
        AND o.created_at >= @from AND o.created_at < @to
      ORDER BY o.created_at ASC`, params);
    const orders = ordersRes.recordset;
    const itemsRes = await query(`SELECT i.order_id, i.product_name, i.unit, i.unit_price, i.quantity, i.subtotal
      FROM dbo.order_items i JOIN dbo.orders o ON o.id = i.order_id
      WHERE o.customer_name = @customer AND o.status <> N'cancelled'
        AND o.created_at >= @from AND o.created_at < @to
      ORDER BY i.order_id, i.id`, params);

    const rows = [];
    rows.push([`客户：${customer}`, `月份：${month}`, '', '', '', '', '', '', '']);
    rows.push(['—— 订单汇总 ——']);
    rows.push([]);
    let totalCount = 0;
    let totalAmount = 0;
    let completedAmount = 0;
    for (const o of orders) {
      const amt = Number(o.total_amount || 0);
      totalCount++;
      totalAmount += amt;
      if (o.status === 'completed') completedAmount += amt;
      rows.push([
        o.order_no, statusLabel(o.status), o.created_at,
        Number(o.original_amount || 0).toFixed(2),
        Number(o.points_discount || 0).toFixed(2), amt.toFixed(2),
        Number(o.points_used || 0), o.creator_name || '', o.remark || ''
      ]);
    }
    rows.push(['合计', `${totalCount} 单`, '', '', '', totalAmount.toFixed(2), '', '', '']);
    rows.push([`其中已完成：¥${completedAmount.toFixed(2)}`, '', '', '', '', '', '', '', '']);
    rows.push([]);
    rows.push(['—— 商品明细 ——']);
    rows.push(['订单号', '商品', '单位', '单价', '数量', '小计']);
    const orderNoMap = new Map(orders.map((o) => [o.id, o.order_no]));
    for (const it of itemsRes.recordset) {
      rows.push([
        orderNoMap.get(it.order_id) || '', it.product_name || '', it.unit || '',
        Number(it.unit_price || 0).toFixed(2), Number(it.quantity || 0), Number(it.subtotal || 0).toFixed(2)
      ]);
    }
    const safeCustomer = customer.replace(/[\\/:*?"<>|]/g, '_');
    sendCsv(res, `客户对账单_${safeCustomer}_${month}.csv`,
      ['订单号', '状态', '时间', '商品原价', '积分抵扣', '实付金额', '使用积分', '操作人', '备注'], rows);
  } catch (err) {
    next(err);
  }
});

router.get('/my/export.csv', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT o.*, i.product_name, i.unit, i.unit_price, i.quantity, i.subtotal
       FROM dbo.orders o JOIN dbo.order_items i ON i.order_id = o.id
       WHERE o.created_by = @uid ORDER BY o.created_at DESC, i.id`,
      { uid: req.user.id }
    );
    const rows = result.recordset.map((r) => [
      r.order_no, statusLabel(r.status), r.customer_name || '',
      r.product_name, r.unit, Number(r.unit_price).toFixed(2), Number(r.quantity), Number(r.subtotal).toFixed(2),
      Number(r.points_used || 0), Number(r.points_discount || 0).toFixed(2),
      Number(r.original_amount || 0).toFixed(2), Number(r.total_amount).toFixed(2),
      Number(r.points_reward || 0), r.remark || '', r.created_at
    ]);
    sendCsv(res, '我的订单.csv',
      ['订单号', '状态', '客户', '商品', '单位', '单价', '数量', '小计', '使用积分', '积分抵扣', '商品原价', '实付金额', '获得积分', '备注', '下单时间'],
      rows);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const order = await queryOne(
      `SELECT o.*, u.display_name AS creator_name, a.original_name AS attachment_name, a.kind AS attachment_kind
       FROM dbo.orders o
       LEFT JOIN dbo.users u ON u.id = o.created_by
       LEFT JOIN dbo.attachments a ON a.id = o.attachment_id
       WHERE o.id = @id`,
      { id }
    );
    if (!order) return res.status(404).json({ error: '订单不存在' });
    if (req.user.role !== 'admin' && order.created_by !== req.user.id) {
      return res.status(403).json({ error: '无权查看此订单' });
    }
    const items = await query('SELECT * FROM dbo.order_items WHERE order_id = @id ORDER BY id', { id });
    res.json({ order, items: items.recordset });
  } catch (err) {
    next(err);
  }
});

router.post('/parse', async (req, res, next) => {
  const { text, attachment_id } = req.body || {};
  try {
    if (!isAiConfigured()) {
      return res.status(503).json({ error: '未配置 AI_API_KEY / AI_BASE_URL，请手动选品下单' });
    }
    const products = await getActiveProducts();
    let result;
    if (attachment_id) {
      const att = await queryOne('SELECT * FROM dbo.attachments WHERE id = @id AND (created_by = @uid OR @isAdmin = 1)',
        { id: Number(attachment_id), uid: req.user.id, isAdmin: req.user.role === 'admin' ? 1 : 0 });
      if (!att) return res.status(404).json({ error: '附件不存在' });
      if (att.kind === 'audio') {
        const transcript = await transcribeAudio(att.file_path, att.mime_type || 'audio/webm');
        await query(
          `UPDATE dbo.attachments SET parse_status = 'parsed', parsed_text = @t WHERE id = @id`,
          { id: att.id, t: transcript }
        );
        result = await parseOrderText(transcript, products);
        result.raw_text = transcript;
      } else {
        result = await parseOrderImage(att.file_path, att.mime_type || 'image/jpeg', products);
        await query(`UPDATE dbo.attachments SET parse_status = 'parsed' WHERE id = @id`, { id: att.id });
      }
    } else if (text && String(text).trim()) {
      result = await parseOrderText(String(text).trim(), products);
    } else {
      return res.status(400).json({ error: '请提供 text 或 attachment_id' });
    }
    res.json(result);
  } catch (err) {
    if (attachment_id) {
      try {
        await query(
          `UPDATE dbo.attachments SET parse_status = 'failed' WHERE id = @id AND (created_by = @uid OR @isAdmin = 1)`,
          { id: Number(attachment_id), uid: req.user.id, isAdmin: req.user.role === 'admin' ? 1 : 0 }
        );
      } catch {}
    }
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const reqTx = new sql.Request(tx);
    const body = req.body || {};
    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (!rawItems.length) {
      await tx.rollback();
      return res.status(400).json({ error: '订单至少需要一项商品' });
    }
    if (rawItems.length > 200) {
      await tx.rollback();
      return res.status(400).json({ error: '订单商品行数不能超过 200 行' });
    }
    const allowedSources = ['web', 'miniprogram', 'wecom', 'text', 'image', 'voice'];
    const source = allowedSources.includes(body.source) ? body.source : 'web';
    let attachmentId = null;
    if (body.attachment_id) {
      const att = (await new sql.Request(tx).input('id', sql.Int, Number(body.attachment_id))
        .query('SELECT id FROM dbo.attachments WHERE id = @id')).recordset[0];
      if (!att) {
        await tx.rollback();
        return res.status(400).json({ error: '关联的上传附件不存在' });
      }
      attachmentId = att.id;
    }

    const catalog = (await new sql.Request(tx).query(
      `SELECT id, name, unit, price, stock, cost_price FROM dbo.products WHERE status = 'active'`
    )).recordset;
    const catalogMap = new Map(catalog.map((p) => [Number(p.id), p]));

    const lines = [];
    for (const it of rawItems) {
      const pid = it.product_id ? Number(it.product_id) : null;
      const prod = pid ? catalogMap.get(pid) : null;
      if (pid && !prod) {
        await tx.rollback();
        return res.status(400).json({ error: `商品 ${pid} 不存在或已下架，请刷新商品列表后重试` });
      }
      const quantity = Number(it.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 99999) {
        await tx.rollback();
        return res.status(400).json({ error: '商品数量须为大于 0 且不超过 99999 的数字' });
      }
      let unitPrice;
      let name;
      let unit;
      if (prod) {
        unitPrice = Number(prod.price);
        name = prod.name;
        unit = prod.unit;
      } else {
        unitPrice = Number(it.unit_price);
        if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 999999) {
          await tx.rollback();
          return res.status(400).json({ error: '自定义商品单价须在 0 - 999999 之间' });
        }
        name = String(it.product_name || it.name || '').trim();
        if (!name) {
          await tx.rollback();
          return res.status(400).json({ error: '自定义商品名称不能为空' });
        }
        unit = String(it.unit || '件').trim() || '件';
      }
      lines.push({
        product_id: prod ? prod.id : null,
        product_name: name,
        unit,
        unit_price: unitPrice,
        quantity,
        subtotal: 0
      });
    }
    const demand = new Map();
    for (const line of lines) {
      if (line.product_id) {
        if (!Number.isInteger(line.quantity)) {
          await tx.rollback();
          return res.status(400).json({ error: `${line.product_name} 为库存商品，数量须为整数` });
        }
        demand.set(line.product_id, (demand.get(line.product_id) || 0) + line.quantity);
      }
    }
    for (const [pid, qty] of demand) {
      const prod = catalogMap.get(pid);
      if (prod && qty > Number(prod.stock)) {
        await tx.rollback();
        return res.status(400).json({ error: `${prod.name} 库存不足（剩余 ${prod.stock}，需要 ${qty}）` });
      }
    }
    for (const line of lines) {
      line.subtotal = Math.round(line.unit_price * line.quantity * 100) / 100;
    }
    const original = Math.round(lines.reduce((sum, l) => sum + l.subtotal, 0) * 100) / 100;

    const pointsToUse = Number(body.points_to_use || 0);
    if (!Number.isInteger(pointsToUse) || pointsToUse < 0 || pointsToUse % 100 !== 0) {
      await tx.rollback();
      return res.status(400).json({ error: '使用积分须为 100 的整数倍（100 积分抵 1 元）' });
    }
    const maxPoints = Math.floor(original) * 100;
    if (pointsToUse > maxPoints) {
      await tx.rollback();
      return res.status(400).json({ error: '积分抵扣不能超过订单实付金额' });
    }

    // 锁用户行，校验可用积分并冻结（下单时不真扣，订单完成后扣减）
    const userReq = new sql.Request(tx);
    userReq.input('uid', sql.Int, req.user.id);
    const userRow = (await userReq.query(
      `SELECT id, points_available, points_frozen FROM dbo.users WITH (UPDLOCK) WHERE id = @uid`
    )).recordset[0];
    if (!userRow) {
      await tx.rollback();
      return res.status(401).json({ error: '账号不存在' });
    }
    const availableBefore = Number(userRow.points_available || 0);
    const frozenBefore = Number(userRow.points_frozen || 0);
    if (pointsToUse > availableBefore) {
      await tx.rollback();
      return res.status(400).json({ error: `可用积分不足（当前 ${availableBefore}，需 ${pointsToUse}）` });
    }
    const availableAfter = availableBefore - pointsToUse;
    const frozenAfter = frozenBefore + pointsToUse;
    const discount = Math.round((pointsToUse / 100) * 100) / 100;
    const payable = Math.round((original - discount) * 100) / 100;

    if (pointsToUse > 0) {
      const p = new sql.Request(tx);
      p.input('uid', sql.Int, req.user.id);
      p.input('pts', sql.Int, pointsToUse);
      await p.query(`UPDATE dbo.users SET points_available = points_available - @pts,
        points_frozen = points_frozen + @pts WHERE id = @uid`);
    }

    reqTx.input('order_no', sql.NVarChar(40), makeOrderNo());
    reqTx.input('customer_name', sql.NVarChar(100), body.customer_name ? String(body.customer_name).trim() : null);
    reqTx.input('source', sql.NVarChar(20), source);
    reqTx.input('original_amount', sql.Decimal(18, 2), original);
    reqTx.input('points_used', sql.Int, pointsToUse);
    reqTx.input('points_discount', sql.Decimal(18, 2), discount);
    reqTx.input('total_amount', sql.Decimal(18, 2), payable);
    reqTx.input('remark', sql.NVarChar(sql.MAX), body.remark ? String(body.remark) : null);
    reqTx.input('attachment_id', sql.Int, attachmentId);
    reqTx.input('created_by', sql.Int, req.user.id);
    const insertOrderSql = `INSERT INTO dbo.orders
      (order_no, customer_name, source, original_amount, points_used, points_discount, total_amount,
       remark, attachment_id, created_by)
      OUTPUT INSERTED.* VALUES
      (@order_no, @customer_name, @source, @original_amount, @points_used, @points_discount, @total_amount,
       @remark, @attachment_id, @created_by)`;
    let order = null;
    // 订单号带 UNIQUE 约束，碰撞时重新生成并重试（最多 3 次）
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const orderRes = await reqTx.query(insertOrderSql);
        order = orderRes.recordset[0];
        break;
      } catch (e) {
        const isDup = e && (e.number === 2627 || e.number === 2601);
        if (!isDup || attempt === 2) throw e;
        reqTx.input('order_no', sql.NVarChar(40), makeOrderNo());
      }
    }

    if (pointsToUse > 0) {
      await writePointEntry(tx, {
        userId: req.user.id, orderId: order.id, changeType: 'freeze', points: pointsToUse,
        availableAfter, frozenAfter, remark: `订单 ${order.order_no} 占用积分`, createdBy: req.user.id
      });
    }

    for (const line of lines) {
      const r = new sql.Request(tx);
      r.input('order_id', sql.Int, order.id);
      r.input('product_id', sql.Int, line.product_id);
      r.input('product_name', sql.NVarChar(200), line.product_name);
      r.input('unit', sql.NVarChar(20), line.unit);
      r.input('unit_price', sql.Decimal(18, 2), line.unit_price);
      r.input('quantity', sql.Decimal(18, 3), line.quantity);
      r.input('subtotal', sql.Decimal(18, 2), line.subtotal);
      const itemRes = await r.query(`INSERT INTO dbo.order_items
        (order_id, product_id, product_name, unit, unit_price, quantity, subtotal)
        OUTPUT INSERTED.id VALUES (@order_id, @product_id, @product_name, @unit, @unit_price, @quantity, @subtotal)`);
      const itemId = itemRes.recordset[0].id;

      if (line.product_id) {
        const s = new sql.Request(tx);
        s.input('product_id', sql.Int, line.product_id);
        s.input('qty', sql.Int, Math.round(line.quantity));
        s.input('ref_id', sql.Int, order.id);
        s.input('created_by', sql.Int, req.user.id);
        const upd = await s.query(`UPDATE dbo.products SET stock = stock - @qty, updated_at = SYSDATETIME()
          WHERE id = @product_id AND stock >= @qty`);
        if (!upd.rowsAffected[0]) {
          const err = new Error(`${line.product_name} 库存不足，订单已取消`);
          err.status = 400;
          throw err;
        }
        const prodCost = Number(catalogMap.get(line.product_id)?.cost_price || 0);
        const costAmount = await consumeFifo(tx, {
          productId: line.product_id, orderId: order.id, orderItemId: itemId,
          qty: Math.round(line.quantity), fallbackCost: prodCost
        });
        const c = new sql.Request(tx);
        c.input('item_id', sql.Int, itemId);
        c.input('cost', sql.Decimal(18, 2), costAmount);
        await c.query(`UPDATE dbo.order_items SET cost_amount = @cost WHERE id = @item_id`);
        await s.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, ref_id, remark, created_by)
          VALUES (@product_id, -@qty, N'order', @ref_id, N'订单出库', @created_by)`);
      }
    }

    if (payable > 0) {
      const l = new sql.Request(tx);
      l.input('order_id', sql.Int, order.id);
      l.input('amount', sql.Decimal(18, 2), payable);
      l.input('description', sql.NVarChar(500), `订单 ${order.order_no} 收入`);
      l.input('created_by', sql.Int, req.user.id);
      await l.query(`INSERT INTO dbo.ledger_entries (order_id, direction, amount, category, description, created_by)
        VALUES (@order_id, N'income', @amount, N'订单收入', @description, @created_by)`);
    }

    await writeLog(tx, req, '创建订单', order.order_no, `实付 ¥${payable.toFixed(2)}，占用积分 ${pointsToUse}`);
    await tx.commit();
    res.status(201).json({
      order, items: lines,
      points: { available: availableAfter, frozen: frozenAfter, used: pointsToUse }
    });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

// 后台标记订单完成：扣减占用积分 + 按实付金额 1:1 发放积分
router.post('/:id/complete', adminMiddleware, async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const id = Number(req.params.id);
    const orderRes = await new sql.Request(tx).input('id', sql.Int, id)
      .query(`SELECT * FROM dbo.orders WITH (UPDLOCK) WHERE id = @id`);
    const order = orderRes.recordset[0];
    if (!order) {
      await tx.rollback();
      return res.status(404).json({ error: '订单不存在' });
    }
    if (order.status !== 'confirmed') {
      await tx.rollback();
      return res.status(400).json({ error: '只有「已确认」的订单可以标记为已完成' });
    }
    const pointsUsed = Number(order.points_used || 0);
    const reward = Math.floor(Number(order.total_amount));
    let available = 0;
    let frozen = 0;

    if (order.created_by) {
      const uRes = await new sql.Request(tx).input('uid', sql.Int, order.created_by)
        .query(`SELECT points_available, points_frozen FROM dbo.users WITH (UPDLOCK) WHERE id = @uid`);
      const u = uRes.recordset[0];
      if (u) {
        available = Number(u.points_available || 0);
        frozen = Number(u.points_frozen || 0);
        if (pointsUsed > 0) {
          frozen = Math.max(0, frozen - pointsUsed);
          const f = new sql.Request(tx);
          f.input('uid', sql.Int, order.created_by);
          f.input('pts', sql.Int, pointsUsed);
          await f.query(`UPDATE dbo.users SET points_frozen = CASE WHEN points_frozen >= @pts THEN points_frozen - @pts ELSE 0 END WHERE id = @uid`);
          await writePointEntry(tx, {
            userId: order.created_by, orderId: order.id, changeType: 'redeem', points: pointsUsed,
            availableAfter: available, frozenAfter: frozen,
            remark: `订单 ${order.order_no} 完成，扣减占用积分`, createdBy: req.user.id
          });
        }
        if (reward > 0) {
          available += reward;
          const e = new sql.Request(tx);
          e.input('uid', sql.Int, order.created_by);
          e.input('pts', sql.Int, reward);
          await e.query(`UPDATE dbo.users SET points_available = points_available + @pts WHERE id = @uid`);
          await writePointEntry(tx, {
            userId: order.created_by, orderId: order.id, changeType: 'earn', points: reward,
            availableAfter: available, frozenAfter: frozen,
            remark: `订单 ${order.order_no} 完成，实付 ¥${Number(order.total_amount).toFixed(2)} 获得积分`,
            createdBy: req.user.id
          });
        }
      }
    }

    const upd = await new sql.Request(tx).input('id', sql.Int, id).input('reward', sql.Int, reward)
      .query(`UPDATE dbo.orders SET status = N'completed', points_reward = @reward, completed_at = SYSDATETIME()
        OUTPUT INSERTED.* WHERE id = @id`);
    await writeLog(tx, req, '完成订单', order.order_no, `发放积分 ${reward}，扣减占用积分 ${pointsUsed}`);
    await tx.commit();
    res.json({ ok: true, order: upd.recordset[0], points: { available, frozen, reward, redeemed: pointsUsed } });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

router.post('/:id/cancel', async (req, res, next) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  try {
    await tx.begin();
    const id = Number(req.params.id);
    const orderRes = await new sql.Request(tx).input('id', sql.Int, id)
      .query(`SELECT * FROM dbo.orders WITH (UPDLOCK) WHERE id = @id`);
    const order = orderRes.recordset[0];
    if (!order) {
      await tx.rollback();
      return res.status(404).json({ error: '订单不存在' });
    }
    if (req.user.role !== 'admin' && order.created_by !== req.user.id) {
      await tx.rollback();
      return res.status(403).json({ error: '无权操作此订单' });
    }
    if (order.status === 'completed') {
      await tx.rollback();
      return res.status(400).json({ error: '已完成的订单不能取消' });
    }
    if (order.status !== 'confirmed') {
      await tx.rollback();
      return res.status(400).json({ error: '订单已取消，请勿重复操作' });
    }

    const upd = await new sql.Request(tx).input('id', sql.Int, id)
      .query(`UPDATE dbo.orders SET status = N'cancelled' OUTPUT INSERTED.* WHERE id = @id`);

    // 释放占用积分
    const pointsUsed = Number(order.points_used || 0);
    if (pointsUsed > 0 && order.created_by) {
      const uRes = await new sql.Request(tx).input('uid', sql.Int, order.created_by)
        .query(`SELECT points_available, points_frozen FROM dbo.users WITH (UPDLOCK) WHERE id = @uid`);
      const u = uRes.recordset[0];
      if (u) {
        const available = Number(u.points_available || 0) + pointsUsed;
        const frozen = Math.max(0, Number(u.points_frozen || 0) - pointsUsed);
        const p = new sql.Request(tx);
        p.input('uid', sql.Int, order.created_by);
        p.input('pts', sql.Int, pointsUsed);
        await p.query(`UPDATE dbo.users SET points_available = points_available + @pts,
          points_frozen = CASE WHEN points_frozen >= @pts THEN points_frozen - @pts ELSE 0 END WHERE id = @uid`);
        await writePointEntry(tx, {
          userId: order.created_by, orderId: order.id, changeType: 'unfreeze', points: pointsUsed,
          availableAfter: available, frozenAfter: frozen,
          remark: `订单 ${order.order_no} 取消，释放占用积分`, createdBy: req.user.id
        });
      }
    }

    // 先进先出批次回滚：归还该订单占用的批次余量
    const usages = (await new sql.Request(tx).input('order_id', sql.Int, id)
      .query(`SELECT batch_id, quantity FROM dbo.order_batch_usages WHERE order_id = @order_id`)).recordset;
    for (const u of usages) {
      const b = new sql.Request(tx);
      b.input('bid', sql.Int, u.batch_id);
      b.input('qty', sql.Int, u.quantity);
      await b.query(`UPDATE dbo.purchase_batches SET remaining = remaining + @qty WHERE id = @bid`);
    }
    await new sql.Request(tx).input('order_id', sql.Int, id)
      .query(`DELETE FROM dbo.order_batch_usages WHERE order_id = @order_id`);

    await new sql.Request(tx).input('order_id', sql.Int, id)
      .query(`DELETE FROM dbo.ledger_entries WHERE order_id = @order_id`);

    const items = (await new sql.Request(tx).input('order_id', sql.Int, id)
      .query(`SELECT product_id, quantity FROM dbo.order_items WHERE order_id = @order_id AND product_id IS NOT NULL`)).recordset;
    for (const it of items) {
      const s = new sql.Request(tx);
      s.input('product_id', sql.Int, it.product_id);
      s.input('qty', sql.Int, Math.round(Number(it.quantity)));
      s.input('ref_id', sql.Int, id);
      await s.query(`UPDATE dbo.products SET stock = stock + @qty, updated_at = SYSDATETIME() WHERE id = @product_id`);
      await s.query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, ref_id, remark)
        VALUES (@product_id, @qty, N'cancel', @ref_id, N'取消订单退回')`);
    }
    await writeLog(tx, req, '取消订单', order.order_no, `释放占用积分 ${pointsUsed}`);
    await tx.commit();
    res.json({ ok: true, order: upd.recordset[0] });
  } catch (err) {
    try { await tx.rollback(); } catch {}
    next(err);
  }
});

export default router;
