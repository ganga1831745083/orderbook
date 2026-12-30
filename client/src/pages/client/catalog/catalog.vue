<template>
  <view class="page">
    <view class="head">
      <view>
        <view class="h-title">{{ displayName }}，欢迎下单</view>
        <view class="h-sub">选好商品数量后点击「去结算」进入购物车 · v23</view>
      </view>
      <view class="head-right">
        <view class="points-box">
          <view>可用积分 <text class="p-num">{{ pointsAvailable }}</text></view>
          <view class="p-frozen">占用中 {{ pointsFrozen }}</view>
        </view>
      </view>
    </view>

    <view class="toolbar">
      <input v-model="keyword" class="search" placeholder="搜索商品名称或编号" @input="onSearch" />
    </view>
    <view class="filter-bar">
      <scroll-view scroll-x class="cat-tabs">
        <text :class="['cat-tab', activeCategory === '' ? 'active' : '']" @click="setCategory('')">全部</text>
        <text v-for="c in categories" :key="c.id" :class="['cat-tab', activeCategory === c.name ? 'active' : '']" @click="setCategory(c.name)">{{ c.name }}</text>
      </scroll-view>
      <picker :range="sortLabels" :value="sortIndex" @change="onSortPick">
        <view class="sort-pick">{{ sortLabels[sortIndex] }} ▾</view>
      </picker>
    </view>

    <view class="layout">
      <view class="goods">
        <view class="card product" v-for="p in products" :key="p.id">
          <image v-if="p.image_url" :src="imgSrc(p.image_url)" class="p-img" mode="aspectFill" />
          <view v-else class="p-img placeholder">无图</view>
          <view class="p-main">
            <view class="p-name">{{ p.name }}</view>
            <view class="p-meta"><text class="cat-tag" v-if="p.category">{{ p.category }}</text> · 库存 {{ p.stock }} {{ p.unit }}</view>
            <view class="p-price">¥{{ Number(p.price).toFixed(2) }} / {{ p.unit }}</view>
          </view>
          <view class="stepper">
            <text class="step-btn" @click="changeQty(p, -1)">−</text>
            <text class="step-num">{{ cart[p.id] || 0 }}</text>
            <text class="step-btn plus" @click="changeQty(p, 1)">+</text>
          </view>
        </view>
        <view v-if="!products.length" class="empty">暂无在售商品</view>
        <Pagination :page="page" :pages="pages" :total="total" :shown="products.length" :page-size="pageSize" :loading="loadingMore" :finished="finished" @change="onPage" @size-change="onSizeChange" />
      </view>

      <view class="cart-panel">
        <view class="cart-title">
          <view class="cart-title-left"><image class="cart-svg sm" :src="cartIconBlue" mode="contain" />购物车</view>
          <view class="cart-title-right">
            <text class="cart-clear" v-if="cartCount" @click="clear">清空</text>
            <text class="cart-detail" @click="goCheckout">详情 ›</text>
          </view>
        </view>
        <view v-if="!cartCount" class="cart-empty">还没有选商品</view>
        <view class="cart-line" v-for="l in lines" :key="l.product.id">
          <view class="cl-name">{{ l.product.name }}</view>
          <view class="cl-right">
            <text class="cl-qty" @click="changeQty(l.product, -1)">−</text>
            <text class="cl-num">{{ l.quantity }}</text>
            <text class="cl-qty" @click="changeQty(l.product, 1)">+</text>
            <text class="cl-sub">¥{{ (Number(l.product.price) * l.quantity).toFixed(2) }}</text>
          </view>
        </view>
        <view class="cart-foot" v-if="cartCount">
          <view class="sum-row"><text>已选 {{ cartQty }} 件 · 合计</text><text class="sum-num">¥{{ originalTotal.toFixed(2) }}</text></view>
          <button class="btn-submit" @click="goCheckout">去结算 ›</button>
        </view>
      </view>
    </view>

    <view class="mobile-cart-fab" v-if="cartQty" @click="goCheckout" title="进入购物车">
      <image class="cart-svg" :src="cartIcon" mode="contain" />
      <text class="fab-badge">{{ cartQty }}</text>
    </view>

    <view class="back-top" v-if="showBackTop" @click="scrollToTop" title="返回顶部">
      <text class="back-top-arrow">↑</text>
      <text class="back-top-text">顶部</text>
    </view>

    <view class="pad"></view>
    <AppTabBar current="/pages/client/catalog/catalog" />
  </view>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { onShow, onReachBottom, onPullDownRefresh } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import { getApiBase } from '../../../utils/config.js';
