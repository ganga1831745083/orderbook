import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { authMiddleware, adminMiddleware } from '../auth.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);
const backupDir = process.env.BACKUP_DIR || '/backup';

router.get('/status', async (req, res) => {
  try {
    let exists = false;
    let files = [];
    try {
      const entries = await fs.readdir(backupDir);
      exists = true;
      for (const f of entries) {
        if (!/\.bak$/i.test(f)) continue;
        const stat = await fs.stat(path.join(backupDir, f));
        if (!stat.isFile()) continue;
        const m = f.match(/_(\d{8})_(\d{6})\.bak$/i);
        const time = m
          ? `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)} ${m[2].slice(0, 2)}:${m[2].slice(2, 4)}:${m[2].slice(4, 6)}`
          : stat.mtime.toISOString().replace('T', ' ').slice(0, 19);
        files.push({ name: f, size_bytes: stat.size, time });
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    files.sort((a, b) => b.time.localeCompare(a.time));
    const retention = Number(process.env.BACKUP_RETENTION_DAYS || 7);
    res.json({
      ok: exists,
      exists,
      dir: backupDir,
      retention_days: Number.isFinite(retention) && retention > 0 ? retention : 7,
      count: files.length,
      latest: files[0] || null,
      files: files.slice(0, 10)
    });
  } catch (err) {
    console.error('[BACKUP] 读取备份目录失败：', err.message);
    res.status(500).json({ error: '读取备份目录失败，请检查 /backup 挂载与权限' });
  }
});

export default router;
