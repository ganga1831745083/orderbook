import 'dotenv/config';
import jwt from 'jsonwebtoken';
import { queryOne } from './db.js';

const SECRET = process.env.JWT_SECRET;
const FORBIDDEN_SECRETS = new Set([
  'change-this-to-a-long-random-secret',
  'orderbook-local-dev-secret-please-change-in-production',
  'please-replace-with-your-own-random-32char-secret',
  'ob9f3a7c2e8b1d4f6a5c0e2d8b7a4e1c9f'
]);
if (!SECRET || SECRET.length < 16 || FORBIDDEN_SECRETS.has(SECRET)) {
  throw new Error('请在 .env 中配置长度不少于 16 位的随机 JWT_SECRET，且不要使用示例值');
}

export function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role, display_name: user.display_name },
    SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

export async function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: '未登录' });
  try {
    const payload = jwt.verify(token, SECRET, { algorithms: ['HS256'] });
    const user = await queryOne('SELECT id, username, role, display_name, status FROM dbo.users WHERE id = @id', { id: payload.id });
    if (!user) return res.status(401).json({ error: '账号不存在' });
    if (user.status === 'disabled') return res.status(403).json({ error: '账号已被停用，请联系管理员' });
    req.user = user;
    next();
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: '登录已过期，请重新登录' });
    }
    next(err);
  }
}

export function adminMiddleware(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}
