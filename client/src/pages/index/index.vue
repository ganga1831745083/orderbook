<template>
  <AdminShell current="/pages/index/index" title="概览">
    <view class="hello">你好，{{ user.display_name || '管理员' }}</view>

    <view class="stats">
      <view class="stat-card">
        <view class="stat-label">总收入</view>
        <view class="stat-value income">¥{{ fmt(summary.total_income) }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">总支出</view>
        <view class="stat-value expense">¥{{ fmt(summary.total_expense) }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">结余</view>
        <view class="stat-value">¥{{ fmt(summary.balance) }}</view>
      </view>
      <view class="stat-card">
        <view class="stat-label">订单毛利（按先进先出成本）</view>
        <view class="stat-value income">¥{{ fmt(summary.gross_profit) }}</view>
      </view>
    </view>

    <view class="charts">
      <view class="panel chart-card span-all">
        <view class="panel-title">近 {{ chartDays }} 天收支趋势
          <view class="legend-inline"><text class="dot income-dot"></text>收入 <text class="dot expense-dot" style="margin-left:10px"></text>支出</view>
        </view>
        <!-- #ifdef H5 -->
        <view class="chart-svg trend" v-html="trendSvg"></view>
        <!-- #endif -->
        <!-- #ifndef H5 -->
        <view class="chart-fallback">
          <text>近 {{ chartDays }} 天：收入 ¥{{ fmt(trendIncomeTotal) }}，支出 ¥{{ fmt(trendExpenseTotal) }}（图表仅网页端支持）</text>
        </view>
        <!-- #endif -->
      </view>

      <view class="panel chart-card">
        <view class="panel-title">订单状态分布</view>
        <view class="donut-wrap">
          <!-- #ifdef H5 -->
          <view class="donut-svg" v-html="statusDonut.svg"></view>
          <!-- #endif -->
          <view class="donut-legend">
            <view class="legend-item" v-for="it in statusDonut.legend" :key="it.label">
              <text class="dot" :style="'background:' + it.color"></text>
              <text class="legend-label">{{ it.label }}</text>
              <text class="legend-val">{{ it.count }} 单</text>
            </view>
          </view>
        </view>
      </view>

      <view class="panel chart-card">
        <view class="panel-title">分类销售额占比</view>
        <view class="donut-wrap">
          <!-- #ifdef H5 -->
          <view class="donut-svg" v-html="categoryDonut.svg"></view>
          <!-- #endif -->
          <view class="donut-legend">
            <view class="legend-item" v-for="it in categoryDonut.legend" :key="it.label">
              <text class="dot" :style="'background:' + it.color"></text>
              <text class="legend-label">{{ it.label }}</text>
              <text class="legend-val">{{ it.pct }}%</text>
            </view>
          </view>
        </view>
      </view>

      <view class="panel chart-card">
        <view class="panel-title">热销商品 Top 5（销售额）</view>
        <view v-if="topBars.length" class="bars">
          <view class="bar-row" v-for="(b, i) in topBars" :key="b.name" :title="b.qty + ' 件'">
            <text class="bar-rank">{{ i + 1 }}</text>
            <text class="bar-name">{{ b.name }}</text>
            <view class="bar-track"><view class="bar-fill" :style="'width:' + b.pct + '%'"></view></view>
            <text class="bar-val">¥{{ b.amount }}</text>
          </view>
        </view>
        <view v-else class="empty">暂无销售数据</view>
      </view>
    </view>

    <view class="panel backup">
      <view class="panel-title">数据库备份状态 <text class="link right-link" @click="loadBackup">刷新</text></view>
      <view v-if="backup.latest" class="backup-row">
        <text>最近备份：<b>{{ backup.latest.time }}</b>　文件：{{ backup.latest.name }}　大小：{{ (backup.latest.size_bytes / 1024 / 1024).toFixed(2) }} MB</text>
        <text class="backup-ok">正常 · 保留 {{ backup.retention_days }} 天 · 共 {{ backup.count }} 个备份</text>
      </view>
      <view v-else class="backup-warn">{{ backupError || '暂无备份文件，请确认 orderbook-backup 容器运行中且备份目录可写' }}</view>
    </view>

    <view class="panel" v-if="lowStock.length">
      <view class="panel-title">低库存预警（≤ 10）</view>
      <view class="warn" v-for="p in lowStock" :key="p.id">
        <text>{{ p.name }}</text>
        <text class="warn-num">剩余 {{ p.stock }} {{ p.unit }}</text>
        <text class="link" @click="go('/pages/products/products')">去入库 ›</text>
      </view>
    </view>

    <view class="panel">
      <view class="panel-title">最近订单 <text class="link right-link" @click="go('/pages/orders/orders')">查看全部 ›</text></view>
      <table class="table">
        <thead><tr><th>订单号</th><th>客户</th><th>来源</th><th>实付</th><th>使用积分</th><th>状态</th><th>时间</th></tr></thead>
        <tbody>
          <tr v-for="o in recentOrders" :key="o.id" @click="go('/pages/orders/orders')">
            <td class="mono">{{ o.order_no }}</td>
            <td>{{ o.customer_name || '—' }}</td>
            <td>{{ label(o.source) }}</td>
            <td class="money">¥{{ fmt(o.total_amount) }}</td>
            <td>{{ o.points_used || 0 }}</td>
            <td><text :class="['tag', o.status]">{{ statusText(o.status) }}</text></td>
            <td class="muted">{{ formatTime(o.created_at) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!recentOrders.length" class="empty">暂无订单</view>
    </view>
  </AdminShell>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../utils/request.js';
import AdminShell from '../../components/AdminShell.vue';

const user = ref({});
const summary = ref({ total_income: 0, total_expense: 0, balance: 0, order_count: 0, product_count: 0, gross_profit: 0 });
const recentOrders = ref([]);
const lowStock = ref([]);
const backup = ref({ latest: null, count: 0, retention_days: 7 });
const chartDays = 14;
const charts = ref({ daily: [], orders_by_status: [], top_products: [], category_sales: [] });
const PALETTE = ['#1677ff', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#14b8a6', '#f97316', '#64748b'];

function fmt(v) { return Number(v || 0).toFixed(2); }
function go(url) { uni.reLaunch({ url }); }
function statusText(s) { return s === 'completed' ? '已完成' : s === 'cancelled' ? '已取消' : '已确认'; }
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function label(s) { return ({ web: '网页', miniprogram: '小程序', wecom: '企业微信', text: '文字', image: '图片', voice: '语音' })[s] || s; }
function escXml(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function fmtAxis(v) { const n = Number(v || 0); return n >= 10000 ? (n / 10000).toFixed(1) + '万' : n.toFixed(0); }

const trendIncomeTotal = computed(() => (charts.value.daily || []).reduce((s, d) => s + Number(d.income || 0), 0).toFixed(2));
const trendExpenseTotal = computed(() => (charts.value.daily || []).reduce((s, d) => s + Number(d.expense || 0), 0).toFixed(2));

const trendSvg = computed(() => {
  const list = charts.value.daily || [];
  if (!list.length) return '<div style="text-align:center;color:#9ca3af;padding:40px 0">暂无收支数据</div>';
  const W = 920, H = 220, L = 48, R = 14, T = 12, B = 28;
  const plotW = W - L - R, plotH = H - T - B;
  const peak = Math.max(10, ...list.map((d) => Math.max(Number(d.income || 0), Number(d.expense || 0))));
  const step = Math.pow(10, Math.floor(Math.log10(peak)));
  const top = Math.ceil(peak / step) * step;
  const y = (v) => T + plotH - (Number(v) / top) * plotH;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">`;
  for (let i = 0; i <= 4; i++) {
    const val = (top * i) / 4;
    const yy = y(val);
    s += `<line x1="${L}" y1="${yy.toFixed(1)}" x2="${W - R}" y2="${yy.toFixed(1)}" stroke="#eef0f2" stroke-width="1"/>`;
    s += `<text x="${L - 6}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#9ca3af">${fmtAxis(val)}</text>`;
  }
  const slot = plotW / list.length;
  const bw = Math.min(12, Math.max(4, slot * 0.32));
  list.forEach((d, i) => {
    const cx = L + slot * (i + 0.5);
    const x1 = cx - bw - 1, x2 = cx + 1;
    for (const [val, x, color, name] of [[d.income, x1, '#16a34a', '收入'], [d.expense, x2, '#ef4444', '支出']]) {
      const yy = y(val), hh = Math.max(0, T + plotH - yy);
      if (hh > 0) {
        s += `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" rx="2" fill="${color}"><title>${escXml(d.day)} ${name} ¥${Number(val || 0).toFixed(2)}</title></rect>`;
      }
    }
    const showLabel = list.length <= 14 || i % Math.ceil(list.length / 10) === 0 || i === list.length - 1;
    if (showLabel) s += `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#9ca3af">${escXml(d.day)}</text>`;
  });
  s += '</svg>';
  return s;
});

function buildDonut(items, centerTop, centerSub) {
  const total = items.reduce((sum, it) => sum + Number(it.value || 0), 0);
  if (!total) return { svg: '<div style="text-align:center;color:#9ca3af;padding:34px 0">暂无数据</div>', legend: [] };
  const R = 58, C = 2 * Math.PI * R, cx = 80;
  let offset = 0;
  let svg = `<svg viewBox="0 0 160 160" width="150" height="150" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<circle cx="${cx}" cy="${cx}" r="${R}" fill="none" stroke="#f1f5f9" stroke-width="20"/>`;
  for (const it of items) {
    const v = Number(it.value || 0);
    if (v <= 0) continue;
    const len = (v / total) * C;
    const dash = Math.max(0, len - 1.5);
    svg += `<circle cx="${cx}" cy="${cx}" r="${R}" fill="none" stroke="${it.color}" stroke-width="20" stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cx})"><title>${escXml(it.label)} ${it.count !== undefined ? it.count + ' 单' : '¥' + v.toFixed(2)}</title></circle>`;
    offset += len;
  }
  svg += `<text x="${cx}" y="${cx - 2}" text-anchor="middle" font-size="18" font-weight="700" fill="#1f2329">${escXml(centerTop)}</text>`;
  svg += `<text x="${cx}" y="${cx + 16}" text-anchor="middle" font-size="11" fill="#8a8f99">${escXml(centerSub)}</text>`;
  svg += '</svg>';
  return { svg, legend: items };
}

const statusDonut = computed(() => {
  const rows = charts.value.orders_by_status || [];
  const map = Object.fromEntries(rows.map((r) => [r.status, r]));
  const items = [
    { label: '已完成', value: Number(map.completed ? map.completed.cnt : 0), count: Number(map.completed ? map.completed.cnt : 0), color: '#16a34a' },
    { label: '已确认', value: Number(map.confirmed ? map.confirmed.cnt : 0), count: Number(map.confirmed ? map.confirmed.cnt : 0), color: '#f59e0b' },
    { label: '已取消', value: Number(map.cancelled ? map.cancelled.cnt : 0), count: Number(map.cancelled ? map.cancelled.cnt : 0), color: '#9ca3af' }
  ].filter((x) => x.value > 0);
  const total = items.reduce((s, it) => s + it.value, 0);
  return buildDonut(items, String(total), '订单总数');
});

const categoryDonut = computed(() => {
  const rows = (charts.value.category_sales || []).filter((r) => Number(r.amount) > 0);
  const items = rows.slice(0, 6).map((r, i) => ({ label: r.category || '未分类', value: Number(r.amount), color: PALETTE[i % PALETTE.length] }));
  if (rows.length > 6) {
    items.push({ label: '其他', value: rows.slice(6).reduce((s, r) => s + Number(r.amount), 0), color: '#94a3b8' });
  }
  const total = items.reduce((s, it) => s + it.value, 0);
  items.forEach((it) => { it.pct = total ? Math.round((it.value / total) * 100) : 0; });
  return buildDonut(items, '¥' + fmtAxis(total), '销售额');
});

const topBars = computed(() => {
  const rows = charts.value.top_products || [];
  const max = Math.max(1, ...rows.map((r) => Number(r.amount || 0)));
  return rows.map((r) => ({
    name: r.product_name,
    qty: Number(r.qty || 0),
    amount: Number(r.amount || 0).toFixed(0),
    pct: Math.max(4, Math.round((Number(r.amount || 0) / max) * 100))
  }));
});

const backupError = ref('');
async function loadBackup() {
  try {
    backup.value = await request('/api/backup/status');
    backupError.value = backup.value && backup.value.ok === false ? '备份目录未挂载或无备份文件' : '';
  } catch (e) {
    backupError.value = '备份状态获取失败：' + (e.message || '未知错误');
  }
}
async function load() {
  try {
    let u = {};
    try { u = JSON.parse(uni.getStorageSync('user') || '{}') || {}; } catch {}
    user.value = u;
    const [s, o, p, c] = await Promise.all([
      request('/api/ledger/summary'),
      request('/api/orders?page=1&page_size=8'),
      request('/api/products?status=active'),
      request(`/api/ledger/dashboard?days=${chartDays}`)
    ]);
    summary.value = s.summary;
    recentOrders.value = o.items;
    lowStock.value = p.items.filter((x) => Number(x.stock) <= 10).sort((a, b) => a.stock - b.stock);
    charts.value = c;
    loadBackup();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.hello { font-size: 17px; font-weight: 700; margin-bottom: 16px; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 18px; }
.stat-card { background: #fff; border-radius: 10px; padding: 18px 20px; border: 1px solid #eef0f2; }
.stat-label { font-size: 13px; color: #6b7280; }
.stat-value { font-size: 24px; font-weight: 700; margin-top: 8px; }
.income { color: #16a34a; } .expense { color: #dc2626; }
.panel { background: #fff; border-radius: 10px; padding: 18px 20px; border: 1px solid #eef0f2; margin-bottom: 16px; }
.panel-title { font-size: 15px; font-weight: 700; margin-bottom: 12px; }
.charts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 18px; }
.chart-card { margin-bottom: 0; min-width: 0; }
.span-all { grid-column: 1 / -1; }
.legend-inline { float: right; font-size: 12px; font-weight: 400; color: #6b7280; display: flex; align-items: center; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; }
.income-dot { background: #16a34a; } .expense-dot { background: #ef4444; }
.chart-svg.trend { width: 100%; overflow: hidden; }
.chart-fallback { padding: 18px 4px; font-size: 13px; color: #4b5563; }
.donut-wrap { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.donut-svg { width: 150px; height: 150px; }
.donut-legend { width: 100%; margin-top: 6px; }
.legend-item { display: flex; align-items: center; gap: 6px; font-size: 12px; padding: 4px 6px; color: #4b5563; }
.legend-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.legend-val { font-weight: 600; color: #1f2329; }
.bars { display: flex; flex-direction: column; gap: 10px; }
.bar-row { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.bar-rank { width: 18px; height: 18px; line-height: 18px; text-align: center; background: #f0f5ff; color: #1677ff; border-radius: 4px; font-weight: 700; flex: 0 0 18px; }
.bar-name { width: 84px; flex: 0 0 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #4b5563; }
.bar-track { flex: 1; min-width: 20px; height: 10px; background: #f1f5f9; border-radius: 5px; overflow: hidden; }
.bar-fill { height: 100%; background: linear-gradient(90deg, #4096ff, #1677ff); border-radius: 5px; }
.bar-val { width: 54px; text-align: right; font-weight: 600; color: #1677ff; flex: 0 0 54px; }
.warn { display: flex; align-items: center; gap: 14px; padding: 8px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
.warn-num { color: #dc2626; font-weight: 600; }
.link { color: #1677ff; font-size: 12px; cursor: pointer; }
.right-link { float: right; font-weight: 400; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; cursor: pointer; }
.table tr:hover td { background: #f8fafc; }
.mono { font-family: monospace; }
.money { font-weight: 700; color: #1677ff; }
.muted { color: #8a8f99; }
.tag { font-size: 12px; } .tag.confirmed { color: #d97706; } .tag.completed { color: #16a34a; } .tag.cancelled { color: #dc2626; }
.backup-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
.backup-ok { color: #16a34a; font-size: 12px; }
.backup-warn { color: #dc2626; font-size: 13px; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
@media (max-width: 1100px) { .charts { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 820px) {
  .charts { grid-template-columns: 1fr; }
  .stats { grid-template-columns: repeat(2, 1fr); }
  .bar-name { width: 100px; flex-basis: 100px; }
}
</style>
