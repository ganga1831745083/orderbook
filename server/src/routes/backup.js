import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { authMiddleware, adminMiddleware } from '../auth.js';

const router = Router();
router.use(authMiddleware, adminMiddleware);
const backupDir = process.env.BACKUP_DIR || '/backup';

router.get('/status', (req, res) => {
  try {
    let files = [];
    if (fs.existsSync(backupDir)) {
      files = fs.readdirSync(backupDir)
        .filter((f) => /\.bak$/i.test(f))
        .map((f) => {
          const stat = fs.statSync(path.join(backupDir, f));
          const m = f.match(/_(\d{8})_(\d{6})\.bak$/i);
          const time = m
            ? `${m[1].slice(0, 4)}-${m[1].slice(4, 6)}-${m[1].slice(6, 8)} ${m[2].slice(0, 2)}:${m[2].slice(2, 4)}:${m[2].slice(4, 6)}`
            : stat.mtime.toISOString().replace('T', ' ').slice(0, 19);
          return { name: f, size_bytes: stat.size, time };
        })
        .sort((a, b) => b.time.localeCompare(a.time));
    }
    res.json({
      ok: true,
      dir: backupDir,
      retention_days: Number(process.env.BACKUP_RETENTION_DAYS || 7),
      count: files.length,
      latest: files[0] || null,
      files: files.slice(0, 10)
    });
  } catch (err) {
    res.status(500).json({ error: '读取备份目录失败：' + err.message });
  }
});

export default router;
