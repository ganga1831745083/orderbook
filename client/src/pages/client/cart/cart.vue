<template>
  <view class="page">
    <view class="bar">
      <view class="bar-title">购物车结算</view>
      <text v-if="cartCount" class="clear" @click="clear">清空购物车</text>
    </view>

    <view class="card tpl-card">
      <view class="card-title">常用采购清单</view>
      <view v-if="!templates.length" class="empty">暂无常用清单。选好商品后在下方「保存为常用清单」，下次一键填入</view>
      <view class="tpl-row" v-for="t in templates" :key="t.id">
        <view class="tpl-info">
          <view class="tpl-name">{{ t.name }}</view>
          <view class="tpl-meta">{{ t.kinds }} 种商品 · 共 {{ t.qty }} 件</view>
        </view>
        <view class="tpl-ops">
          <text class="tpl-btn fill" @click="fillTemplate(t)">填入购物车</text>
          <text class="tpl-btn del" @click="deleteTemplate(t)">删除</text>
        </view>
      </view>
      <view v-if="cartCount" class="tpl-new">
        <input v-model="tplName" class="input tpl-input" placeholder="清单名称，如：周一例行采购" />
        <button class="btn-small" :loading="savingTpl" @click="saveTemplate">保存为常用清单</button>
      </view>
    </view>

    <view v-if="!cartCount" class="empty-card">
      <view class="empty-icon">车</view>
      <view class="empty-text">购物车还是空的</view>
      <button class="btn-primary" @click="go('/pages/client/catalog/catalog')">去选商品</button>
    </view>

    <view v-else class="layout">
      <view class="main">
        <view class="card">
          <view class="card-title">商品明细（{{ cartQty }} 件）</view>
          <view class="line" v-for="l in lines" :key="l.product.id">
            <image v-if="l.product.image_url" :src="imgSrc(l.product.image_url)" class="l-img" mode="aspectFill" />
            <view v-else class="l-img ph">无图</view>
            <view class="l-info">
              <view class="l-name">{{ l.product.name }}</view>
              <view class="l-meta">{{ l.product.category || '未分类' }} · ¥{{ Number(l.product.price).toFixed(2) }} / {{ l.product.unit }}</view>
              <view v-if="l.quantity > Number(l.product.stock || 0)" class="l-warn">超出库存，仅剩 {{ l.product.stock }} {{ l.product.unit }}</view>
              <view v-else-if="Number(l.product.stock || 0) <= 5" class="l-low">库存紧张 · 仅剩 {{ l.product.stock }} {{ l.product.unit }}</view>
              <view class="l-stepper">
                <text class="s-btn" @click="changeQty(l.product, -1)">−</text>
                <text class="s-num">{{ l.quantity }}</text>
                <text class="s-btn plus" @click="changeQty(l.product, 1)">+</text>
              </view>
            </view>
            <view class="l-sub">¥{{ (Number(l.product.price) * l.quantity).toFixed(2) }}</view>
          </view>
        </view>

        <view class="card">
          <view class="card-title">订单信息</view>
          <input v-model="customerName" class="input" placeholder="客户名称（选填）" />
          <input v-model="remark" class="input" placeholder="备注（选填）" />
        </view>
      </view>

      <view class="checkout">
        <view class="card-title">结算</view>
        <view class="pts-row">
          <text>使用积分（100 分 = 1 元）</text>
          <input v-model.number="pointsInput" class="pts-input" type="number" placeholder="0" @input="onPointsInput" />
        </view>
        <view class="pts-hint">可用 {{ pointsAvailable }} 分，最多可用 {{ maxUsablePoints }} 分，抵扣 ¥{{ (pointsToUse / 100).toFixed(2) }}</view>
        <view v-if="stockIssues.length" class="stock-warn">
          <text class="sw-text">{{ stockIssues.length }} 项超出库存：{{ issueNames }}</text>
          <text class="sw-fix" @click="fixStockIssues">调整到可用库存</text>
        </view>
        <view class="sum-row"><text>商品原价</text><text>¥{{ originalTotal.toFixed(2) }}</text></view>
        <view class="sum-row disc" v-if="pointsToUse"><text>积分抵扣</text><text>−¥{{ (pointsToUse / 100).toFixed(2) }}</text></view>
        <view class="sum-row total"><text>实付金额</text><text>¥{{ payable.toFixed(2) }}</text></view>
        <view class="sum-row reward"><text>完成后可得积分</text><text>+{{ Math.floor(payable) }}</text></view>
        <button class="btn-submit" :disabled="submitting" :loading="submitting" @click="submit">提交订单</button>
        <view class="go-shop" @click="go('/pages/client/catalog/catalog')">继续选商品 ›</view>
      </view>
    </view>

    <view v-if="showDone" class="mask" @click="showDone = false">
      <view class="done" @click.stop>
        <view class="done-title">下单成功</view>
        <view class="done-no">订单号：{{ doneOrder.order_no }}</view>
        <view class="done-line" v-for="it in doneItems" :key="it.id">
          <text>{{ it.product_name }} × {{ it.quantity }}</text>
          <text>¥{{ Number(it.subtotal).toFixed(2) }}</text>
        </view>
        <view class="done-sum">实付 ¥{{ Number(doneOrder.total_amount).toFixed(2) }} · 占用积分 {{ Number(doneOrder.points_used || 0) }}</view>
        <view class="done-tip">订单完成后将扣减占用积分，并按实付金额 1:1 发放积分</view>
        <view class="done-btns">
          <button class="btn-plain" @click="exportOrder">导出 CSV</button>
          <button class="btn-plain" @click="printReceipt">打印订单</button>
        </view>
        <button class="btn-primary" @click="showDone = false; go('/pages/client/myorders/myorders')">查看我的订单</button>
      </view>
    </view>

    <view class="pad"></view>
    <AppTabBar current="/pages/client/cart/cart" />
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request, downloadCsv } from '../../../utils/request.js';
import { getApiBase } from '../../../utils/config.js';
import { loadCart, saveCart, cartLines, cartTotal } from '../../../utils/cart.js';
import { printOrder } from '../../../utils/print.js';
import AppTabBar from '../../../components/AppTabBar.vue';