import { loadCart, saveCart, cartLines, cartTotal } from '../../../utils/cart.js';
import AppTabBar from '../../../components/AppTabBar.vue';
import Pagination from '../../../components/Pagination.vue';

const keyword = ref('');
const products = ref([]);
const categories = ref([]);
const activeCategory = ref('');
const sortLabels = ['默认排序', '价格从低到高', '价格从高到低', '库存从少到多'];
const sortValues = ['default', 'price_asc', 'price_desc', 'stock_asc'];
const sortIndex = ref(0);
const cart = ref({});
const allProducts = ref([]);
const page = ref(1);
const pages = ref(1);
const total = ref(0);
const pageSize = ref(10);
const loadingMore = ref(false);
const finished = ref(false);
const showBackTop = ref(false);
const displayName = ref('你好');
const userId = ref(0);
const pointsAvailable = ref(0);
const pointsFrozen = ref(0);
const cartIcon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>');
const cartIconBlue = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#1677ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>');
function imgSrc(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return getApiBase() + (u.startsWith('/') ? u : '/' + u);
}

const lines = computed(() => cartLines(cart.value, allProducts.value));
const cartCount = computed(() => lines.value.length);
const cartQty = computed(() => lines.value.reduce((s, l) => s + l.quantity, 0));
const originalTotal = computed(() => cartTotal(lines.value));

let loadSeq = 0;
async function load(append = false) {
  const seq = ++loadSeq;
  try {
    const u = JSON.parse(uni.getStorageSync('user') || '{}');
    userId.value = u.id || 0;
    displayName.value = u.display_name || '你好';
    const q = `keyword=${encodeURIComponent(keyword.value)}&category=${encodeURIComponent(activeCategory.value)}&sort=${sortValues[sortIndex.value]}`;
    const [p, all, me, cat] = await Promise.all([
      request(`/api/products?status=active&${q}&page=${page.value}&page_size=${pageSize.value}`),
      request('/api/products?status=active'),
      request('/api/auth/me'),
      request('/api/categories')
    ]);
    if (seq !== loadSeq) return;
    total.value = Number(p.total || 0);
    pages.value = Math.max(1, Number(p.pages || 1));
    products.value = append ? [...products.value, ...p.items] : p.items;
    finished.value = products.value.length >= total.value;
    allProducts.value = all.items;
    categories.value = cat.items;
    pointsAvailable.value = Number(me.user.points_available || 0);
    pointsFrozen.value = Number(me.user.points_frozen || 0);
    cart.value = loadCart(userId.value);
  } catch (e) {
    if (append && seq === loadSeq) page.value = Math.max(1, page.value - 1);
    uni.showToast({ title: e.message, icon: 'none' });
  } finally { loadingMore.value = false; }
}
function isMobileH5() {
  // #ifdef H5
  return window.innerWidth <= 820;
  // #endif
  // #ifndef H5
  return true;
  // #endif
}
async function loadMore() {
  if (!isMobileH5() || loadingMore.value || finished.value || page.value >= pages.value) return;
  loadingMore.value = true;
  page.value += 1;
  await load(true);
}
function setCategory(name) { activeCategory.value = name; page.value = 1; finished.value = false; load(); }
function onSortPick(e) { sortIndex.value = Number(e.detail.value); page.value = 1; finished.value = false; load(); }
function onPage(n) { page.value = n; finished.value = false; load(); }
function onSizeChange(size) {
  pageSize.value = size;
  page.value = 1;
  finished.value = false;
  load();
}
function onWindowScroll() {
  // #ifdef H5
  showBackTop.value = window.scrollY > 240;
  if (window.innerWidth > 820 || loadingMore.value || finished.value) return;
  if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 120) loadMore();
  // #endif
}
function scrollToTop() {
  // #ifdef H5
  window.scrollTo({ top: 0, behavior: 'smooth' });
  // #endif
}
let searchTimer = null;
function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { page.value = 1; finished.value = false; load(); }, 250);
}
function changeQty(p, delta) {
  const next = Math.max(0, (cart.value[p.id] || 0) + delta);
  if (next > p.stock && delta > 0) return uni.showToast({ title: '库存不足', icon: 'none' });
  cart.value = { ...cart.value, [p.id]: next };
  saveCart(userId.value, cart.value);
}
function clear() { cart.value = {}; saveCart(userId.value, cart.value); }
function goCheckout() { uni.reLaunch({ url: '/pages/client/cart/cart' }); }

