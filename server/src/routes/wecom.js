import crypto from 'node:crypto';
import { Router } from 'express';

const router = Router();

function checkSignature(token, timestamp, nonce, signature) {
  const str = [token, timestamp, nonce].sort().join('');
  return crypto.createHash('sha1').update(str).digest('hex') === signature;
}

router.get('/callback', (req, res) => {
  const token = process.env.WECOM_TOKEN;
  if (!token) {
    return res.status(501).json({ error: '企业微信回调已预留，配置 WECOM_TOKEN 等参数后启用' });
  }
  const { timestamp, nonce, signature, echostr } = req.query;
  if (!checkSignature(token, timestamp, nonce, signature)) {
    return res.status(403).send('Invalid signature');
  }
  res.send(echostr || '');
});

router.post('/callback', (req, res) => {
  const token = process.env.WECOM_TOKEN;
  if (!token) {
    return res.status(501).json({ error: '企业微信消息处理待接入' });
  }
  const { timestamp, nonce, signature, msg_signature } = req.query;
  const sig = signature || msg_signature;
  if (!sig || !checkSignature(token, timestamp, nonce, sig)) {
    return res.status(403).send('Invalid signature');
  }
  // TODO: 解密消息、识别图片/语音/文字、调用订单解析并回复确认卡片
  res.send('success');
});

export default router;
