<template>
  <view class="login-page">
    <view class="brand">
      <view class="logo">{{ IS_CLIENT ? '订' : '管' }}</view>
      <view class="title">{{ IS_CLIENT ? '商品下单' : '后台管理' }}</view>
      <view class="subtitle">{{ IS_CLIENT ? '浏览商品 · 在线下单' : '商品 · 订单 · 记账 · 用户' }}</view>
    </view>

    <view class="card">
      <view class="mode-tabs" v-if="IS_CLIENT">
        <text :class="['mtab', !isRegister ? 'active' : '']" @click="isRegister = false; error = ''">登录</text>
        <text :class="['mtab', isRegister ? 'active' : '']" @click="isRegister = true; error = ''">注册账号</text>
      </view>

      <input v-model="username" class="input" placeholder="账号" placeholder-class="ph" />
      <input v-if="isRegister" v-model="displayName" class="input" placeholder="姓名/称呼（选填）" placeholder-class="ph" />
      <input v-model="password" class="input" type="password" placeholder="密码" placeholder-class="ph" />
      <view v-if="error" class="error">{{ error }}</view>
      <button class="btn-primary" :loading="loading" @click="submit">
        {{ isRegister ? '注册并登录' : '登录' }}
      </button>
      <button v-if="!IS_CLIENT" class="btn-ghost" @click="wecomLogin">企业微信登录（待接入）</button>
    </view>

    <view class="card server-card" v-if="IS_ADMIN">
      <view class="server-title">服务器地址</view>
      <input v-model="apiBase" class="input" placeholder="如 http://192.168.1.10:3000" placeholder-class="ph" />
      <view class="server-tip">小程序或跨设备访问时填写后端可访问的地址</view>
      <button class="btn-small" @click="saveApiBase">保存地址</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../utils/request.js';
import { getApiBase, setApiBase } from '../../utils/config.js';
import { IS_CLIENT, IS_ADMIN, HOME_URL } from '../../utils/mode.js';

const isRegister = ref(false);
const username = ref('');
const displayName = ref('');
const password = ref('');
const error = ref('');
const loading = ref(false);
const apiBase = ref(getApiBase());

onShow(() => {
  if (uni.getStorageSync('token')) {
    uni.reLaunch({ url: HOME_URL });
  }
});

async function submit() {
  error.value = '';
  if (!username.value || !password.value) {
    error.value = '请输入账号和密码';
    return;
  }
  loading.value = true;
  try {
    const url = isRegister.value ? '/api/auth/register' : '/api/auth/login';
    const data = isRegister.value
      ? { username: username.value, password: password.value, display_name: displayName.value }
      : { username: username.value, password: password.value };
    const res = await request(url, { method: 'POST', auth: false, data });
    if (IS_ADMIN && res.user.role !== 'admin') {
      error.value = '该账号无后台管理权限';
      return;
    }
    uni.setStorageSync('token', res.token);
    uni.setStorageSync('user', JSON.stringify(res.user));
    uni.reLaunch({ url: HOME_URL });
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}

function wecomLogin() {
  uni.showToast({ title: '企业微信登录待接入', icon: 'none' });
}

function saveApiBase() {
  setApiBase(apiBase.value);
  uni.showToast({ title: '已保存', icon: 'success' });
}
</script>

<style scoped>
.login-page { min-height: 100vh; padding: 60px 24px 40px; box-sizing: border-box; }
.brand { text-align: center; margin-bottom: 36px; }
.logo { width: 64px; height: 64px; line-height: 64px; margin: 0 auto 16px; border-radius: 16px; background: #1677ff; color: #fff; font-size: 30px; font-weight: bold; }
.title { font-size: 22px; font-weight: 600; }
.subtitle { color: #8a8f99; margin-top: 6px; font-size: 13px; }
.card { background: #fff; border-radius: 14px; padding: 20px; margin-bottom: 16px; box-shadow: 0 2px 12px rgba(0,0,0,0.04); }
.mode-tabs { display: flex; margin-bottom: 18px; border-bottom: 1px solid #eef0f2; }
.mtab { flex: 1; text-align: center; padding-bottom: 12px; font-size: 15px; color: #8a8f99; }
.mtab.active { color: #1677ff; font-weight: 700; border-bottom: 2px solid #1677ff; }
.input { height: 46px; border: 1px solid #e8eaed; border-radius: 8px; padding: 0 12px; margin-bottom: 14px; background: #fafbfc; }
.ph { color: #b0b4bd; }
.error { color: #dc2626; font-size: 13px; margin-bottom: 12px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 8px; height: 46px; line-height: 46px; font-size: 15px; }
.btn-ghost { background: #fff; color: #1677ff; border: 1px solid #c7dcff; border-radius: 8px; height: 42px; line-height: 42px; font-size: 14px; margin-top: 12px; }
.server-card { padding: 16px 20px; }
.server-title { font-size: 13px; color: #4b5563; font-weight: 600; margin-bottom: 10px; }
.server-tip { font-size: 12px; color: #8a8f99; margin-bottom: 10px; }
.btn-small { background: #f0f5ff; color: #1677ff; border-radius: 6px; height: 34px; line-height: 34px; font-size: 13px; margin: 0; }
</style>