onMounted(() => {
  // #ifdef H5
  window.addEventListener('scroll', onWindowScroll, { passive: true });
  // #endif
});
onUnmounted(() => {
  // #ifdef H5
  window.removeEventListener('scroll', onWindowScroll);
  // #endif
});
onShow(() => {
  page.value = 1;
  finished.value = false;
  load();
});
onReachBottom(() => loadMore());
onPullDownRefresh(async () => {
  page.value = 1;
  finished.value = false;
  await load();
  uni.stopPullDownRefresh();
});
</script>

<style scoped>
.page { padding: 14px 16px 0; }
.head { display: flex; justify-content: space-between; align-items: center; background: linear-gradient(135deg,#1677ff,#4096ff); color:#fff; border-radius: 14px; padding: 18px 18px; margin-bottom: 14px; }
.h-title { font-size: 18px; font-weight: 700; }
.h-sub { font-size: 12px; opacity: .85; margin-top: 6px; }
.head-right { display: flex; align-items: center; gap: 12px; }
.points-box { text-align: right; background: rgba(255,255,255,.16); border-radius: 10px; padding: 10px 14px; font-size: 12px; }
.cart-svg { width: 24px; height: 24px; }
.cart-svg.sm { width: 18px; height: 18px; }
.p-num { font-size: 20px; font-weight: 700; margin-left: 4px; }
.p-frozen { opacity: .85; margin-top: 4px; }
.toolbar { margin-bottom: 10px; }
.filter-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.cat-tabs { flex: 1; min-width: 0; width: 0; white-space: nowrap; }
.cat-tab { display: inline-block; padding: 6px 14px; margin-right: 8px; background: #fff; border: 1px solid #e8eaed; border-radius: 16px; font-size: 13px; color: #6b7280; }
.cat-tab.active { background: #1677ff; color: #fff; border-color: #1677ff; font-weight: 600; }
.sort-pick { background: #fff; border: 1px solid #e8eaed; border-radius: 8px; padding: 7px 10px; font-size: 12px; color: #6b7280; white-space: nowrap; }
.cat-tag { color: #1677ff; background: #f0f5ff; padding: 1px 6px; border-radius: 4px; font-size: 11px; }
.search { background: #fff; border-radius: 8px; height: 40px; padding: 0 12px; border: 1px solid #e8eaed; }
.layout { display: flex; gap: 16px; align-items: flex-start; }
.goods { flex: 1; min-width: 0; }
.card { background: #fff; border-radius: 12px; padding: 12px; margin-bottom: 10px; display: flex; align-items: center; gap: 12px; border: 1px solid #eef0f2; }
.p-img { width: 64px; height: 64px; border-radius: 8px; flex: 0 0 64px; background: #f5f6f8; }
.p-img.placeholder { display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 12px; }
.p-main { flex: 1; min-width: 0; }
.p-name { font-size: 15px; font-weight: 600; }
.p-meta { font-size: 12px; color: #8a8f99; margin-top: 4px; }
.p-price { font-size: 16px; font-weight: 700; color: #1677ff; margin-top: 8px; }
.stepper { display: flex; align-items: center; gap: 8px; }
.step-btn { width: 30px; height: 30px; line-height: 28px; text-align: center; border: 1px solid #d9dde3; border-radius: 8px; font-size: 18px; cursor: pointer; }
.step-btn.plus { background: #1677ff; color: #fff; border-color: #1677ff; }
.step-num { min-width: 22px; text-align: center; font-weight: 600; }
.cart-panel { width: 330px; flex: 0 0 330px; background: #fff; border-radius: 12px; padding: 16px; border: 1px solid #eef0f2; position: sticky; top: 16px; }
.cart-title { display: flex; justify-content: space-between; align-items: center; font-size: 15px; font-weight: 700; margin-bottom: 12px; }
.cart-title-left, .cart-title-right { display: flex; align-items: center; gap: 8px; }
.cart-clear { color: #dc2626; font-size: 12px; font-weight: 400; cursor: pointer; }
.cart-detail { color: #1677ff; font-size: 12px; font-weight: 500; cursor: pointer; background: #f0f5ff; padding: 4px 8px; border-radius: 6px; }
.cart-empty { color: #9ca3af; font-size: 13px; text-align: center; padding: 24px 0; }
.cart-line { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
.cl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-right { display: flex; align-items: center; gap: 6px; }
.cl-qty { width: 20px; height: 20px; line-height: 18px; text-align: center; border: 1px solid #d9dde3; border-radius: 4px; cursor: pointer; }
.cl-num { min-width: 16px; text-align: center; }
.cl-sub { color: #1677ff; font-weight: 600; min-width: 58px; text-align: right; }
.cart-foot { margin-top: 14px; }
.sum-row { display: flex; justify-content: space-between; font-size: 13px; padding: 3px 0; }
.sum-num { font-size: 17px; font-weight: 700; color: #1677ff; }
.btn-submit { margin-top: 12px; background: #1677ff; color: #fff; border-radius: 8px; height: 42px; line-height: 42px; font-size: 15px; }
.mobile-cart-bar, .mobile-cart-fab { display: none; }
.back-top {
  position: fixed; right: 26px; bottom: 28px; z-index: 58;
  width: 46px; height: 46px; border-radius: 50%;
  background: #fff; border: 1px solid #e5e7eb;
  box-shadow: 0 4px 14px rgba(15, 23, 42, .12);
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  cursor: pointer; color: #1677ff;
}
.back-top:hover { background: #f0f5ff; border-color: #bcd7ff; }
.back-top-arrow { font-size: 15px; font-weight: 700; line-height: 15px; }
.back-top-text { font-size: 10px; line-height: 12px; margin-top: 1px; }
.empty { text-align: center; color: #8a8f99; padding: 40px 0; }
.pad { height: 130rpx; }
@media (max-width: 820px) {
  .page { padding: 10px 12px 0; }
  .head { padding: 14px 14px; margin-bottom: 10px; }
  .h-title { font-size: 16px; }
  .points-box { padding: 8px 10px; font-size: 11px; }
  .p-num { font-size: 17px; }
  .card { padding: 10px; gap: 10px; }
  .p-img { width: 54px; height: 54px; flex: 0 0 54px; }
  .p-name { font-size: 14px; }
  .p-price { font-size: 15px; }
  .layout { display: block; }
  .cart-panel { display: none; }
  .mobile-cart-fab {
    display: flex; position: fixed; right: 16px; bottom: calc(112rpx + env(safe-area-inset-bottom) + 16px);
    z-index: 55; width: 52px; height: 52px; border-radius: 50%;
    background: #1677ff; align-items: center; justify-content: center;
    box-shadow: 0 6px 18px rgba(22,119,255,.4);
  }
  .fab-badge {
    position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px;
    line-height: 20px; padding: 0 5px; border-radius: 10px; background: #ef4444;
    color: #fff; font-size: 11px; font-weight: 700; text-align: center;
  }
  .pad { height: calc(112rpx + env(safe-area-inset-bottom) + 24px); }
  .back-top {
    right: 16px; bottom: calc(112rpx + env(safe-area-inset-bottom) + 80px);
    width: 46px; height: 46px;
    box-shadow: 0 4px 14px rgba(15, 23, 42, .18);
  }
}
</style>
