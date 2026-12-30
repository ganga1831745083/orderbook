<template>
  <view class="page">
    <view class="tabs">
      <view :class="['tab', mode === 'selection' ? 'active' : '']" @click="mode = 'selection'">选品下单</view>
      <view :class="['tab', mode === 'smart' ? 'active' : '']" @click="mode = 'smart'">文字 / 图片 / 语音</view>
    </view>

    <view v-if="mode === 'selection'">
      <input v-model="keyword" class="search" placeholder="搜索商品名称或编号" @input="loadProducts" />
      <view class="card product" v-for="p in products" :key="p.id">
        <view class="p-main">
          <view class="p-name">{{ p.name }}</view>
          <view class="p-meta">{{ p.category || '未分类' }} · 库存 {{ p.stock }} {{ p.unit }}</view>
        </view>
        <view class="p-right">
          <view class="p-price">¥{{ Number(p.price).toFixed(2) }}</view>
          <view class="stepper">
            <text class="step-btn" @click="changeQty(p, -1)">−</text>
            <text class="step-num">{{ cart[p.id] || 0 }}</text>
            <text class="step-btn" @click="changeQty(p, 1)">+</text>
          </view>
        </view>
      </view>
      <view v-if="!products.length" class="empty">没有可用商品，请先在「商品」页维护</view>
    </view>

    <view v-else>
      <view class="card">
        <view class="label">下单内容（文字描述）</view>
        <textarea v-model="inputText" class="textarea" placeholder="例如：张三要 2 瓶矿泉水、1 杯咖啡" />
        <view class="btn-row">
          <button class="btn-primary" size="mini" :loading="parsing" @click="parseText">AI 解析文字</button>
          <button class="btn-outline" size="mini" @click="chooseImage">上传图片下单</button>
          <!-- #ifndef H5 -->
          <button class="btn-outline" size="mini" @click="toggleRecord">{{ recording ? '停止录音' : '语音下单' }}</button>
          <!-- #endif -->
        </view>
        <view class="hint">图片/语音需配置 AI_API_KEY，未配置时可直接选品下单</view>
      </view>

      <view v-if="parsedItems.length" class="card">
        <view class="label">识别结果（可修改后加入订单）</view>
        <input v-model="parsedCustomer" class="input" placeholder="客户名（可选）" />
        <view class="parsed-row" v-for="(it, idx) in parsedItems" :key="idx">
          <input v-model="it.name" class="input name-in" placeholder="商品名称" />
          <input v-model.number="it.quantity" class="input qty-in" type="number" placeholder="数量" />
          <input v-model.number="it.unit_price" class="input price-in" type="digit" placeholder="单价" />
          <text class="del" @click="parsedItems.splice(idx, 1)">×</text>
        </view>
        <button class="btn-primary" size="mini" @click="mergeParsed">加入订单</button>
      </view>
    </view>

    <view class="card submit-card">
      <view class="label">客户名称</view>
      <input v-model="customerName" class="input" placeholder="选填" />
      <view class="label">备注</view>
      <input v-model="remark" class="input" placeholder="选填" />
      <view class="cart-summary">
        <text>已选 {{ cartCount }} 项</text>
        <text class="total">合计 ¥{{ total.toFixed(2) }}</text>
      </view>
      <view class="selected-list" v-if="cartLines.length">
        <view class="sel-line" v-for="line in cartLines" :key="line.product_id">
          <text>{{ line.product_name }} × {{ line.quantity }}</text>
          <text>¥{{ line.subtotal.toFixed(2) }}</text>
        </view>
      </view>
      <button class="btn-primary" :disabled="!cartLines.length" :loading="submitting" @click="submitOrder">提交订单</button>
    </view>

    <view class="pad"></view>
    <AppTabBar :current="IS_CLIENT ? '/pages/order/order' : '/pages/order/order'" />
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request, uploadFile } from '../../utils/request.js';
import { IS_CLIENT } from '../../utils/mode.js';
import AppTabBar from '../../components/AppTabBar.vue';

const mode = ref('selection');
const keyword = ref('');
const products = ref([]);
const allProducts = ref([]);
const customProducts = ref([]);
const cart = ref({});
const customerName = ref('');
const remark = ref('');
const source = ref(IS_CLIENT ? 'miniprogram' : 'web');
const attachmentId = ref(null);
const inputText = ref('');
const parsedItems = ref([]);
const parsedCustomer = ref('');
const parsing = ref(false);
const submitting = ref(false);
const recording = ref(false);

