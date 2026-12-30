import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import multer from 'multer';
import { getPool, sql } from '../db.js';
import { authMiddleware } from '../auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadRoot = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(uploadRoot, { recursive: true });

function detectType(buf) {
  if (!buf || buf.length < 4) return null;
  const ascii = (start, len) => buf.subarray(start, start + len).toString('ascii');
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg', kind: 'image' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: '.png', mime: 'image/png', kind: 'image' };
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return { ext: '.gif', mime: 'image/gif', kind: 'image' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { ext: '.webp', mime: 'image/webp', kind: 'image' };
  if (ascii(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { ext: '.mp3', mime: 'audio/mpeg', kind: 'audio' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return { ext: '.wav', mime: 'audio/wav', kind: 'audio' };
  if (ascii(0, 4) === 'OggS') return { ext: '.ogg', mime: 'audio/ogg', kind: 'audio' };
  if (ascii(0, 4) === 'fLaC') return { ext: '.flac', mime: 'audio/flac', kind: 'audio' };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { ext: '.webm', mime: 'audio/webm', kind: 'audio' };
  return null;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const router = Router();
router.use(authMiddleware);

router.post('/', upload.single('file'), async (req, res, next) => {
  let abs = null;
  try {
    if (!req.file) return res.status(400).json({ error: '请选择要上传的文件' });
    // 按文件头识别真实类型，扩展名由服务端决定，避免伪装 MIME 上传 HTML/脚本
    const detected = detectType(req.file.buffer);
    if (!detected) return res.status(400).json({ error: '仅支持 JPG/PNG/GIF/WebP 图片或 MP3/WAV/OGG/WebM 音频' });

    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const dir = path.join(uploadRoot, day);
    fs.mkdirSync(dir, { recursive: true });
    abs = path.join(dir, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${detected.ext}`);
    await fs.promises.writeFile(abs, req.file.buffer);

    const rel = path.relative(uploadRoot, abs).split(path.sep).join('/');
    const pool = await getPool();
    const reqDb = pool.request();
    reqDb.input('kind', sql.NVarChar(20), detected.kind);
    reqDb.input('original_name', sql.NVarChar(255), Buffer.from(req.file.originalname, 'latin1').toString('utf8').slice(0, 255));
    reqDb.input('file_path', sql.NVarChar(500), abs);
    reqDb.input('mime_type', sql.NVarChar(120), detected.mime);
    reqDb.input('size_bytes', sql.Int, req.file.size);
    reqDb.input('created_by', sql.Int, req.user.id);
    const result = await reqDb.query(`INSERT INTO dbo.attachments
      (kind, original_name, file_path, mime_type, size_bytes, created_by)
      OUTPUT INSERTED.* VALUES (@kind, @original_name, @file_path, @mime_type, @size_bytes, @created_by)`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(201).json({ attachment: result.recordset[0], url: `/uploads/${rel}` });
  } catch (err) {
    if (abs) await fs.promises.unlink(abs).catch(() => {});
    next(err);
  }
});

export default router;
