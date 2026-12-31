import sql from 'mssql';
import dotenv from 'dotenv';

dotenv.config();

if (!process.env.DB_PASSWORD) {
  throw new Error('请在 .env 中配置 DB_PASSWORD（数据库密码），不再提供默认值');
}

const config = {
  server: process.env.DB_SERVER || 'localhost\\SQLEXPRESS',
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || 'OrderBookDB',
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
    enableArithAbort: true
  },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 30000
};

let poolPromise;

export function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config).connect().catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

export async function query(text, params = {}) {
  const pool = await getPool();
  const req = pool.request();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) {
      req.input(key, sql.NVarChar(sql.MAX), null);
    } else {
      req.input(key, value);
    }
  }
  return req.query(text);
}

export async function queryOne(text, params = {}) {
  const res = await query(text, params);
  return res.recordset[0] || null;
}

export { sql, config };
