<template>
  <view class="page">
    <view class="head">
      <view class="avatar">{{ (form.display_name || form.username || '用')[0] }}</view>
      <view>
        <view class="nick">{{ form.display_name || form.username }}</view>
        <view class="acct">@{{ form.username }}</view>
      </view>
      <view class="pts">
        <view>可用积分 <text class="pts-num">{{ pointsAvailable }}</text></view>
        <view class="pts-sub">占用中 {{ pointsFrozen }}</view>
      </view>
    </view>

    <view class="card">
      <view class="card-title">资料维护</view>
      <view class="field"><view class="label">名称 / 称呼</view><input v-model="form.display_name" class="input" placeholder="姓名或称呼" /></view>
      <view class="field"><view class="label">联系人</view><input v-model="form.contact_name" class="input" placeholder="收货/联系联系人" /></view>
      <view class="field"><view class="label">联系电话</view><input v-model="form.phone" class="input" type="number" placeholder="手机号" /></view>
      <view class="field"><view class="label">地址</view><textarea v-model="form.address" class="textarea" placeholder="详细地址" /></view>
      <view class="field"><view class="label">备注</view><input v-model="form.note" class="input" placeholder="选填" /></view>
      <button class="btn-primary" :loading="saving" @click="save">保存资料</button>
    </view>

    <view class="card">
      <view class="card-title">积分流水</view>
      <view v-if="!pointItems.length" class="empty">暂无积分记录</view>
      <view class="p-line" v-for="e in pointItems" :key="e.id">
        <view>
          <view class="p-type">{{ typeLabel(e.change_type) }} <text class="p-pts">{{ e.points }}</text></view>
          <view class="p-meta">{{ formatTime(e.created_at) }} · {{ e.remark || '—' }}</view>
        </view>
        <view class="p-bal">可用 {{ e.available_after }} / 占用 {{ e.frozen_after }}</view>
      </view>
    </view>

    <view class="card">
      <view class="card-title">修改密码</view>
      <view class="field"><view class="label">原密码</view><input v-model="pwdForm.old_password" class="input" password placeholder="当前登录密码" /></view>
      <view class="field"><view class="label">新密码（至少 6 位）</view><input v-model="pwdForm.new_password" class="input" password placeholder="新密码" /></view>
      <view class="field"><view class="label">确认新密码</view><input v-model="pwdForm.confirm" class="input" password placeholder="再次输入新密码" /></view>
      <button class="btn-plain" :loading="changingPwd" @click="changePwd">确认修改</button>
    </view>

    <view class="card">
      <view class="card-title">快捷入口</view>
      <view class="link-row" @click="go('/pages/client/myorders/myorders')">我的订单 <text>›</text></view>
      <view class="link-row" @click="logout">退出登录 <text>›</text></view>
    </view>

    <view class="pad"></view>
    <AppTabBar current="/pages/client/profile/profile" />
  </view>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AppTabBar from '../../../components/AppTabBar.vue';

const saving = ref(false);
const changingPwd = ref(false);
const pwdForm = reactive({ old_password: '', new_password: '', confirm: '' });
const pointsAvailable = ref(0);
const pointsFrozen = ref(0);
const pointItems = ref([]);
const form = reactive({ username: '', display_name: '', contact_name: '', phone: '', address: '', note: '' });
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function typeLabel(t) { return ({ earn: '获得', freeze: '占用', unfreeze: '释放', redeem: '扣减' })[t] || t; }

