import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { getPool } from './db.js';
import authRoutes from './routes/auth.js';
import productRoutes from './routes/products.js';
import orderRoutes from './routes/orders.js';
import ledgerRoutes from './routes/ledger.js';
import uploadRoutes from './routes/uploads.js';
import wecomRoutes from './routes/wecom.js';
import userRoutes from './routes/users.js';
import auditRoutes from './routes/audit.js';
import profileRoutes from './routes/profile.js';
import categoriesRoutes from './routes/categories.js';
import backupRoutes from './routes/backup.js';
import stocktakeRoutes from './routes/stocktakes.js';
import { ensureSchema } from './migrate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.resolve(__dirname, '../uploads'), {
  setHeaders(res) { res.setHeader('X-Content-Type-Options', 'nosniff'); }
}));
app.use('/static', express.static(path.resolve(__dirname, '../public'), {
  maxAge: '30d',
  setHeaders(res) { res.setHeader('X-Content-Type-Options', 'nosniff'); }
}));

app.get('/api/health', async (req, res) => {
  try {
    await getPool();
    res.json({ ok: true, db: 'connected' });
  } catch (err) {
    res.status(503).json({ ok: false, db: 'disconnected', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/ledger', ledgerRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/wecom', wecomRoutes);
app.use('/api/users', userRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/categories', categoriesRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/stocktakes', stocktakeRoutes);

app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  if (err.status) return res.status(err.status).json({ error: err.message });
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: '文件不能超过 10MB' });
  }
  if (err.code === 'ECONNREFUSED' || err.code === 'ESOCKET' || err.code === 'ETIMEDOUT') {
    return res.status(503).json({ error: '无法连接数据库，请确认 SQL Server 已启动且配置正确' });
  }
  if (err.code === 'EAI_AGAIN' || err.code === 'ECONNABORTED') {
    return res.status(502).json({ error: 'AI 服务连接超时，请检查 AI_BASE_URL 配置或稍后重试' });
  }
  const safeMsg = err.isAxiosError ? 'AI 服务返回错误，请检查密钥与模型配置' : '服务器内部错误';
  res.status(500).json({ error: safeMsg });
});

const port = Number(process.env.PORT || 3000);
ensureSchema()
  .then(() => console.log('[SCHEMA] 数据库结构已校验/补齐'))
  .catch((err) => console.error('[SCHEMA] 自动迁移失败：', err.message))
  .finally(() => {
    app.listen(port, '0.0.0.0', () => {
      console.log(`OrderBook API 已启动: http://localhost:${port}`);
    });
  });
