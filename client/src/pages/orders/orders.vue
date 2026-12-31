<template>
  <AdminShell current="/pages/orders/orders" title="订单管理">
    <view class="toolbar">
      <view class="filters">
        <text v-for="f in filters" :key="f.value" :class="['filter', status === f.value ? 'active' : '']" @click="setStatus(f.value)">{{ f.label }}</text>
      </view>
      <input v-model="keyword" class="search" placeholder="搜索订单号/客户" @input="load" />
      <text class="export" @click="exportCsv">导出 CSV</text>
      <text class="export" @click="exportDetail">导出明细</text>
      <text class="export" @click="openStatement">客户对账单</text>
    </view>

    <view class="panel">
      <table class="table">
        <thead>
          <tr><th>订单号</th><th>客户</th><th>下单人</th><th>来源</th><th>原价</th><th>使用积分</th><th>实付</th><th>获得积分</th><th>状态</th><th>时间</th><th style="width:180px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="o in items" :key="o.id">
            <td class="mono">{{ o.order_no }}</td>
            <td>{{ o.customer_name || '—' }}</td>
            <td>{{ o.creator_name || '—' }}</td>
            <td>{{ label(o.source) }}</td>
            <td>¥{{ fmt(o.original_amount) }}</td>
            <td>{{ o.points_used || 0 }}</td>
            <td class="money">¥{{ fmt(o.total_amount) }}</td>
            <td>{{ o.points_reward || 0 }}</td>
            <td><text :class="['tag', o.status]">{{ statusText(o.status) }}</text></td>
            <td class="muted">{{ formatTime(o.created_at) }}</td>
            <td>
              <view class="ops">
                <text class="op" @click="view(o)">详情</text>
                <text class="op" @click="printOne(o)">打印</text>
                <text class="op green" v-if="o.status === 'confirmed'" @click="complete(o)">标记已完成</text>
                <text class="op red" v-if="o.status === 'confirmed'" @click="cancel(o)">取消</text>
              </view>
            </td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无订单记录</view>
    </view>

    <AdminModal :show="!!current" :title="`订单详情 · ${current?.order?.order_no || ''}`" @close="current = null">
      <view v-if="current">
        <view class="meta">
          客户：{{ current.order.customer_name || '—' }}　下单人：{{ current.order.creator_name || '—' }}<br>
          状态：{{ statusText(current.order.status) }}　下单时间：{{ formatTime(current.order.created_at) }}<br>
          备注：{{ current.order.remark || '—' }}
        </view>
        <table class="table">
          <thead><tr><th>商品</th><th>单价</th><th>数量</th><th>小计</th></tr></thead>
          <tbody>
            <tr v-for="it in current.items" :key="it.id">
              <td>{{ it.product_name }}</td><td>¥{{ fmt(it.unit_price) }}</td>
              <td>{{ it.quantity }}</td><td>¥{{ fmt(it.subtotal) }}</td>
            </tr>
          </tbody>
        </table>
        <view class="sum">
          原价 ¥{{ fmt(current.order.original_amount) }} · 使用积分 {{ current.order.points_used || 0 }}
          （抵扣 ¥{{ fmt(current.order.points_discount) }}） · <b>实付 ¥{{ fmt(current.order.total_amount) }}</b>
          · 获得积分 {{ current.order.points_reward || 0 }}
        </view>
        <view class="modal-ops">
          <button class="btn-plain" size="mini" @click="printOrder(current.order, current.items)">打印订单</button>
          <button class="btn-primary" size="mini" v-if="current.order.status === 'confirmed'" @click="complete(current.order)">标记已完成</button>
        </view>
      </view>
    </AdminModal>

    <AdminModal :show="showStatement" title="客户月度对账单" @close="showStatement = false">
      <view class="st-form">
        <view class="st-label">客户名称</view>
        <picker mode="selector" :range="customerNames" @change="onCustomerPick">
          <view :class="['st-picker', stCustomer ? '' : 'ph']">{{ stCustomer || '点击选择已有客户' }}</view>
        </picker>
        <view class="st-label">月份（格式 YYYY-MM）</view>
        <input v-model="stMonth" class="st-input" placeholder="如 2026-12" />
        <button class="btn-primary" size="mini" @click="exportStatement">导出对账单 CSV</button>
        <view class="st-tip">导出该客户当月全部未取消订单的汇总与商品明细，含合计行，可直接发给客户核对</view>
      </view>
    </AdminModal>
  </AdminShell>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request, downloadCsv } from '../../utils/request.js';
import { printOrder } from '../../utils/print.js';
import AdminShell from '../../components/AdminShell.vue';
import AdminModal from '../../components/AdminModal.vue';

const status = ref('');
const keyword = ref('');
const items = ref([]);
const current = ref(null);
const filters = [
  { label: '全部', value: '' },
  { label: '已确认', value: 'confirmed' },
  { label: '已完成', value: 'completed' },
  { label: '已取消', value: 'cancelled' }
];

function fmt(v) { return Number(v || 0).toFixed(2); }
function statusText(s) { return s === 'completed' ? '已完成' : s === 'cancelled' ? '已取消' : '已确认'; }
function label(s) { return ({ web: '网页', miniprogram: '小程序', wecom: '企业微信', text: '文字', image: '图片', voice: '语音' })[s] || s; }
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function setStatus(v) { status.value = v; load(); }

