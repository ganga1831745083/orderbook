<template>
  <view class="tabbar" v-if="IS_CLIENT">
    <view
      v-for="item in clientTabs"
      :key="item.url"
      class="tab-item"
      :class="{ active: current === item.url }"
      @click="switchTo(item.url)"
    >
      <view class="icon-wrap">
        <text class="tab-icon">{{ item.icon }}</text>
        <text v-if="item.url === '/pages/client/cart/cart' && cartQty > 0" class="badge">{{ cartQty }}</text>
      </view>
      <text class="tab-text">{{ item.text }}</text>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { IS_CLIENT } from '../utils/mode.js';
import { loadCart } from '../utils/cart.js';

const props = defineProps({ current: { type: String, default: '' } });
const clientTabs = [
  { url: '/pages/client/catalog/catalog', text: '下单', icon: '单' },
  { url: '/pages/client/cart/cart', text: '购物车', icon: '车' },
  { url: '/pages/client/myorders/myorders', text: '我的订单', icon: '订' },
  { url: '/pages/client/profile/profile', text: '我的', icon: '我' }
];
const cartQty = ref(0);
function refreshCart() {
  try {
    const uid = JSON.parse(uni.getStorageSync('user') || '{}').id || 0;
    const c = loadCart(uid);
    cartQty.value = Object.values(c).reduce((s, q) => s + (Number(q) > 0 ? Number(q) : 0), 0);
  } catch { cartQty.value = 0; }
}
onMounted(() => {
  refreshCart();
  if (typeof uni.$on === 'function') uni.$on('cart-updated', refreshCart);
});
onUnmounted(() => {
  if (typeof uni.$off === 'function') uni.$off('cart-updated', refreshCart);
});
onShow(refreshCart);

function switchTo(url) {
  if (url === props.current) return;
  uni.reLaunch({ url });
}
</script>

<style scoped>
.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: 112rpx;
  padding-bottom: env(safe-area-inset-bottom);
  background: #ffffff;
  border-top: 1rpx solid #e8eaed;
  display: flex;
  z-index: 50;
  box-shadow: 0 -2rpx 12rpx rgba(0, 0, 0, 0.04);
}
.tab-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #8a8f99;
}
.tab-item.active { color: #1677ff; }
.icon-wrap { position: relative; }
.tab-icon {
  width: 44rpx;
  height: 44rpx;
  line-height: 44rpx;
  text-align: center;
  border-radius: 12rpx;
  font-size: 26rpx;
  font-weight: 600;
  background: #f2f4f7;
  color: #6b7280;
}
.tab-item.active .tab-icon { background: #e6f0ff; color: #1677ff; }
.badge {
  position: absolute;
  top: -8rpx;
  right: -14rpx;
  min-width: 28rpx;
  height: 28rpx;
  line-height: 28rpx;
  padding: 0 6rpx;
  border-radius: 14rpx;
  background: #ef4444;
  color: #fff;
  font-size: 18rpx;
  text-align: center;
}
.tab-text {
  font-size: 24rpx;
  margin-top: 6rpx;
  font-weight: 500;
}
.tab-item.active .tab-text { font-weight: 700; }
</style>