// #ifdef MP-WEIXIN
source.value = 'miniprogram';
// #endif

const cartLines = computed(() => {
  const map = new Map([...allProducts.value, ...products.value, ...customProducts.value].map((p) => [p.id, p]));
  return Object.entries(cart.value)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([id, qty]) => {
      const p = map.get(Number(id));
      if (!p) return null;
      return {
        product_id: p.id,
        product_name: p.name,
        quantity: Number(qty),
        unit_price: Number(p.price),
        subtotal: Math.round(Number(p.price) * Number(qty) * 100) / 100
      };
    })
    .filter(Boolean);
});
const cartCount = computed(() => cartLines.value.length);
const total = computed(() => cartLines.value.reduce((s, l) => s + l.subtotal, 0));

async function loadProducts() {
  try {
    const kw = keyword.value.trim();
    const [all, res] = await Promise.all([
      request('/api/products?status=active'),
      kw ? request(`/api/products?status=active&keyword=${encodeURIComponent(kw)}`) : Promise.resolve(null)
    ]);
    allProducts.value = all.items;
    products.value = res ? res.items : all.items;
    // 前台从商品页带入的已选商品
    const pre = uni.getStorageSync('client_cart');
    if (pre) {
      const lines = JSON.parse(pre);
      const next = { ...cart.value };
      for (const l of lines) next[l.product_id] = l.quantity;
      cart.value = next;
      uni.removeStorageSync('client_cart');
    }
  } catch (e) {
    uni.showToast({ title: e.message, icon: 'none' });
  }
}

function changeQty(p, delta) {
  const next = Math.max(0, (cart.value[p.id] || 0) + delta);
  if (next > p.stock && delta > 0) return uni.showToast({ title: '库存不足', icon: 'none' });
  cart.value = { ...cart.value, [p.id]: next };
}

function applyParsed(data) {
  parsedCustomer.value = data.customer_name || '';
  parsedItems.value = (data.items || []).map((it) => {
    const matched = [...allProducts.value, ...products.value, ...customProducts.value].find((p) => p.name === it.name || p.id === it.product_id);
    return {
      product_id: matched ? matched.id : null,
      name: matched ? matched.name : (it.name || ''),
      quantity: Number(it.quantity) || 1,
      unit_price: matched ? Number(matched.price) : (Number(it.unit_price) || 0)
    };
  });
  if (!parsedItems.value.length) uni.showToast({ title: '未识别到商品，可手动选品', icon: 'none' });
}