async function load() {
  try {
    const res = await request(`/api/orders?status=${status.value}&keyword=${encodeURIComponent(keyword.value)}&page_size=100`);
    items.value = res.items;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function view(o) {
  try { current.value = await request(`/api/orders/${o.id}`); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function printOne(o) {
  try {
    const d = await request(`/api/orders/${o.id}`);
    printOrder(d.order, d.items);
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function exportCsv() {
  try { await downloadCsv(`/api/orders/export.csv?status=${encodeURIComponent(status.value)}&keyword=${encodeURIComponent(keyword.value)}`, '订单记录.csv'); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function exportDetail() {
  try { await downloadCsv(`/api/orders/export-detail.csv?status=${encodeURIComponent(status.value)}&keyword=${encodeURIComponent(keyword.value)}`, '订单明细.csv'); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
const showStatement = ref(false);
const customerNames = ref([]);
const stCustomer = ref('');
const stMonth = ref('');
function openStatement() {
  const d = new Date();
  stMonth.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  stCustomer.value = '';
  if (!customerNames.value.length) {
    request('/api/orders/customers').then((r) => { customerNames.value = r.items; }).catch(() => {});
  }
  showStatement.value = true;
}
function onCustomerPick(e) {
  stCustomer.value = customerNames.value[Number(e.detail.value)] || '';
}
async function exportStatement() {
  if (!stCustomer.value) return uni.showToast({ title: '请选择客户', icon: 'none' });
  if (!/^\d{4}-\d{2}$/.test(stMonth.value || '')) return uni.showToast({ title: '月份格式应为 YYYY-MM', icon: 'none' });
  try {
    await downloadCsv(`/api/orders/statement.csv?customer=${encodeURIComponent(stCustomer.value)}&month=${encodeURIComponent(stMonth.value)}`, '客户对账单.csv');
    showStatement.value = false;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
function complete(o) {
  uni.showModal({
    title: '标记订单完成',
    content: `完成后将扣减占用的 ${o.points_used || 0} 积分，并按实付 ¥${fmt(o.total_amount)} 发放 ${Math.floor(Number(o.total_amount))} 积分。完成后不可取消，确认吗？`,
    success: async (r) => {
      if (!r.confirm) return;
      try {
        const res = await request(`/api/orders/${o.id}/complete`, { method: 'POST' });
        current.value = null;
        uni.showToast({ title: `已完成，发放 ${res.points.reward} 积分`, icon: 'success' });
        load();
      } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}
function cancel(o) {
  uni.showModal({
    title: '取消订单',
    content: '取消后冲销收入流水、退回库存，并释放占用的积分，确认吗？',
    success: async (r) => {
      if (!r.confirm) return;
      try {
        await request(`/api/orders/${o.id}/cancel`, { method: 'POST' });
        current.value = null;
        uni.showToast({ title: '已取消', icon: 'success' });
        load();
      } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}

onMounted(load);
onShow(load);
</script>

<style scoped>
.toolbar { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; }
.filters { display: flex; gap: 6px; }
.filter { padding: 7px 14px; background: #fff; border: 1px solid #e8eaed; border-radius: 6px; font-size: 13px; color: #6b7280; cursor: pointer; }
.filter.active { background: #1677ff; color: #fff; border-color: #1677ff; }
.search { flex: 1; max-width: 280px; height: 36px; background: #fff; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 12px; }
.export { color: #1677ff; font-size: 13px; background: #f0f5ff; padding: 8px 14px; border-radius: 6px; cursor: pointer; }
.st-form { padding: 4px 2px; }
.st-label { font-size: 12px; color: #6b7280; margin: 10px 0 6px; }
.st-picker { height: 38px; line-height: 38px; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 10px; background: #fafbfc; font-size: 14px; cursor: pointer; }
.st-picker.ph { color: #9ca3af; }
.st-input { height: 38px; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 10px; background: #fafbfc; font-size: 14px; margin-bottom: 12px; }
.st-tip { font-size: 11px; color: #9ca3af; margin-top: 10px; }
.panel { background: #fff; border-radius: 10px; padding: 16px 20px; border: 1px solid #eef0f2; overflow-x: auto; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; white-space: nowrap; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.mono { font-family: monospace; }
.money { font-weight: 700; color: #1677ff; }
.muted { color: #8a8f99; }
.tag { font-size: 12px; } .tag.confirmed { color: #d97706; } .tag.completed { color: #16a34a; } .tag.cancelled { color: #dc2626; }
.ops { display: flex; gap: 10px; flex-wrap: wrap; }
.op { color: #1677ff; font-size: 12px; cursor: pointer; }
.op.green { color: #16a34a; font-weight: 600; } .op.red { color: #dc2626; }
.meta { font-size: 13px; color: #6b7280; line-height: 2; margin-bottom: 14px; }
.sum { font-size: 13px; margin-top: 14px; }
.modal-ops { display: flex; gap: 10px; justify-content: flex-end; margin-top: 16px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 6px; }
.btn-plain { background: #f0f5ff; color: #1677ff; border-radius: 6px; }
.empty { text-align: center; color: #9ca3af; padding: 28px 0; }
</style>
