import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import sql from 'mssql';
import { config } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'schema.sql');

const CATEGORIES = [
  ['饮品', 10, '光明食品', '/static/seed/coffee.jpg'],
  ['零食', 20, '优选供应链', '/static/seed/cookie.jpg'],
  ['日用', 30, '家洁商贸', '/static/seed/tissue.jpg'],
  ['文具', 40, '文具批发', '/static/seed/notebook.jpg'],
  ['粮油调味', 50, '丰禾粮油', '/static/seed/grain.jpg'],
  ['乳品烘焙', 60, '鲜乳配送', '/static/seed/dairy.jpg'],
  ['个护清洁', 70, '家洁商贸', '/static/seed/care.jpg'],
  ['家居收纳', 80, '宜居家居', '/static/seed/tissue.jpg'],
  ['茶酒冲调', 90, '茗茶酒业', '/static/seed/coffee.jpg'],
  ['数码配件', 100, '数码优选', '/static/seed/digital.jpg']
];

// 10 个分类 × 10 件不重复商品，共 100 件
// [名称, SKU, 分类, 单位, 售价, 图片(留空按分类默认), 备注]
const DEMO_PRODUCTS = [
  // 饮品
  ['矿泉水 550ml', 'SKU001', '饮品', '瓶', 2.00, '/static/seed/water.jpg', '会议用水'],
  ['美式咖啡', 'SKU002', '饮品', '杯', 18.00, '', '冰/热可选'],
  ['拿铁咖啡', 'SKU003', '饮品', '杯', 22.00, '', '含奶'],
  ['抹茶拿铁', 'SKU004', '饮品', '杯', 24.00, '', '新品'],
  ['冰红茶', 'SKU013', '饮品', '瓶', 6.00, '', '500ml'],
  ['鲜榨橙汁', 'SKU014', '饮品', '瓶', 12.00, '', '无添加'],
  ['苏打气泡水', 'SKU015', '饮品', '罐', 5.00, '', '原味'],
  ['热可可', 'SKU016', '饮品', '杯', 16.00, '', '冬季热饮'],
  ['原味豆奶', 'SKU017', '饮品', '盒', 7.50, '', '植物蛋白'],
  ['柠檬茶', 'SKU018', '饮品', '杯', 8.00, '', '少糖'],
  // 零食
  ['黄油曲奇', 'SKU005', '零食', '盒', 35.00, '/static/seed/cookie.jpg', '礼盒装'],
  ['每日坚果', 'SKU006', '零食', '袋', 12.50, '/static/seed/nuts.jpg', '独立小包装'],
  ['混合果干', 'SKU007', '零食', '袋', 16.00, '/static/seed/nuts.jpg', '无添加'],
  ['海苔脆片', 'SKU019', '零食', '袋', 9.90, '', '即食'],
  ['黑巧克力', 'SKU020', '零食', '块', 19.90, '', '70% 可可'],
  ['薯片原味', 'SKU021', '零食', '袋', 8.50, '', '大包装'],
  ['手工蛋卷', 'SKU022', '零食', '盒', 26.00, '', '酥脆'],
  ['瓜子仁', 'SKU023', '零食', '袋', 11.00, '', '去壳'],
  ['牛肉干', 'SKU024', '零食', '袋', 29.90, '', '五香味'],
  ['苏打饼干', 'SKU025', '零食', '盒', 7.90, '', '咸香'],
  // 日用
  ['抽纸（3 包）', 'SKU008', '日用', '提', 15.00, '', '原生木浆'],
  ['洗手液', 'SKU009', '日用', '瓶', 19.90, '', '温和配方'],
  ['保温杯', 'SKU010', '日用', '个', 59.00, '', '316 不锈钢'],
  ['垃圾袋（加厚）', 'SKU026', '日用', '卷', 9.90, '', '45×50cm'],
  ['洗衣液 2L', 'SKU027', '日用', '瓶', 29.90, '', '低泡易漂'],
  ['牙刷（4 支装）', 'SKU028', '日用', '套', 12.00, '', '软毛'],
  ['牙膏', 'SKU029', '日用', '支', 14.50, '', '清新薄荷'],
  ['竹纤维毛巾', 'SKU030', '日用', '条', 18.00, '', '吸水柔软'],
  ['衣架（10 个）', 'SKU031', '日用', '套', 16.00, '', '防滑'],
  ['保鲜袋', 'SKU032', '日用', '卷', 6.50, '', '食品级'],
  // 文具
  ['A5 笔记本', 'SKU011', '文具', '本', 8.50, '', '80 页'],
  ['中性笔（12 支）', 'SKU012', '文具', '盒', 14.00, '', '0.5mm 黑色'],
  ['文件夹（A4）', 'SKU033', '文具', '个', 12.00, '', '加厚'],
  ['便利贴', 'SKU034', '文具', '本', 6.00, '', '黄色'],
  ['订书机', 'SKU035', '文具', '个', 18.00, '', '含订书钉'],
  ['胶带（3 卷）', 'SKU036', '文具', '套', 9.00, '', '透明'],
  ['荧光笔（6 色）', 'SKU037', '文具', '套', 15.00, '', '淡色系'],
  ['直尺套装', 'SKU038', '文具', '套', 11.00, '', '含三角板'],
  ['计算器', 'SKU039', '文具', '个', 32.00, '', '太阳能'],
  ['档案盒', 'SKU040', '文具', '个', 13.50, '', '55mm'],
  // 粮油调味
  ['东北大米 5kg', 'SKU041', '粮油调味', '袋', 45.00, '', '当季新米'],
  ['食用油 5L', 'SKU042', '粮油调味', '桶', 79.00, '', '调和油'],
  ['生抽酱油', 'SKU043', '粮油调味', '瓶', 12.80, '', '酿造'],
  ['蚝油', 'SKU044', '粮油调味', '瓶', 13.50, '', '提鲜'],
  ['食用盐', 'SKU045', '粮油调味', '袋', 3.50, '', '加碘'],
  ['白糖', 'SKU046', '粮油调味', '袋', 6.80, '', '绵白糖'],
  ['料酒', 'SKU047', '粮油调味', '瓶', 9.90, '', '去腥'],
  ['陈醋', 'SKU048', '粮油调味', '瓶', 8.50, '', '山西老陈醋'],
  ['挂面 1kg', 'SKU049', '粮油调味', '捆', 7.50, '', '细面'],
  ['黑胡椒碎', 'SKU050', '粮油调味', '瓶', 15.00, '', '研磨'],
  // 乳品烘焙
  ['纯牛奶 250ml×12', 'SKU051', '乳品烘焙', '箱', 39.90, '', '全脂'],
  ['酸奶（原味）', 'SKU052', '乳品烘焙', '杯', 6.50, '', '低温'],
  ['淡奶油 1L', 'SKU053', '乳品烘焙', '盒', 28.00, '', '动物性'],
  ['黄油 200g', 'SKU054', '乳品烘焙', '块', 22.00, '', '无盐'],
  ['低筋面粉 1kg', 'SKU055', '乳品烘焙', '袋', 12.00, '', '烘焙专用'],
  ['细砂糖 500g', 'SKU056', '乳品烘焙', '袋', 8.00, '', '烘焙用'],
  ['可可粉 100g', 'SKU057', '乳品烘焙', '罐', 16.00, '', '无糖'],
  ['泡打粉', 'SKU058', '乳品烘焙', '罐', 9.50, '', '双效'],
  ['芝士片', 'SKU059', '乳品烘焙', '袋', 24.00, '', '原味'],
  ['全麦吐司', 'SKU060', '乳品烘焙', '袋', 13.00, '', '切片'],
  // 个护清洁
  ['洗发水 500ml', 'SKU061', '个护清洁', '瓶', 38.00, '', '控油'],
  ['沐浴露 500ml', 'SKU062', '个护清洁', '瓶', 32.00, '', '滋润'],
  ['洗面奶', 'SKU063', '个护清洁', '支', 26.00, '', '氨基酸'],
  ['护手霜', 'SKU064', '个护清洁', '支', 19.90, '', '保湿'],
  ['身体乳', 'SKU065', '个护清洁', '瓶', 35.00, '', '清爽'],
  ['漱口水', 'SKU066', '个护清洁', '瓶', 21.00, '', '薄荷'],
  ['消毒湿巾', 'SKU067', '个护清洁', '包', 12.90, '', '80 抽'],
  ['洁厕灵', 'SKU068', '个护清洁', '瓶', 11.00, '', '强力'],
  ['厨房清洁剂', 'SKU069', '个护清洁', '瓶', 15.80, '', '去油污'],
  ['棉柔巾', 'SKU070', '个护清洁', '包', 16.90, '', '干湿两用'],
  // 家居收纳
  ['收纳箱（大号）', 'SKU071', '家居收纳', '个', 39.00, '', '带盖'],
  ['收纳盒（三件套）', 'SKU072', '家居收纳', '套', 29.00, '', '可叠加'],
  ['真空压缩袋', 'SKU073', '家居收纳', '套', 24.90, '', '含抽气泵'],
  ['鞋架', 'SKU074', '家居收纳', '个', 45.00, '', '三层'],
  ['衣柜分层隔板', 'SKU075', '家居收纳', '个', 22.00, '', '免工具'],
  ['桌面收纳盒', 'SKU076', '家居收纳', '个', 18.00, '', '分格'],
  ['挂钩（6 个）', 'SKU077', '家居收纳', '套', 9.90, '', '免打孔'],
  ['衣物防尘罩', 'SKU078', '家居收纳', '个', 26.00, '', '透明'],
  ['保鲜盒套装', 'SKU079', '家居收纳', '套', 32.00, '', '四件套'],
  ['置物架', 'SKU080', '家居收纳', '个', 49.00, '', '厨房/浴室'],
  // 茶酒冲调
  ['绿茶 100g', 'SKU081', '茶酒冲调', '罐', 28.00, '', '明前'],
  ['红茶 100g', 'SKU082', '茶酒冲调', '罐', 26.00, '', '祁门'],
  ['乌龙茶', 'SKU083', '茶酒冲调', '盒', 32.00, '', '铁观音'],
  ['菊花茶', 'SKU084', '茶酒冲调', '袋', 18.00, '', '清火'],
  ['速溶咖啡', 'SKU085', '茶酒冲调', '盒', 35.00, '', '三合一'],
  ['蜂蜜 500g', 'SKU086', '茶酒冲调', '瓶', 42.00, '', '洋槐'],
  ['红枣枸杞茶', 'SKU087', '茶酒冲调', '盒', 24.00, '', '养生'],
  ['红酒 750ml', 'SKU088', '茶酒冲调', '瓶', 98.00, '', '干红'],
  ['啤酒（6 听）', 'SKU089', '茶酒冲调', '提', 29.00, '', '清爽'],
  ['桂花乌龙', 'SKU090', '茶酒冲调', '盒', 30.00, '', '花茶'],
  // 数码配件
  ['无线鼠标', 'SKU091', '数码配件', '个', 59.00, '', '静音'],
  ['USB-C 数据线', 'SKU092', '数码配件', '条', 19.90, '', '1.5m'],
  ['手机支架', 'SKU093', '数码配件', '个', 24.00, '', '桌面折叠'],
  ['蓝牙耳机', 'SKU094', '数码配件', '副', 129.00, '', '入耳式'],
  ['充电头 20W', 'SKU095', '数码配件', '个', 39.00, '', '快充'],
  ['移动电源', 'SKU096', '数码配件', '个', 89.00, '', '10000mAh'],
  ['键盘膜', 'SKU097', '数码配件', '张', 15.00, '', '透明'],
  ['笔记本内胆包', 'SKU098', '数码配件', '个', 45.00, '', '14 寸'],
  ['网线 3m', 'SKU099', '数码配件', '条', 16.00, '', '千兆'],
  ['电源插排', 'SKU100', '数码配件', '个', 49.00, '', '4 位 3m']
];

