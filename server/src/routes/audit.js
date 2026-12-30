import { Router } from 'express';
import { query } from '../db.js';
import { authMiddleware, adminMiddleware } from '../auth.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size) || 50));
    const countRes = await query('SELECT COUNT(*) AS cnt FROM dbo.operation_logs');
    const result = await query(
      `SELECT * FROM dbo.operation_logs ORDER BY id DESC
       OFFSET @offset ROWS FETCH NEXT @pagesize ROWS ONLY`,
      { offset: (page - 1) * pageSize, pagesize: pageSize }
    );
    res.json({ total: countRes.recordset[0].cnt, page, page_size: pageSize, items: result.recordset });
  } catch (err) {
    next(err);
  }
});

export default router;
