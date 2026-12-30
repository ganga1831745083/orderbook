import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, config, sql } from './db.js';
import { ensureAdminPassword, seedDemoData } from './init-db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'schema.sql');

function splitBatches(script) {
  return script
    .split(/^\s*GO\s*$/gim)
    .map((s) => s.trim())
    .filter(Boolean);
}

let ensurePromise = null;

// 幂等迁移：绿联复用旧 db-init 容器时，由 server 启动时自动补齐新表与新字段
export function ensureSchema() {
  if (ensurePromise) return ensurePromise;
  ensurePromise = runEnsureSchema().catch((err) => {
    ensurePromise = null;
    throw err;
  });
  return ensurePromise;
}

async function runEnsureSchema() {
  const dbName = config.database || 'OrderBookDB';
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error('DB_NAME 只能包含字母、数字和下划线');
  }
  const schemaText = fs.readFileSync(schemaPath, 'utf8').replace(/OrderBookDB/g, dbName);
  const batches = splitBatches(schemaText);

  const masterConfig = { ...config, database: 'master' };
  const masterPool = await new sql.ConnectionPool(masterConfig).connect();
  try {
    for (const batch of batches) {
      if (/CREATE DATABASE|USE \[/i.test(batch)) {
        await masterPool.request().query(batch);
      }
    }
  } finally {
    await masterPool.close();
  }

  const pool = await getPool();
  let failed = 0;
  for (const batch of batches) {
    if (/CREATE DATABASE|USE \[/i.test(batch)) continue;
    try {
      await pool.request().query(batch);
    } catch (err) {
      failed++;
      console.error('[SCHEMA] 批次执行失败（继续后续迁移）：', err.message, '|', batch.slice(0, 120).replace(/\s+/g, ' '));
    }
  }
  if (failed) console.warn(`[SCHEMA] 共 ${failed} 个批次失败，请检查上方日志`);
  await ensureAdminPassword(pool);
  await seedDemoData(pool);
}