function splitBatches(script) {
  return script
    .split(/^\s*GO\s*$/gim)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function runBatch(pool, batch) {
  await pool.request().query(batch);
}

function fmtDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export async function ensureAdminPassword(pool) {
  const adminRow = (await pool.request().query(
    `SELECT password_hash FROM dbo.users WHERE username = N'admin'`
  )).recordset[0];
  if (!adminRow || adminRow.password_hash === '$2a$10$replace.with.bcrypt.hash') {
    const hash = await bcrypt.hash('admin123', 10);
    await pool.request()
      .input('hash', sql.NVarChar(255), hash)
      .query(`UPDATE dbo.users SET password_hash = @hash WHERE username = N'admin'`);
  }
}

function imageMap() {
  const defaultImage = Object.fromEntries(CATEGORIES.map(([name, , , img]) => [name, img]));
  const used = new Set();
  const realDir = path.join(__dirname, '../public/seed/real');
  const result = new Map();
  for (const [name, sku, category, , , image] of DEMO_PRODUCTS) {
    const real = `/static/seed/real/${sku}.jpg`;
    let url;
    if (fs.existsSync(path.join(realDir, `${sku}.jpg`))) url = real;
    else if (image) url = image;
    else if (!used.has(category)) { url = defaultImage[category]; used.add(category); }
    else url = `/static/seed/p/${sku}.svg`;
    result.set(sku, url);
  }
  return result;
}

export async function backfillSeedImages(pool) {
  const images = imageMap();
  const reqDb = pool.request();
  const tuples = [];
  let i = 0;
  for (const [name, sku] of DEMO_PRODUCTS) {
    reqDb.input(`sku${i}`, sql.NVarChar(80), sku);
    reqDb.input(`name${i}`, sql.NVarChar(200), name);
    reqDb.input(`url${i}`, sql.NVarChar(500), images.get(sku));
    tuples.push(`(@sku${i}, @name${i}, @url${i})`);
    i++;
  }
  await reqDb.query(`UPDATE p SET image_url = v.url
    FROM dbo.products p JOIN (VALUES ${tuples.join(',')}) AS v(sku, name, url)
      ON (p.sku = v.sku OR p.name = v.name)
    WHERE p.image_url IS NULL OR p.image_url = N'' OR p.image_url LIKE N'/static/seed/%'`);

  const legacy = [
    ['示例商品-矿泉水', '/static/seed/water.jpg'],
    ['示例商品-咖啡', '/static/seed/coffee.jpg'],
    ['示例商品-笔记本', '/static/seed/notebook.jpg']
  ];
  const lr = pool.request();
  const legacyTuples = legacy.map(([name, url], k) => {
    lr.input(`lname${k}`, sql.NVarChar(200), name);
    lr.input(`lurl${k}`, sql.NVarChar(500), url);
    return `(@lname${k}, @lurl${k})`;
  });
  await lr.query(`UPDATE p SET image_url = v.url
    FROM dbo.products p JOIN (VALUES ${legacyTuples.join(',')}) AS v(name, url)
      ON p.name = v.name
    WHERE p.image_url IS NULL OR p.image_url = N''`);
}

async function createPurchaseBatches(pool, productMap, skus, adminId) {
  const batchMap = new Map();
  const supplierOf = Object.fromEntries(CATEGORIES.map(([name, , sup]) => [name, sup]));
  const priceOf = Object.fromEntries(DEMO_PRODUCTS.map(([, sku, , , price]) => [sku, price]));
  const catItems = new Map();
  for (const p of DEMO_PRODUCTS) {
    if (!skus.includes(p[1])) continue;
    if (!catItems.has(p[2])) catItems.set(p[2], []);
    catItems.get(p[2]).push(p);
  }
  let day = 1;
  for (const [category, items] of catItems) {
    const supplier = supplierOf[category];
    for (let half = 0; half < 2; half++) {
      day++;
      const no = `CG202612${String(day).padStart(2, '0')}-${half + 1}`;
      const group = items.slice(half * 5, half * 5 + 5);
      for (const [, sku] of group) {
        const pid = productMap.get(sku);
        const unitCost = Math.round(priceOf[sku] * (half === 0 ? 0.58 : 0.62) * 100) / 100;
        const qty = 40 + (day % 3) * 20;
        const r = await pool.request()
          .input('pid', sql.Int, pid)
          .input('cost', sql.Decimal(18, 2), unitCost)
          .input('qty', sql.Int, qty)
          .input('supplier', sql.NVarChar(100), supplier)
          .input('no', sql.NVarChar(60), no)
          .input('by', sql.Int, adminId)
          .query(`INSERT INTO dbo.purchase_batches
            (product_id, unit_cost, quantity, remaining, supplier, purchase_no, created_by, remark)
            OUTPUT INSERTED.id VALUES (@pid, @cost, @qty, @qty, @supplier, @no, @by, N'初始采购入库')`);
        const key = `${pid}`;
        if (!batchMap.has(key)) batchMap.set(key, []);
        batchMap.get(key).push({ id: r.recordset[0].id, cost: unitCost, remaining: qty });
        await pool.request().input('pid', sql.Int, pid).input('cost', sql.Decimal(18, 2), unitCost).input('qty', sql.Int, qty)
          .query(`UPDATE dbo.products SET stock = stock + @qty, cost_price = @cost WHERE id = @pid`);
        await pool.request().input('pid', sql.Int, pid).input('qty', sql.Int, qty).input('no', sql.NVarChar(60), no)
          .input('supplier', sql.NVarChar(100), supplier).input('by', sql.Int, adminId)
          .query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, remark, created_by)
            VALUES (@pid, @qty, N'purchase', @supplier + N' ' + @no, @by)`);
      }
    }
  }
  return batchMap;
}

export async function seedDemoData(pool) {
  await backfillSeedImages(pool);
  const exist = await pool.request().query('SELECT COUNT(*) AS cnt FROM dbo.products');
  const fresh = exist.recordset[0].cnt === 0;

  const images = imageMap();
  for (const [name, sort] of CATEGORIES) {
    await pool.request()
      .input('name', sql.NVarChar(80), name)
      .input('sort', sql.Int, sort)
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.categories WHERE name=@name)
        INSERT INTO dbo.categories (name, sort_order) VALUES (@name, @sort)`);
  }

  const existing = (await pool.request().query('SELECT id, sku FROM dbo.products')).recordset;
  const existingBySku = new Map(existing.filter((x) => x.sku).map((x) => [x.sku, x.id]));
  const productMap = new Map(existingBySku);
  const newSkus = [];
  for (const [name, sku, category, unit, price, image, remark] of DEMO_PRODUCTS) {
    if (existingBySku.has(sku)) continue;
    const r = await pool.request()
      .input('name', sql.NVarChar(200), name)
      .input('sku', sql.NVarChar(80), sku)
      .input('category', sql.NVarChar(80), category)
      .input('unit', sql.NVarChar(20), unit)
      .input('price', sql.Decimal(18, 2), price)
      .input('image_url', sql.NVarChar(500), images.get(sku))
      .input('remark', sql.NVarChar(500), remark)
      .query(`INSERT INTO dbo.products (name, sku, category, unit, price, image_url, remark)
        OUTPUT INSERTED.id VALUES (@name, @sku, @category, @unit, @price, @image_url, @remark)`);
    productMap.set(sku, r.recordset[0].id);
    newSkus.push(sku);
  }

  const adminId = (await pool.request().query(`SELECT id FROM dbo.users WHERE username=N'admin'`)).recordset[0].id;
  const batchMap = await createPurchaseBatches(pool, productMap, fresh ? DEMO_PRODUCTS.map((p) => p[1]) : newSkus, adminId);
  if (!fresh) {
    console.log(`[SEED] 已补齐分类与 ${newSkus.length} 件示例商品（未覆盖已有数据）`);
    return;
  }

  const passHash = await bcrypt.hash('123456', 10);
  const customers = [
    ['customer01', '张经理', '13800138001', '上海市浦东新区世纪大道 100 号', '常用客户'],
    ['customer02', '李小姐', '13800138002', '北京市朝阳区建国路 88 号', ''],
    ['customer03', '王先生', '13800138003', '深圳市南山区科技园 5 栋', '']
  ];
  const userMap = new Map();
  for (const [username, display, phone, address, note] of customers) {
    const r = await pool.request()
      .input('username', sql.NVarChar(50), username)
      .input('hash', sql.NVarChar(255), passHash)
      .input('display', sql.NVarChar(100), display)
      .input('phone', sql.NVarChar(30), phone)
      .input('address', sql.NVarChar(300), address)
      .input('note', sql.NVarChar(500), note)
      .query(`INSERT INTO dbo.users (username, password_hash, display_name, role, phone, address, note)
        OUTPUT INSERTED.id VALUES (@username, @hash, @display, N'customer', @phone, @address, @note)`);
    await pool.request().input('id', sql.Int, r.recordset[0].id)
      .query(`UPDATE dbo.users SET points_available = 2000 WHERE id = @id`);
    userMap.set(username, { id: r.recordset[0].id, display, available: 2000, frozen: 0 });
  }

  function makeOrderNo(day, seq) {
    return `ORD202612${String(day).padStart(2, '0')}${String(seq).padStart(4, '0')}`;
  }

  const demoOrders = [
    { day: 20, seq: 1, user: 'customer01', customer: '李女士', status: 'completed', used: 500, remark: '少冰', lines: [['SKU002', 2], ['SKU005', 1], ['SKU006', 1]] },
    { day: 21, seq: 2, user: 'customer02', customer: '王先生', status: 'completed', used: 1000, remark: '', lines: [['SKU003', 2], ['SKU041', 1], ['SKU008', 1]] },
    { day: 22, seq: 3, user: 'customer03', customer: '陈总', status: 'completed', used: 0, remark: '会议用品', lines: [['SKU001', 20], ['SKU011', 5], ['SKU012', 3]] },
    { day: 23, seq: 4, user: 'customer01', customer: '张经理', status: 'completed', used: 200, remark: '', lines: [['SKU051', 2], ['SKU081', 1], ['SKU091', 1]] },
    { day: 24, seq: 5, user: 'customer02', customer: '赵女士', status: 'confirmed', used: 300, remark: '下午送达', lines: [['SKU004', 2], ['SKU061', 1], ['SKU071', 1]] },
    { day: 25, seq: 6, user: 'customer03', customer: '刘先生', status: 'confirmed', used: 200, remark: '', lines: [['SKU009', 1], ['SKU042', 1], ['SKU094', 1]] },
    { day: 26, seq: 7, user: 'customer01', customer: '孙女士', status: 'cancelled', used: 0, remark: '客户取消', lines: [['SKU002', 1]] }
  ];

  for (const od of demoOrders) {
    const u = userMap.get(od.user);
    const orderNo = makeOrderNo(od.day, od.seq);
    const createdAt = fmtDate(new Date(2026, 11, od.day, 9 + od.seq, 15, 0));
    let original = 0;
    const prices = new Map();
    for (const [sku, qty] of od.lines) {
      const p = (await pool.request().input('id', sql.Int, productMap.get(sku))
        .query('SELECT price FROM dbo.products WHERE id=@id')).recordset[0];
      prices.set(sku, Number(p.price));
      original += Number(p.price) * qty;
    }
    original = Math.round(original * 100) / 100;
    const discount = od.used / 100;
    const payable = Math.round((original - discount) * 100) / 100;
    const reward = od.status === 'completed' ? Math.floor(payable) : 0;

    const o = await pool.request()
      .input('no', sql.NVarChar(40), orderNo)
      .input('customer', sql.NVarChar(100), od.customer)
      .input('source', sql.NVarChar(20), 'miniprogram')
      .input('original', sql.Decimal(18, 2), original)
      .input('used', sql.Int, od.used)
      .input('discount', sql.Decimal(18, 2), discount)
      .input('total', sql.Decimal(18, 2), payable)
      .input('reward', sql.Int, reward)
      .input('status', sql.NVarChar(20), od.status)
      .input('remark', sql.NVarChar(sql.MAX), od.remark)
      .input('by', sql.Int, u.id)
      .input('at', sql.NVarChar(30), createdAt)
      .query(`INSERT INTO dbo.orders
        (order_no, customer_name, source, original_amount, points_used, points_discount, total_amount,
         points_reward, status, remark, created_by, created_at)
        OUTPUT INSERTED.id VALUES (@no, @customer, @source, @original, @used, @discount, @total,
         @reward, @status, @remark, @by, @at)`);
    const orderId = o.recordset[0].id;

    if (od.used > 0) {
      u.available -= od.used;
      u.frozen += od.used;
      await pool.request().input('uid', sql.Int, u.id).input('pts', sql.Int, od.used)
        .query(`UPDATE dbo.users SET points_available = points_available - @pts, points_frozen = points_frozen + @pts WHERE id=@uid`);
      await pool.request().input('uid', sql.Int, u.id).input('oid', sql.Int, orderId)
        .input('pts', sql.Int, od.used).input('av', sql.Int, u.available).input('fr', sql.Int, u.frozen)
        .input('at', sql.NVarChar(30), createdAt).input('no', sql.NVarChar(40), orderNo)
        .query(`INSERT INTO dbo.point_entries (user_id, order_id, change_type, points, available_after, frozen_after, remark, created_at)
          VALUES (@uid, @oid, N'freeze', @pts, @av, @fr, N'订单 ' + @no + N' 占用积分', @at)`);
    }
    if (od.status === 'completed') {
      if (od.used > 0) {
        u.frozen -= od.used;
        await pool.request().input('uid', sql.Int, u.id).input('pts', sql.Int, od.used)
          .query(`UPDATE dbo.users SET points_frozen = points_frozen - @pts WHERE id=@uid`);
        await pool.request().input('uid', sql.Int, u.id).input('oid', sql.Int, orderId)
          .input('pts', sql.Int, od.used).input('av', sql.Int, u.available).input('fr', sql.Int, u.frozen)
          .input('at', sql.NVarChar(30), createdAt).input('no', sql.NVarChar(40), orderNo)
          .query(`INSERT INTO dbo.point_entries (user_id, order_id, change_type, points, available_after, frozen_after, remark, created_at)
            VALUES (@uid, @oid, N'redeem', @pts, @av, @fr, N'订单 ' + @no + N' 完成，扣减占用积分', @at)`);
      }
      if (reward > 0) {
        u.available += reward;
        await pool.request().input('uid', sql.Int, u.id).input('pts', sql.Int, reward)
          .query(`UPDATE dbo.users SET points_available = points_available + @pts WHERE id=@uid`);
        await pool.request().input('uid', sql.Int, u.id).input('oid', sql.Int, orderId)
          .input('pts', sql.Int, reward).input('av', sql.Int, u.available).input('fr', sql.Int, u.frozen)
          .input('at', sql.NVarChar(30), createdAt).input('no', sql.NVarChar(40), orderNo)
          .query(`INSERT INTO dbo.point_entries (user_id, order_id, change_type, points, available_after, frozen_after, remark, created_at)
            VALUES (@uid, @oid, N'earn', @pts, @av, @fr, N'订单 ' + @no + N' 完成获得积分', @at)`);
      }
    } else if (od.status === 'cancelled' && od.used > 0) {
      u.available += od.used;
      u.frozen -= od.used;
      await pool.request().input('uid', sql.Int, u.id).input('pts', sql.Int, od.used)
        .query(`UPDATE dbo.users SET points_available = points_available + @pts, points_frozen = points_frozen - @pts WHERE id=@uid`);
    }

    for (const [sku, qty] of od.lines) {
      const pid = productMap.get(sku);
      const prod = (await pool.request().input('id', sql.Int, pid).query('SELECT name, unit, cost_price FROM dbo.products WHERE id=@id')).recordset[0];
      const subtotal = Math.round(prices.get(sku) * qty * 100) / 100;
      const itemRes = await pool.request().input('oid', sql.Int, orderId).input('pid', sql.Int, pid)
        .input('name', sql.NVarChar(200), prod.name).input('unit', sql.NVarChar(20), prod.unit)
        .input('price', sql.Decimal(18, 2), prices.get(sku)).input('qty', sql.Int, qty)
        .input('sub', sql.Decimal(18, 2), subtotal)
        .query(`INSERT INTO dbo.order_items (order_id, product_id, product_name, unit, unit_price, quantity, subtotal)
          OUTPUT INSERTED.id VALUES (@oid, @pid, @name, @unit, @price, @qty, @sub)`);
      const itemId = itemRes.recordset[0].id;
      let costAmount = 0;
      if (od.status !== 'cancelled') {
        let left = qty;
        for (const bt of (batchMap.get(`${pid}`) || [])) {
          if (left <= 0) break;
          if (bt.remaining <= 0) continue;
          const take = Math.min(left, bt.remaining);
          bt.remaining -= take;
          costAmount += take * bt.cost;
          left -= take;
          await pool.request().input('bid', sql.Int, bt.id).input('take', sql.Int, take)
            .query('UPDATE dbo.purchase_batches SET remaining = remaining - @take WHERE id=@bid');
          await pool.request().input('oid', sql.Int, orderId).input('iid', sql.Int, itemId)
            .input('bid', sql.Int, bt.id).input('qty', sql.Int, take).input('cost', sql.Decimal(18, 2), bt.cost)
            .query(`INSERT INTO dbo.order_batch_usages (order_id, order_item_id, batch_id, quantity, unit_cost)
              VALUES (@oid, @iid, @bid, @qty, @cost)`);
        }
        costAmount = Math.round((costAmount + left * Number(prod.cost_price || 0)) * 100) / 100;
        await pool.request().input('pid', sql.Int, pid).input('qty', sql.Int, qty)
          .query('UPDATE dbo.products SET stock = stock - @qty WHERE id=@pid');
        await pool.request().input('pid', sql.Int, pid).input('qty', sql.Int, -qty)
          .input('oid', sql.Int, orderId).input('by', sql.Int, u.id)
          .query(`INSERT INTO dbo.stock_movements (product_id, change_amount, reason, ref_id, remark, created_by)
            VALUES (@pid, @qty, N'order', @oid, N'订单出库', @by)`);
      }
      await pool.request().input('iid', sql.Int, itemId).input('cost', sql.Decimal(18, 2), costAmount)
        .query('UPDATE dbo.order_items SET cost_amount = @cost WHERE id=@iid');
    }

    if (od.status !== 'cancelled' && payable > 0) {
      await pool.request().input('oid', sql.Int, orderId).input('amount', sql.Decimal(18, 2), payable)
        .input('desc', sql.NVarChar(500), `订单 ${orderNo} 收入`).input('by', sql.Int, u.id)
        .query(`INSERT INTO dbo.ledger_entries (order_id, direction, amount, category, description, created_by)
          VALUES (@oid, N'income', @amount, N'订单收入', @desc, @by)`);
    }
  }

  const expenses = [
    [320.00, '采购', '咖啡豆与乳品采购', '2026-12-19 10:00:00'],
    [86.50, '运费', '同城配送费', '2026-12-22 15:30:00'],
    [150.00, '包装', '礼盒包装耗材', '2026-12-25 11:20:00']
  ];
  for (const [amount, category, desc, at] of expenses) {
    await pool.request().input('amount', sql.Decimal(18, 2), amount)
      .input('cat', sql.NVarChar(100), category).input('desc', sql.NVarChar(500), desc)
      .input('at', sql.NVarChar(30), at).input('by', sql.Int, adminId)
      .query(`INSERT INTO dbo.ledger_entries (direction, amount, category, description, created_at, created_by)
        VALUES (N'expense', @amount, @cat, @desc, @at, @by)`);
  }

  const st = await pool.request().input('no', sql.NVarChar(40), 'PD20261228001')
    .input('remark', sql.NVarChar(500), '月末抽盘').input('by', sql.Int, adminId)
    .input('at', sql.NVarChar(30), '2026-12-28 17:30:00')
    .query(`INSERT INTO dbo.stocktake_orders (order_no, remark, created_by, created_at)
      OUTPUT INSERTED.id VALUES (@no, @remark, @by, @at)`);
  const stId = st.recordset[0].id;
  const stLines = [['SKU001', 60, 58, -2, '破损 2 瓶'], ['SKU006', 80, 80, 0, '']];
  for (const [sku, sys, act, diff, remark] of stLines) {
    const pid = productMap.get(sku);
    const prod = (await pool.request().input('id', sql.Int, pid).query('SELECT name, cost_price FROM dbo.products WHERE id=@id')).recordset[0];
    await pool.request().input('sid', sql.Int, stId).input('pid', sql.Int, pid)
      .input('name', sql.NVarChar(200), prod.name).input('sys', sql.Int, sys).input('act', sql.Int, act)
      .input('diff', sql.Int, diff).input('cost', sql.Decimal(18, 2), prod.cost_price)
      .input('remark', sql.NVarChar(300), remark)
      .query(`INSERT INTO dbo.stocktake_items (stocktake_id, product_id, product_name, system_stock, actual_stock, diff, unit_cost, remark)
        VALUES (@sid, @pid, @name, @sys, @act, @diff, @cost, @remark)`);
  }

  const logs = [
    ['admin', '采购入库', 'CG20261221-2', '家居收纳采购入库', '2026-12-21 10:00:00'],
    ['admin', '库存盘点', 'PD20261228001', '共 2 项，差异 1 项', '2026-12-28 17:30:00'],
    ['张经理', '创建订单', 'ORD202612230004', '含乳品、茶叶与数码配件', '2026-12-23 13:15:00']
  ];
  for (const [username, action, target, detail, at] of logs) {
    await pool.request().input('username', sql.NVarChar(50), username)
      .input('action', sql.NVarChar(60), action).input('target', sql.NVarChar(100), target)
      .input('detail', sql.NVarChar(500), detail).input('at', sql.NVarChar(30), at)
      .query(`INSERT INTO dbo.operation_logs (username, action, target, detail, created_at)
        VALUES (@username, @action, @target, @detail, @at)`);
  }
}

async function main() {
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
        await runBatch(masterPool, batch);
      }
    }
  } finally {
    await masterPool.close();
  }

  const pool = await new sql.ConnectionPool(config).connect();
  try {
    for (const batch of batches) {
      if (/CREATE DATABASE|USE \[/i.test(batch)) continue;
      await runBatch(pool, batch);
    }

    await ensureAdminPassword(pool);
    await seedDemoData(pool);
    console.log(`数据库初始化完成：库 ${dbName}，默认账号 admin / admin123，示例客户 customer01 / 123456`);
  } finally {
    await pool.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('数据库初始化失败：', err.message);
    process.exitCode = 1;
  });
}