async function load() {
  try {
    const res = await request('/api/profile');
    const p = res.profile;
    Object.assign(form, {
      username: p.username, display_name: p.display_name || '',
      contact_name: p.contact_name || '', phone: p.phone || '',
      address: p.address || '', note: p.note || ''
    });
    pointsAvailable.value = Number(p.points_available || 0);
    pointsFrozen.value = Number(p.points_frozen || 0);
    try { const pts = await request('/api/profile/points'); pointItems.value = pts.items; } catch {}
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function save() {
  saving.value = true;
  try {
    const res = await request('/api/profile', { method: 'PUT', data: { ...form } });
    uni.setStorageSync('user', JSON.stringify({ ...JSON.parse(uni.getStorageSync('user') || '{}'), ...res.profile }));
    uni.showToast({ title: '已保存', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
async function changePwd() {
  if (!pwdForm.old_password || !pwdForm.new_password) {
    uni.showToast({ title: '请填写原密码和新密码', icon: 'none' });
    return;
  }
  if (pwdForm.new_password.length < 6) {
    uni.showToast({ title: '新密码至少 6 位', icon: 'none' });
    return;
  }
  if (pwdForm.new_password !== pwdForm.confirm) {
    uni.showToast({ title: '两次输入的新密码不一致', icon: 'none' });
    return;
  }
  changingPwd.value = true;
  try {
    await request('/api/profile/password', {
      method: 'PUT',
      data: { old_password: pwdForm.old_password, new_password: pwdForm.new_password }
    });
    pwdForm.old_password = '';
    pwdForm.new_password = '';
    pwdForm.confirm = '';
    uni.showToast({ title: '密码已修改', icon: 'success' });
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { changingPwd.value = false; }
}
function go(url) { uni.reLaunch({ url }); }
function logout() {
  uni.showModal({
    title: '退出登录', content: '确定退出当前账号吗？',
    success: (r) => {
      if (!r.confirm) return;
      uni.removeStorageSync('token');
      uni.removeStorageSync('user');
      uni.reLaunch({ url: '/pages/login/login' });
    }
  });
}

onShow(load);
</script>

<style scoped>
.page { padding: 14px 14px 0; }
.head { display: flex; align-items: center; gap: 12px; background: linear-gradient(135deg,#1677ff,#4096ff); color: #fff; border-radius: 14px; padding: 18px 16px; margin-bottom: 12px; }
.avatar { width: 48px; height: 48px; line-height: 48px; text-align: center; border-radius: 50%; background: rgba(255,255,255,.22); font-size: 20px; font-weight: 700; }
.nick { font-size: 16px; font-weight: 700; }
.acct { font-size: 12px; opacity: .85; margin-top: 3px; }
.pts { margin-left: auto; text-align: right; font-size: 12px; }
.pts-num { font-size: 18px; font-weight: 700; }
.pts-sub { opacity: .85; margin-top: 4px; }
.card { background: #fff; border-radius: 12px; padding: 16px; margin-bottom: 12px; border: 1px solid #eef0f2; }
.card-title { font-size: 15px; font-weight: 700; margin-bottom: 14px; }
.label { font-size: 12px; color: #6b7280; margin-bottom: 5px; }
.input { height: 38px; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 10px; margin-bottom: 12px; background: #fafbfc; font-size: 14px; }
.textarea { width: 100%; height: 72px; border: 1px solid #e8eaed; border-radius: 7px; padding: 10px; margin-bottom: 12px; background: #fafbfc; font-size: 14px; box-sizing: border-box; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 8px; height: 42px; line-height: 42px; font-size: 15px; }
.btn-plain { background: #fff; color: #1677ff; border: 1px solid #1677ff; border-radius: 8px; height: 40px; line-height: 40px; font-size: 14px; }
.link-row { display: flex; justify-content: space-between; padding: 12px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; color: #4b5563; }
.link-row:last-child { border-bottom: 0; }
.pad { height: 140rpx; }
.empty { text-align: center; color: #9ca3af; font-size: 12px; padding: 16px 0; }
.p-line { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.p-type { font-size: 13px; font-weight: 600; }
.p-pts { color: #1677ff; }
.p-meta { font-size: 11px; color: #8a8f99; margin-top: 4px; }
.p-bal { font-size: 11px; color: #6b7280; white-space: nowrap; }
</style>
