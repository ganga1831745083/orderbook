import { sql } from './db.js';

export async function writeLog(tx, req, action, target, detail = '') {
  const r = new sql.Request(tx);
  r.input('user_id', sql.Int, req.user?.id ?? null);
  r.input('username', sql.NVarChar(50), req.user?.username ?? null);
  r.input('action', sql.NVarChar(60), action);
  r.input('target', sql.NVarChar(100), target ? String(target).slice(0, 100) : null);
  r.input('detail', sql.NVarChar(500), detail ? String(detail).slice(0, 500) : null);
  await r.query(`INSERT INTO dbo.operation_logs (user_id, username, action, target, detail)
    VALUES (@user_id, @username, @action, @target, @detail)`);
}

// change_type: earn | freeze | unfreeze | redeem
export async function writePointEntry(tx, { userId, orderId = null, changeType, points, availableAfter, frozenAfter, remark = '', createdBy = null }) {
  const r = new sql.Request(tx);
  r.input('user_id', sql.Int, userId);
  r.input('order_id', sql.Int, orderId);
  r.input('change_type', sql.NVarChar(20), changeType);
  r.input('points', sql.Int, points);
  r.input('available_after', sql.Int, availableAfter);
  r.input('frozen_after', sql.Int, frozenAfter);
  r.input('remark', sql.NVarChar(200), remark);
  r.input('created_by', sql.Int, createdBy);
  await r.query(`INSERT INTO dbo.point_entries
    (user_id, order_id, change_type, points, available_after, frozen_after, remark, created_by)
    VALUES (@user_id, @order_id, @change_type, @points, @available_after, @frozen_after, @remark, @created_by)`);
}