const products = ref([]);
const cart = ref({});
const userId = ref(0);
const pointsAvailable = ref(0);
const customerName = ref('');
const remark = ref('');
const pointsInput = ref(0);
const submitting = ref(false);
const showDone = ref(false);
const doneOrder = ref({});
const doneItems = ref([]);
const templates = ref([]);
const tplName = ref('');
const savingTpl = ref(false);
function imgSrc(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return getApiBase() + (u.startsWith('/') ? u : '/' + u);
}

const lines = computed(() => cartLines(cart.value, products.value));
const cartCount = computed(() => lines.value.length);
const cartQty = computed(() => lines.value.reduce((s, l) => s + l.quantity, 0));
const originalTotal = computed(() => cartTotal(lines.value));
const stockIssues = computed(() => lines.value.filter((l) => l.quantity > Number(l.product.stock || 0)));
const issueNames = computed(() => stockIssues.value.map((l) => l.product.name).join('、'));
const maxUsablePoints = computed(() => Math.min(pointsAvailable.value, Math.floor(originalTotal.value) * 100));
const pointsToUse = computed(() => Math.max(0, Math.floor(Math.floor(Number(pointsInput.value) || 0) / 100) * 100));
const payable = computed(() => Math.round((originalTotal.value - pointsToUse.value / 100) * 100) / 100);

