import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import { getPool, sql } from '../db.js';
import { authMiddleware } from '../auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadRoot = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(uploadRoot, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const dir = path.join(uploadRoot, day);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname) || '';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  }
});

const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });
const router = Router();
router.use(authMiddleware);

router.post('/', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: '请选择要上传的文件' });
    const mime = req.file.mimetype || '';
    let kind = null;
    if (mime.startsWith('image/')) kind = 'image';
    else if (mime.startsWith('audio/')) kind = 'audio';
    if (!kind) return res.status(400).json({ error: '仅支持图片或音频文件' });

    const rel = path.relative(uploadRoot, req.file.path).split(path.sep).join('/');
    const url = `/uploads/${rel}`;
    const pool = await getPool();
    const reqDb = pool.request();
    reqDb.input('kind', sql.NVarChar(20), kind);
    reqDb.input('original_name', sql.NVarChar(255), Buffer.from(req.file.originalname, 'latin1').toString('utf8'));
    reqDb.input('file_path', sql.NVarChar(500), req.file.path);
    reqDb.input('mime_type', sql.NVarChar(120), mime);
    reqDb.input('size_bytes', sql.Int, req.file.size);
    reqDb.input('created_by', sql.Int, req.user.id);
    const result = await reqDb.query(`INSERT INTO dbo.attachments
      (kind, original_name, file_path, mime_type, size_bytes, created_by)
      OUTPUT INSERTED.* VALUES (@kind, @original_name, @file_path, @mime_type, @size_bytes, @created_by)`);
    res.status(201).json({ attachment: result.recordset[0], url });
  } catch (err) {
    next(err);
  }
});

export default router;
