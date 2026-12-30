<template>
  <AdminShell current="/pages/ledger/ledger" title="记账报表">
    <view class="stats">
      <view class="stat-card"><view class="label">总收入</view><view class="val income">¥{{ fmt(summary.total_income) }}</view></view>
      <view class="stat-card"><view class="label">总支出</view><view class="val expense">¥{{ fmt(summary.total_expense) }}</view></view>
      <view class="stat-card"><view class="label">结余</view><view class="val">¥{{ fmt(summary.balance) }}</view></view>
      <view class="stat-card"><view class="label">订单毛利（FIFO 成本）</view><view class="val income">¥{{ fmt(summary.gross_profit) }}</view></view>
    </view>

    <view class="panel">
      <view class="panel-title">按注册账号汇总</view>
      <table class="table">
        <thead><tr><th>账号</th><th>姓名</th><th>订单数</th><th>已确认金额</th><th>已完成金额</th><th>合计</th></tr></thead>
        <tbody>
          <tr v-for="a in byAccount" :key="a.user_id">
            <td>@{{ a.username }}</td>
            <td>{{ a.display_name }}</td>
            <td>{{ a.order_count }}</td>
            <td>¥{{ fmt(a.confirmed_amount) }}</td>
            <td class="income">¥{{ fmt(a.completed_amount) }}</td>
            <td class="bold">¥{{ fmt(a.total_amount) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!byAccount.length" class="empty">暂无数据</view>
    </view>

    <view class="panel">
      <view class="panel-title">按客户名汇总</view>
      <table class="table">
        <thead><tr><th>客户名称</th><th>订单数</th><th>消费金额</th></tr></thead>
        <tbody>
          <tr v-for="c in byCustomer" :key="c.customer_name">
            <td>{{ c.customer_name }}</td>
            <td>{{ c.order_count }}</td>
            <td class="bold">¥{{ fmt(c.total_amount) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!byCustomer.length" class="empty">暂无数据</view>
    </view>

    <view class="panel">
      <view class="panel-title">毛利报表导出</view>
      <view class="date-bar">
        <text class="label">日期区间</text>
        <input v-model="dateFrom" class="date-input" type="text" placeholder="开始 YYYY-MM-DD" />
        <text>至</text>
        <input v-model="dateTo" class="date-input" type="text" placeholder="结束 YYYY-MM-DD" />
        <button class="btn-primary" size="mini" @click="exportProfit">导出毛利 CSV</button>
      </view>
    </view>

    <view class="panel">
      <view class="panel-title">按商品毛利（先进先出成本）</view>
      <table class="table">
        <thead><tr><th>商品</th><th>销量</th><th>销售额</th><th>成本</th><th>毛利</th></tr></thead>
        <tbody>
          <tr v-for="p in profit.by_product" :key="p.product_name">
            <td class="bold">{{ p.product_name }}</td>
            <td>{{ Number(p.total_qty).toFixed(2) }}</td>
            <td>¥{{ fmt(p.revenue) }}</td>
            <td>¥{{ fmt(p.cost) }}</td>
            <td :class="p.profit >= 0 ? 'income' : 'expense'">¥{{ fmt(p.profit) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!profit.by_product.length" class="empty">暂无数据</view>
    </view>

    <view class="panel">
      <view class="panel-title">按客户毛利（先进先出成本）</view>
      <table class="table">
        <thead><tr><th>客户</th><th>订单数</th><th>销售额</th><th>成本</th><th>毛利</th></tr></thead>
        <tbody>
          <tr v-for="c in profit.by_customer" :key="c.customer_name">
            <td class="bold">{{ c.customer_name || '未填写' }}</td>
            <td>{{ c.order_count }}</td>
            <td>¥{{ fmt(c.revenue) }}</td>
            <td>¥{{ fmt(c.cost) }}</td>
            <td :class="c.profit >= 0 ? 'income' : 'expense'">¥{{ fmt(c.profit) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!profit.by_customer.length" class="empty">暂无数据</view>
    </view>

    <view class="toolbar">
      <view class="filters">
        <text v-for="f in filters" :key="f.value" :class="['filter', direction === f.value ? 'active' : '']" @click="setDirection(f.value)">{{ f.label }}</text>
      </view>
      <view class="ops">
        <text class="export" @click="exportCsv">导出 CSV</text>
        <button class="btn-primary" size="mini" @click="showForm = true">+ 记一笔</button>
      </view>
    </view>

    <view class="panel">
      <view class="panel-title">流水明细</view>
      <table class="table">
        <thead><tr><th>时间</th><th>方向</th><th>金额</th><th>分类</th><th>说明</th><th>订单号</th><th>操作人</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="e in items" :key="e.id">
            <td class="muted">{{ formatTime(e.created_at) }}</td>
            <td :class="e.direction === 'income' ? 'income' : 'expense'">{{ e.direction === 'income' ? '收入' : '支出' }}</td>
            <td :class="e.direction === 'income' ? 'income' : 'expense'">{{ e.direction === 'income' ? '+' : '−' }}¥{{ fmt(e.amount) }}</td>
            <td>{{ e.category || '—' }}</td>
            <td>{{ e.description || '—' }}</td>
            <td class="mono">{{ e.order_no || '—' }}</td>
            <td>{{ e.creator_name || '—' }}</td>
            <td><text v-if="!e.order_id" class="op red" @click="remove(e)">删除</text></td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无流水</view>
    </view>

    <AdminModal :show="showForm" title="记一笔" @close="showForm = false">
      <view class="dir-row">
        <text :class="['dir', form.direction === 'expense' ? 'active-exp' : '']" @click="form.direction = 'expense'">支出</text>
        <text :class="['dir', form.direction === 'income' ? 'active-inc' : '']" @click="form.direction = 'income'">收入</text>
      </view>
      <input v-model.number="form.amount" class="input" type="digit" placeholder="金额" />
      <input v-model="form.category" class="input" placeholder="分类（如 采购、运费）" />
      <input v-model="form.description" class="input" placeholder="说明" />
      <template #footer>
        <button class="btn-ghost" size="mini" @click="showForm = false">取消</button>
        <button class="btn-primary" size="mini" :loading="saving" @click="save">保存</button>
      </template>
    </AdminModal>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request, downloadCsv } from '../../utils/request.js';
import AdminShell from '../../components/AdminShell.vue';
import AdminModal from '../../components/AdminModal.vue';

const summary = ref({ total_income: 0, total_expense: 0, balance: 0 });
const byAccount = ref([]);
const byCustomer = ref([]);
const profit = ref({ by_product: [], by_customer: [] });
const dateFrom = ref('');
const dateTo = ref('');
const items = ref([]);
const direction = ref('');
const showForm = ref(false);
const saving = ref(false);
const form = reactive({ direction: 'expense', amount: '', category: '', description: '' });
const filters = [
  { label: '全部', value: '' },
  { label: '收入', value: 'income' },
  { label: '支出', value: 'expense' }
];

function fmt(v) { return Number(v || 0).toFixed(2); }
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function setDirection(v) { direction.value = v; load(); }

async function load() {
  try {
    const [s, l, b, pf] = await Promise.all([
      request('/api/ledger/summary'),
      request(`/api/ledger?direction=${direction.value}&page_size=100`),
      request('/api/ledger/by-user'),
      request('/api/ledger/profit')
    ]);
    summary.value = s.summary;
    items.value = l.items;
    byAccount.value = b.by_account;
    byCustomer.value = b.by_customer;
    profit.value = pf;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function save() {
  if (!(Number(form.amount) > 0)) return uni.showToast({ title: '请输入正确金额', icon: 'none' });
  saving.value = true;
  try {
    await request('/api/ledger', { method: 'POST', data: { ...form } });
    showForm.value = false;
    Object.assign(form, { direction: 'expense', amount: '', category: '', description: '' });
    uni.showToast({ title: '已记录', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
function remove(e) {
  uni.showModal({
    title: '删除流水', content: '确定删除这条手动记录吗？',
    success: async (r) => {
      if (!r.confirm) return;
      try { await request(`/api/ledger/${e.id}`, { method: 'DELETE' }); load(); }
      catch (err) { uni.showToast({ title: err.message, icon: 'none' }); }
    }
  });
}
async function exportCsv() {
  try { await downloadCsv(`/api/ledger/export.csv?direction=${encodeURIComponent(direction.value)}`, '记账流水.csv'); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function exportProfit() {
  try {
    const q = `?from=${encodeURIComponent(dateFrom.value)}&to=${encodeURIComponent(dateTo.value)}`;
    await downloadCsv('/api/ledger/profit.csv' + q, '毛利报表.csv');
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

onMounted(load);
onShow(load);
</script>

<style scoped>
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 16px; }
.stat-card { background: #fff; border: 1px solid #eef0f2; border-radius: 10px; padding: 18px 20px; }
.label { font-size: 13px; color: #6b7280; }
.val { font-size: 24px; font-weight: 700; margin-top: 8px; }
.income { color: #16a34a; } .expense { color: #dc2626; }
.panel { background: #fff; border: 1px solid #eef0f2; border-radius: 10px; padding: 16px 20px; margin-bottom: 16px; }
.panel-title { font-size: 15px; font-weight: 700; margin-bottom: 12px; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 700; }
.muted { color: #8a8f99; } .mono { font-family: monospace; }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.filters, .ops { display: flex; gap: 10px; align-items: center; }
.filter { padding: 7px 14px; background: #fff; border: 1px solid #e8eaed; border-radius: 6px; font-size: 13px; color: #6b7280; cursor: pointer; }
.filter.active { background: #1677ff; color: #fff; border-color: #1677ff; }
.export { color: #1677ff; font-size: 13px; background: #f0f5ff; padding: 8px 14px; border-radius: 6px; cursor: pointer; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 6px; }
.btn-ghost { background: #f3f4f6; color: #4b5563; border-radius: 6px; }
.dir-row { display: flex; gap: 10px; margin-bottom: 14px; }
.dir { flex: 1; text-align: center; padding: 10px; border: 1px solid #e8eaed; border-radius: 7px; font-size: 13px; cursor: pointer; }
.active-exp { background: #fff1f0; color: #dc2626; border-color: #fecaca; }
.active-inc { background: #f0fdf4; color: #16a34a; border-color: #bbf7d0; }
.input { height: 38px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; margin-bottom: 10px; background: #fafbfc; font-size: 13px; }
.op { font-size: 12px; cursor: pointer; } .op.red { color: #dc2626; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
.date-bar { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.label { color: #6b7280; }
.date-input { height: 34px; width: 160px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; background: #fafbfc; font-size: 13px; }
</style>