async function load() {
  try {
    const u = JSON.parse(uni.getStorageSync('user') || '{}');
    userId.value = u.id || 0;
    const [p, me] = await Promise.all([request('/api/products?status=active'), request('/api/auth/me')]);
    products.value = p.items;
    pointsAvailable.value = Number(me.user.points_available || 0);
    cart.value = loadCart(userId.value);
    customerName.value = uni.getStorageSync(`last_customer_${userId.value}`) || (u.display_name || '');
    loadTemplates();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function loadTemplates() {
  try { const r = await request('/api/profile/templates'); templates.value = r.items; } catch {}
}
async function saveTemplate() {
  if (!cartCount.value) return uni.showToast({ title: '购物车还是空的', icon: 'none' });
  const name = (tplName.value || '').trim();
  if (!name) return uni.showToast({ title: '请输入清单名称', icon: 'none' });
  const items = {};
  for (const l of lines.value) items[l.product.id] = l.quantity;
  savingTpl.value = true;
  try {
    await request('/api/profile/templates', { method: 'POST', data: { name, items } });
    tplName.value = '';
    uni.showToast({ title: '已保存常用清单', icon: 'success' });
    loadTemplates();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { savingTpl.value = false; }
}
function fillTemplate(t) {
  uni.showModal({
    title: '填入购物车',
    content: `将用「${t.name}」覆盖当前购物车，数量按当前库存自动调整`,
    success: (r) => {
      if (!r.confirm) return;
      const stockMap = new Map(products.value.map((p) => [Number(p.id), Number(p.stock || 0)]));
      const next = {};
      let skipped = 0;
      for (const [pid, qty] of Object.entries(t.items || {})) {
        const stock = stockMap.get(Number(pid)) ?? 0;
        if (stock <= 0) { skipped++; continue; }
        next[pid] = Math.min(Number(qty), stock);
      }
      cart.value = next;
      saveCart(userId.value, next);
      if (pointsInput.value > maxUsablePoints.value) pointsInput.value = maxUsablePoints.value;
      uni.showToast({ title: skipped ? `已填入（${skipped} 种无库存已跳过）` : '已填入购物车', icon: 'none' });
    }
  });
}
function deleteTemplate(t) {
  uni.showModal({
    title: '删除清单', content: `确定删除「${t.name}」吗？`,
    success: async (r) => {
      if (!r.confirm) return;
      try {
        await request(`/api/profile/templates/${t.id}`, { method: 'DELETE' });
        loadTemplates();
      } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}
function go(url) { uni.reLaunch({ url }); }
function onPointsInput() {
  const n = Number(pointsInput.value) || 0;
  if (n > maxUsablePoints.value) {
    pointsInput.value = maxUsablePoints.value;
    uni.showToast({ title: '积分不足或超过订单金额', icon: 'none' });
  }
}
function changeQty(p, delta) {
  const next = Math.max(0, (cart.value[p.id] || 0) + delta);
  if (next > p.stock && delta > 0) return uni.showToast({ title: '库存不足', icon: 'none' });
  cart.value = { ...cart.value, [p.id]: next };
  saveCart(userId.value, cart.value);
  if (pointsInput.value > maxUsablePoints.value) pointsInput.value = maxUsablePoints.value;
}
function clear() {
  cart.value = {};
  pointsInput.value = 0;
  saveCart(userId.value, cart.value);
}
function fixStockIssues() {
  const next = { ...cart.value };
  let fixed = 0;
  for (const l of stockIssues.value) {
    const stock = Number(l.product.stock || 0);
    if (stock <= 0) delete next[l.product.id];
    else next[l.product.id] = stock;
    fixed++;
  }
  cart.value = next;
  saveCart(userId.value, next);
  if (pointsInput.value > maxUsablePoints.value) pointsInput.value = maxUsablePoints.value;
  uni.showToast({ title: `已按可用库存调整 ${fixed} 项`, icon: 'none' });
}
async function submit() {
  if (!lines.value.length) return;
  if (stockIssues.value.length) {
    return uni.showToast({ title: `${stockIssues.value.length} 项超出库存，请调整后提交`, icon: 'none' });
  }
  if (pointsToUse.value > maxUsablePoints.value) return uni.showToast({ title: '可用积分不足', icon: 'none' });
  submitting.value = true;
  try {
    const items = lines.value.map((l) => ({
      product_id: l.product.id, product_name: l.product.name,
      unit_price: Number(l.product.price), quantity: l.quantity
    }));
    const res = await request('/api/orders', {
      method: 'POST',
      data: {
        customer_name: customerName.value, source: 'web', remark: remark.value,
        points_to_use: pointsToUse.value, items
      }
    });
    doneOrder.value = res.order;
    doneItems.value = res.items;
    pointsAvailable.value = res.points.available;
    if (customerName.value) uni.setStorageSync(`last_customer_${userId.value}`, customerName.value);
    clear();
    remark.value = '';
    showDone.value = true;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { submitting.value = false; }
}
function printReceipt() { printOrder(doneOrder.value, doneItems.value); }
async function exportOrder() {
  try { await downloadCsv('/api/orders/my/export.csv', '我的订单.csv'); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.page { padding: 14px 16px 0; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.bar-title { font-size: 18px; font-weight: 700; }
.clear { font-size: 12px; color: #dc2626; background: #fff1f0; padding: 5px 10px; border-radius: 6px; }
.empty-card { background: #fff; border-radius: 12px; padding: 60px 20px; text-align: center; border: 1px solid #eef0f2; }
.empty-icon { width: 64px; height: 64px; line-height: 64px; border-radius: 50%; background: #f0f5ff; color: #1677ff; font-size: 26px; font-weight: 700; margin: 0 auto 14px; }
.empty-text { color: #8a8f99; margin-bottom: 20px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 8px; height: 40px; line-height: 40px; font-size: 15px; }
.layout { display: flex; gap: 16px; align-items: flex-start; }
.main { flex: 1; min-width: 0; }
.card { background: #fff; border-radius: 12px; padding: 16px; margin-bottom: 12px; border: 1px solid #eef0f2; }
.card-title { font-size: 15px; font-weight: 700; margin-bottom: 12px; }
.line { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.l-img { width: 56px; height: 56px; border-radius: 8px; flex: 0 0 56px; background: #f5f6f8; }
.l-img.ph { display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 11px; }
.l-info { flex: 1; min-width: 0; }
.l-name { font-size: 14px; font-weight: 600; }
.l-meta { font-size: 12px; color: #8a8f99; margin-top: 4px; }
.l-warn { font-size: 11px; color: #dc2626; margin-top: 4px; font-weight: 600; }
.l-low { font-size: 11px; color: #d97706; margin-top: 4px; }
.stock-warn { display: flex; align-items: center; gap: 8px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; font-size: 12px; color: #dc2626; }
.sw-text { flex: 1; min-width: 0; }
.sw-fix { color: #1677ff; font-weight: 600; white-space: nowrap; cursor: pointer; }
.tpl-row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.tpl-info { flex: 1; min-width: 0; }
.tpl-name { font-size: 14px; font-weight: 600; }
.tpl-meta { font-size: 11px; color: #8a8f99; margin-top: 3px; }
.tpl-ops { display: flex; gap: 8px; white-space: nowrap; }
.tpl-btn { font-size: 12px; padding: 6px 10px; border-radius: 6px; cursor: pointer; }
.tpl-btn.fill { color: #1677ff; background: #f0f5ff; }
.tpl-btn.del { color: #dc2626; background: #fef2f2; }
.tpl-new { display: flex; gap: 8px; align-items: center; margin-top: 10px; }
.tpl-input { flex: 1; min-width: 0; margin-bottom: 0; }
.btn-small { background: #1677ff; color: #fff; border-radius: 7px; height: 38px; line-height: 38px; font-size: 13px; padding: 0 14px; flex: 0 0 auto; }
.l-stepper { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.s-btn { width: 26px; height: 26px; line-height: 24px; text-align: center; border: 1px solid #d9dde3; border-radius: 6px; font-size: 16px; }
.s-btn.plus { background: #1677ff; color: #fff; border-color: #1677ff; }
.s-num { min-width: 18px; text-align: center; font-weight: 600; }
.l-sub { font-weight: 700; color: #1677ff; min-width: 68px; text-align: right; }
.input { height: 38px; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 10px; margin-bottom: 10px; background: #fafbfc; font-size: 13px; }
.checkout { width: 330px; flex: 0 0 330px; background: #fff; border-radius: 12px; padding: 16px; border: 1px solid #eef0f2; position: sticky; top: 16px; }
.pts-row { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; color: #4b5563; }
.pts-input { width: 100px; height: 32px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 8px; text-align: right; }
.pts-hint { font-size: 11px; color: #8a8f99; margin: 6px 0 12px; }
.sum-row { display: flex; justify-content: space-between; font-size: 13px; padding: 3px 0; }
.sum-row.disc { color: #16a34a; }
.sum-row.total { font-size: 17px; font-weight: 700; color: #1677ff; margin-top: 6px; }
.sum-row.reward { font-size: 12px; color: #8a8f99; }
.btn-submit { margin-top: 14px; background: #1677ff; color: #fff; border-radius: 8px; height: 42px; line-height: 42px; font-size: 15px; }
.go-shop { text-align: center; color: #1677ff; font-size: 12px; margin-top: 12px; }
.mask { position: fixed; inset: 0; background: rgba(0,0,0,.45); display: flex; align-items: center; justify-content: center; z-index: 100; }
.done { width: 420px; max-width: 92vw; max-height: 86vh; overflow-y: auto; background: #fff; border-radius: 12px; padding: 22px; }
.done-title { font-size: 18px; font-weight: 700; text-align: center; color: #16a34a; }
.done-no { font-size: 13px; color: #6b7280; margin: 10px 0; }
.done-line { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; }
.done-sum { font-size: 16px; font-weight: 700; margin-top: 10px; border-top: 1px solid #eef0f2; padding-top: 10px; }
.done-tip { font-size: 11px; color: #8a8f99; margin: 8px 0 14px; }
.done-btns { display: flex; gap: 10px; margin-bottom: 10px; }
.btn-plain { flex: 1; background: #f0f5ff; color: #1677ff; border-radius: 8px; font-size: 13px; height: 38px; line-height: 38px; }
.pad { height: calc(112rpx + env(safe-area-inset-bottom) + 16px); }
@media (max-width: 820px) {
  .page { padding: 12px 12px 0; }
  .layout { display: block; }
  .main, .checkout { width: 100%; box-sizing: border-box; }
  .checkout { position: static; margin-top: 2px; }
  .card { padding: 14px; }
  .line { gap: 10px; }
  .l-img { width: 48px; height: 48px; flex: 0 0 48px; }
  .l-sub { min-width: 60px; font-size: 13px; }
}
</style>
