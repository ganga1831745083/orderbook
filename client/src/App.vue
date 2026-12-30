<script setup>
import { onLaunch } from '@dcloudio/uni-app';
import { HOME_URL, IS_ADMIN } from './utils/mode.js';

onLaunch(() => {
  const token = uni.getStorageSync('token');
  if (!token) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }
  if (IS_ADMIN) {
    try {
      const user = JSON.parse(uni.getStorageSync('user') || '{}');
      if (user.role !== 'admin') {
        uni.removeStorageSync('token');
        uni.removeStorageSync('user');
        uni.showToast({ title: '请使用管理员账号登录', icon: 'none' });
        uni.reLaunch({ url: '/pages/login/login' });
        return;
      }
    } catch {}
  }
  uni.reLaunch({ url: HOME_URL });
});
</script>

<style>
page {
  background: #f5f6f8;
  color: #1f2329;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 14px;
}
</style>
