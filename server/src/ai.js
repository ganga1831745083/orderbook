import fs from 'node:fs';
import path from 'node:path';
import axios from 'axios';

export function isAiConfigured() {
  return Boolean(process.env.AI_API_KEY && process.env.AI_BASE_URL);
}

function baseUrl() {
  return (process.env.AI_BASE_URL || '').replace(/\/+$/, '');
}

function headers() {
  return { Authorization: `Bearer ${process.env.AI_API_KEY}` };
}

export async function transcribeAudio(filePath, mimeType = 'audio/webm') {
  const form = new FormData();
  const buf = fs.readFileSync(filePath);
  form.append('file', new Blob([buf], { type: mimeType }), path.basename(filePath));
  form.append('model', process.env.AI_ASR_MODEL || 'whisper-1');
  const res = await axios.post(`${baseUrl()}/audio/transcriptions`, form, {
    headers: { ...headers(), ...form.getHeaders?.() },
    timeout: 60000
  });
  return res.data.text || '';
}

function extractJson(text) {
  const cleaned = (text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT = `你是订单解析助手。根据用户输入（文字或图片内容）以及可选的商品清单，提取订单信息。
只输出 JSON，不要输出任何解释文字，格式：
{
  "customer_name": "客户名或空字符串",
  "items": [{"name": "商品名称", "quantity": 1, "unit_price": 0}],
  "remark": "备注或空字符串"
}
要求：
- quantity 为数字，默认 1；unit_price 若未知填 0
- 尽量匹配商品清单中的商品名称，使用清单中的标准名称和价格
- 识别不确定的字段用空字符串或 0，不要编造`;

export async function parseOrderText(text, products = []) {
  if (!isAiConfigured()) {
    return { available: false, message: '未配置 AI_API_KEY / AI_BASE_URL，请手动选品下单', raw_text: text };
  }
  const catalog = products.length
    ? `\n\n当前商品清单：\n${products.map((p) => `- ${p.name} | 单价 ${p.price} | 单位 ${p.unit} | ID ${p.id}`).join('\n')}`
    : '';

  const res = await axios.post(`${baseUrl()}/chat/completions`, {
    model: process.env.AI_MODEL || 'gpt-4o-mini',
    temperature: 0,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT + catalog },
      { role: 'user', content: text }
    ]
  }, { headers: headers(), timeout: 60000 });

  const content = res.data?.choices?.[0]?.message?.content || '';
  const parsed = extractJson(content);
  return {
    available: true,
    raw_text: text,
    customer_name: parsed?.customer_name || '',
    items: Array.isArray(parsed?.items) ? parsed.items : [],
    remark: parsed?.remark || ''
  };
}

export async function parseOrderImage(filePath, mimeType = 'image/jpeg', products = []) {
  if (!isAiConfigured()) {
    return { available: false, message: '未配置 AI_API_KEY / AI_BASE_URL，图片仅保存不解析' };
  }
  const dataUri = `data:${mimeType};base64,${fs.readFileSync(filePath).toString('base64')}`;
  const catalog = products.length
    ? `\n\n当前商品清单：\n${products.map((p) => `- ${p.name} | 单价 ${p.price} | 单位 ${p.unit}`).join('\n')}`
    : '';

  const res = await axios.post(`${baseUrl()}/chat/completions`, {
    model: process.env.AI_MODEL || 'gpt-4o-mini',
    temperature: 0,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT + catalog },
      {
        role: 'user',
        content: [
          { type: 'text', text: '请识别这张图片中的下单内容，提取商品和数量。' },
          { type: 'image_url', image_url: { url: dataUri } }
        ]
      }
    ]
  }, { headers: headers(), timeout: 90000 });

  const content = res.data?.choices?.[0]?.message?.content || '';
  const parsed = extractJson(content);
  return {
    available: true,
    customer_name: parsed?.customer_name || '',
    items: Array.isArray(parsed?.items) ? parsed.items : [],
    remark: parsed?.remark || ''
  };
}