async function parseText() {
  if (!inputText.value.trim()) return uni.showToast({ title: '请输入下单内容', icon: 'none' });
  parsing.value = true;
  try {
    applyParsed(await request('/api/orders/parse', { method: 'POST', data: { text: inputText.value } }));
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { parsing.value = false; }
}

async function parseByAttachment(att, src) {
  attachmentId.value = att.id;
  source.value = src;
  parsing.value = true;
  try {
    const data = await request('/api/orders/parse', { method: 'POST', data: { attachment_id: att.id } });
    if (data.raw_text) inputText.value = data.raw_text;
    applyParsed(data);
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { parsing.value = false; }
}

function chooseImage() {
  uni.chooseMedia({
    count: 1,
    mediaType: ['image'],
    success: async (res) => {
      try { await parseByAttachment(await uploadFile(res.tempFiles[0].tempFilePath), 'image'); }
      catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}

let recorderManager = null;
function toggleRecord() {
  try {
    if (!recorderManager) {
      recorderManager = uni.getRecorderManager();
      recorderManager.onStop(async (res) => {
        recording.value = false;
        try { await parseByAttachment(await uploadFile(res.tempFilePath), 'voice'); }
        catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
      });
      recorderManager.onError((err) => {
        recording.value = false;
        uni.showToast({ title: '录音失败：' + (err.errMsg || '未知错误'), icon: 'none' });
      });
    }
    if (recording.value) { recorderManager.stop(); recording.value = false; }
    else { recorderManager.start({ format: 'mp3', duration: 60000 }); recording.value = true; }
  } catch {
    uni.showToast({ title: '当前环境不支持录音', icon: 'none' });
  }
}

function mergeParsed() {
  const extra = parsedItems.value.filter((it) => it.name && Number(it.quantity) > 0);
  if (!extra.length) return uni.showToast({ title: '没有可加入的商品', icon: 'none' });
  for (const it of extra) {
    if (it.product_id) {
      const p = allProducts.value.find((x) => x.id === it.product_id);
      const next = (cart.value[it.product_id] || 0) + Number(it.quantity);
      if (p && next > p.stock) return uni.showToast({ title: `${p.name} 库存不足`, icon: 'none' });
    }
    if (!customerName.value && parsedCustomer.value) customerName.value = parsedCustomer.value;
    if (it.product_id) {
      cart.value = { ...cart.value, [it.product_id]: (cart.value[it.product_id] || 0) + Number(it.quantity) };
    } else {
      const custom = {
        id: -Date.now() - Math.floor(Math.random() * 1000),
        name: it.name, price: Number(it.unit_price) || 0, unit: '件',
        stock: 9999, category: '临时商品'
      };
      customProducts.value = [...customProducts.value, custom];
      cart.value = { ...cart.value, [custom.id]: Number(it.quantity) };
    }
  }
  parsedItems.value = [];
  mode.value = 'selection';
  uni.showToast({ title: '已加入订单', icon: 'success' });
}

async function submitOrder() {
  if (!cartLines.value.length) return;
  submitting.value = true;
  try {
    const items = cartLines.value.map((l) => ({
      product_id: l.product_id > 0 ? l.product_id : null,
      product_name: l.product_name,
      unit_price: l.unit_price,
      quantity: l.quantity
    }));
    await request('/api/orders', {
      method: 'POST',
      data: {
        customer_name: customerName.value, source: source.value, remark: remark.value,
        attachment_id: attachmentId.value, items
      }
    });
    cart.value = {};
    customProducts.value = [];
    customerName.value = '';
    remark.value = '';
    inputText.value = '';
    attachmentId.value = null;
    source.value = IS_CLIENT ? 'miniprogram' : 'web';
    uni.showToast({ title: '下单成功', icon: 'success' });
    loadProducts();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { submitting.value = false; }
}

onMounted(loadProducts);
onShow(loadProducts);
</script>

<style scoped>
.page { padding: 12px 14px 0; }
.tabs { display: flex; background: #fff; border-radius: 10px; padding: 4px; margin-bottom: 12px; }
.tab { flex: 1; text-align: center; padding: 10px 0; font-size: 14px; color: #8a8f99; border-radius: 8px; }
.tab.active { background: #1677ff; color: #fff; font-weight: 600; }
.search { background: #fff; border-radius: 8px; height: 40px; padding: 0 12px; margin-bottom: 10px; }
.card { background: #fff; border-radius: 12px; padding: 14px; margin-bottom: 10px; }
.product { display: flex; justify-content: space-between; align-items: center; }
.p-name { font-size: 15px; font-weight: 600; }
.p-meta { font-size: 12px; color: #8a8f99; margin-top: 4px; }
.p-right { text-align: right; }
.p-price { color: #1677ff; font-weight: 700; margin-bottom: 8px; }
.stepper { display: flex; align-items: center; gap: 10px; }
.step-btn { width: 28px; height: 28px; line-height: 26px; text-align: center; border: 1px solid #d9dde3; border-radius: 6px; font-size: 16px; }
.step-num { min-width: 20px; text-align: center; }
.label { font-size: 13px; font-weight: 600; color: #4b5563; margin-bottom: 8px; }
.textarea { background: #fafbfc; border: 1px solid #e8eaed; border-radius: 8px; width: 100%; height: 90px; padding: 10px; box-sizing: border-box; margin-bottom: 12px; }
.input { background: #fafbfc; border: 1px solid #e8eaed; border-radius: 8px; height: 38px; padding: 0 10px; margin-bottom: 10px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 8px; height: 44px; line-height: 44px; font-size: 15px; }
.btn-outline { background: #f0f5ff; color: #1677ff; border: 1px solid #c7dcff; border-radius: 8px; font-size: 13px; margin: 0; }
.btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
.hint { font-size: 11px; color: #8a8f99; margin-top: 10px; }
.parsed-row { display: flex; gap: 4px; align-items: center; }
.name-in { flex: 2; } .qty-in { flex: 1; } .price-in { flex: 1; }
.del { color: #dc2626; font-size: 20px; padding: 0 4px; }
.cart-summary { display: flex; justify-content: space-between; align-items: center; margin: 12px 0 8px; font-size: 13px; }
.total { font-size: 18px; font-weight: 700; color: #1677ff; }
.selected-list { margin-bottom: 12px; }
.sel-line { display: flex; justify-content: space-between; font-size: 12px; color: #6b7280; padding: 3px 0; }
.empty { text-align: center; color: #8a8f99; padding: 30px 0; font-size: 13px; }
.pad { height: 130rpx; }
</style>
