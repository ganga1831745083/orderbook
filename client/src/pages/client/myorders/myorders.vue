<template>
  <view class="page">
    <view class="bar">
      <view class="bar-title">我的订单</view>
      <text class="export" @click="exportAll">导出 CSV</text>
    </view>
    <view class="card" v-for="o in items" :key="o.id" @click="toggle(o)">
      <view class="row-between">
        <view>
          <view class="order-no">{{ o.order_no }}</view>
          <view class="meta">{{ o.item_count }} 项 · {{ formatTime(o.created_at) }}</view>
        </view>
        <view class="right">
          <view class="amount">¥{{ Number(o.total_amount).toFixed(2) }}</view>
          <text :class="['tag', o.status]">{{ statusText(o.status) }}</text>
        </view>
      </view>
      <view class="pts-meta">
        <text v-if="o.points_used">占用/扣减积分 {{ o.points_used }}</text>
        <text v-if="o.points_reward">获得积分 +{{ o.points_reward }}</text>
      </view>
      <view v-if="detail[o.id]" class="detail" @click.stop>
        <view class="d-line" v-for="it in detail[o.id].items" :key="it.id">
          <text>{{ it.product_name }} × {{ it.quantity }}</text>
          <text>¥{{ Number(it.subtotal).toFixed(2) }}</text>
        </view>
        <view class="d-sum" v-if="detail[o.id].order.points_used">
          原价 ¥{{ Number(detail[o.id].order.original_amount || 0).toFixed(2) }} · 积分抵扣 ¥{{ Number(detail[o.id].order.points_discount || 0).toFixed(2) }}
        </view>
        <view v-if="detail[o.id].order.remark" class="d-remark">备注：{{ detail[o.id].order.remark }}</view>
        <view class="d-actions">
          <button class="btn-sm" size="mini" @click="printOne(o)">打印订单</button>
          <button class="btn-sm" size="mini" @click="reorder(o)">再来一单</button>
          <button v-if="o.status === 'confirmed'" class="btn-cancel" size="mini" @click="cancel(o)">取消订单</button>
        </view>
      </view>
    </view>
    <view v-if="!items.length" class="empty">还没有订单，去下单吧</view>
    <view class="pad"></view>
    <AppTabBar current="/pages/client/myorders/myorders" />
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request, downloadCsv } from '../../../utils/request.js';
import { loadCart, saveCart } from '../../../utils/cart.js';
import { printOrder } from '../../../utils/print.js';
import AppTabBar from '../../../components/AppTabBar.vue';

const items = ref([]);
const detail = reactive({});
const statusText = (s) => (s === 'completed' ? '已完成' : s === 'cancelled' ? '已取消' : '已确认');
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }

async function load() {
  try {
    const res = await request('/api/orders?page_size=100');
    items.value = res.items;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

async function toggle(o) {
  if (detail[o.id]) { delete detail[o.id]; return; }
  try { detail[o.id] = await request(`/api/orders/${o.id}`); } catch {}
}

async function printOne(o) {
  try {
    const d = detail[o.id] || await request(`/api/orders/${o.id}`);
    detail[o.id] = d;
    printOrder(d.order, d.items);
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

async function exportAll() {
  try { await downloadCsv('/api/orders/my/export.csv', '我的订单.csv'); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

async function reorder(o) {
  try {
    const d = detail[o.id] || await request(`/api/orders/${o.id}`);
    const uid = JSON.parse(uni.getStorageSync('user') || '{}').id || 0;
    const products = await request('/api/products?status=active');
    const pmap = new Map(products.items.map((p) => [Number(p.id), p]));
    const cart = loadCart(uid);
    for (const it of d.items) {
      if (!it.product_id || !pmap.has(Number(it.product_id))) continue;
      const p = pmap.get(Number(it.product_id));
      cart[p.id] = Math.min(p.stock, (cart[p.id] || 0) + Math.round(Number(it.quantity)));
    }
    saveCart(uid, cart);
    uni.showToast({ title: '已加入购物车', icon: 'success' });
    setTimeout(() => uni.reLaunch({ url: '/pages/client/catalog/catalog' }), 600);
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

function cancel(o) {
  uni.showModal({
    title: '取消订单',
    content: '确定取消这笔订单吗？占用的积分将释放回可用积分',
    success: async (r) => {
      if (!r.confirm) return;
      try {
        await request(`/api/orders/${o.id}/cancel`, { method: 'POST' });
        delete detail[o.id];
        uni.showToast({ title: '已取消', icon: 'success' });
        load();
      } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}

onShow(load);
</script>

<style scoped>
.page { padding: 12px 14px 0; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.bar-title { font-size: 17px; font-weight: 700; }
.export { color: #1677ff; font-size: 13px; background: #f0f5ff; padding: 6px 12px; border-radius: 6px; }
.card { background: #fff; border-radius: 12px; padding: 14px; margin-bottom: 10px; border: 1px solid #eef0f2; }
.row-between { display: flex; justify-content: space-between; }
.order-no { font-weight: 600; font-size: 14px; }
.meta { font-size: 12px; color: #8a8f99; margin-top: 6px; }
.right { text-align: right; }
.amount { font-weight: 700; color: #1677ff; }
.tag { font-size: 12px; margin-top: 4px; display: inline-block; }
.tag.confirmed { color: #d97706; } .tag.completed { color: #16a34a; } .tag.cancelled { color: #dc2626; }
.pts-meta { display: flex; gap: 12px; font-size: 11px; color: #8a8f99; margin-top: 8px; }
.detail { border-top: 1px solid #eef0f2; margin-top: 12px; padding-top: 10px; }
.d-line { display: flex; justify-content: space-between; font-size: 13px; padding: 3px 0; }
.d-sum { font-size: 12px; color: #8a8f99; margin-top: 6px; }
.d-remark { font-size: 12px; color: #8a8f99; margin-top: 6px; }
.d-actions { display: flex; gap: 8px; margin-top: 10px; }
.btn-sm { background: #f0f5ff; color: #1677ff; border-radius: 6px; font-size: 12px; margin: 0; }
.btn-cancel { background: #fff1f0; color: #dc2626; border: 1px solid #fecaca; font-size: 12px; }
.empty { text-align: center; color: #8a8f99; padding: 40px 0; }
.pad { height: 130rpx; }
</style>
