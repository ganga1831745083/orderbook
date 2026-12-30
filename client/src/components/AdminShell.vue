<template>
  <view class="shell">
    <view v-if="drawerOpen" class="drawer-mask" @click="drawerOpen = false"></view>
    <view class="sidebar" :class="{ open: drawerOpen }">
      <view class="brand">
        <image class="brand-mark" :src="brandIcon" mode="contain" />
        <view>
          <view class="brand-title">记账管理系统</view>
          <view class="brand-sub">后台管理端 · v23</view>
        </view>
      </view>
      <view class="menu">
        <view
          v-for="m in menus"
          :key="m.url"
          class="menu-item"
          :class="{ active: current === m.url }"
          @click="go(m.url)"
        >
          <image class="menu-icon" :src="m.icon" mode="contain" />
          <text>{{ m.text }}</text>
        </view>
      </view>
      <view class="side-foot">
        <view class="who">{{ adminName }}</view>
        <text class="logout" @click="logout">退出登录</text>
      </view>
    </view>
    <view class="main">
      <view class="topbar">
        <view class="topbar-left">
          <view class="menu-toggle" @click="drawerOpen = !drawerOpen" aria-label="打开菜单">☰</view>
          <view class="crumb">后台管理 / {{ title }}</view>
        </view>
        <view class="top-tip">数据实时同步</view>
      </view>
      <view class="content"><slot /></view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue';

const props = defineProps({ current: { type: String, default: '' }, title: { type: String, default: '' } });
const drawerOpen = ref(false);
function ico(path, color = '#94a3b8') {
  return 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
  );
}
const brandIcon = ico('<rect x="2" y="2" width="20" height="20" rx="5" fill="#1677ff" stroke="#1677ff"/><path d="M7 8h10M7 12h10M7 16h6" stroke="#fff"/>');
const menus = [
  { url: '/pages/index/index', text: '概览', icon: ico('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>') },
  { url: '/pages/admin/purchase/purchase', text: '采购入库', icon: ico('<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>') },
  { url: '/pages/admin/stocktake/stocktake', text: '库存盘点', icon: ico('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>') },
  { url: '/pages/products/products', text: '商品管理', icon: ico('<path d="M20 7l-8-4-8 4v10l8 4 8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>') },
  { url: '/pages/admin/categories/categories', text: '分类管理', icon: ico('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 17h7M17.5 14v6"/>') },
  { url: '/pages/orders/orders', text: '订单管理', icon: ico('<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>') },
  { url: '/pages/ledger/ledger', text: '记账报表', icon: ico('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v23H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h7M9 11h5"/>') },
  { url: '/pages/admin/users/users', text: '用户管理', icon: ico('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>') },
  { url: '/pages/admin/audit/audit', text: '操作日志', icon: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') }
];
const adminName = computed(() => {
  try { return JSON.parse(uni.getStorageSync('user') || '{}').display_name || '管理员'; }
  catch { return '管理员'; }
});
function go(url) {
  drawerOpen.value = false;
  if (url === props.current) return;
  uni.reLaunch({ url });
}
function logout() {
  uni.showModal({
    title: '退出登录',
    content: '确定退出当前账号吗？',
    success: (r) => {
      if (!r.confirm) return;
      uni.removeStorageSync('token');
      uni.removeStorageSync('user');
      uni.reLaunch({ url: '/pages/login/login' });
    }
  });
}
</script>

<style scoped>
.shell { display: flex; min-height: 100vh; padding-top: 0; background: #f5f6f8; }
.sidebar {
  width: 220px; flex: 0 0 220px; min-height: 100vh; position: fixed; left: 0; top: 0; bottom: 0;
  background: #1f2733; color: #cbd5e1; display: flex; flex-direction: column; z-index: 40;
}
.brand { display: flex; align-items: center; gap: 10px; padding: 20px 18px; border-bottom: 1px solid #2d3748; }
.brand-mark { width: 36px; height: 36px; flex: 0 0 36px; border-radius: 9px; }
.brand-title { color: #fff; font-size: 15px; font-weight: 700; }
.brand-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
.menu { padding: 14px 10px; flex: 1; }
.menu-item {
  display: flex; align-items: center; gap: 10px; padding: 11px 14px; margin-bottom: 4px;
  border-radius: 8px; font-size: 14px; cursor: pointer; color: #cbd5e1;
}
.menu-item:hover { background: #2b3647; color: #fff; }
.menu-item.active { background: #1677ff; color: #fff; font-weight: 600; }
.menu-icon { width: 20px; height: 20px; flex: 0 0 20px; }
.side-foot { padding: 16px 18px; border-top: 1px solid #2d3748; font-size: 13px; }
.who { color: #fff; margin-bottom: 8px; }
.logout { color: #94a3b8; font-size: 12px; cursor: pointer; }
.logout:hover { color: #fff; }
.main { flex: 1; margin-left: 220px; min-width: 0; }
.topbar { height: 56px; background: #fff; border-bottom: 1px solid #e8eaed; display: flex; align-items: center; justify-content: space-between; padding: 0 26px; position: sticky; top: 0; z-index: 30; }
.topbar-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
.menu-toggle { display: none; width: 34px; height: 34px; line-height: 34px; text-align: center; border-radius: 7px; background: #f3f4f6; color: #4b5563; font-size: 18px; cursor: pointer; }
.crumb { font-size: 15px; font-weight: 600; color: #1f2329; }
.top-tip { font-size: 12px; color: #16a34a; }
.content { padding: 22px 26px 40px; }
.drawer-mask { display: none; }
@media (max-width: 820px) {
  .sidebar { transform: translateX(-100%); transition: transform .2s ease; box-shadow: 4px 0 20px rgba(0,0,0,.2); }
  .sidebar.open { transform: translateX(0); }
  .drawer-mask { display: block; position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 39; }
  .main { margin-left: 0; }
  .menu-toggle { display: block; }
  .topbar { padding: 0 12px; }
  .crumb { font-size: 14px; }
  .top-tip { display: none; }
  .content { padding: 12px 12px 32px; }
  .panel, .stats, .charts { padding-left: 12px; padding-right: 12px; }
  :deep(.panel) { overflow-x: auto; -webkit-overflow-scrolling: touch; }
  :deep(.table) { min-width: 680px; }
}
</style>
