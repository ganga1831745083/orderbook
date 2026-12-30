<template>
  <AdminShell current="/pages/admin/users/users" title="用户管理">
    <view class="toolbar">
      <input v-model="keyword" class="search" placeholder="搜索账号/姓名" @input="load" />
      <button class="btn-primary" size="mini" @click="openCreate">+ 新增客户</button>
    </view>

    <view class="panel">
      <table class="table">
        <thead>
          <tr><th>账号</th><th>姓名</th><th>角色</th><th>状态</th><th>可用积分</th><th>占用积分</th><th>注册时间</th><th style="width:220px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="u in items" :key="u.id">
            <td class="bold">{{ u.username }}</td>
            <td>{{ u.display_name }}</td>
            <td>{{ u.role === 'admin' ? '管理员' : '客户' }}</td>
            <td><text :class="u.status === 'active' ? 'tag-ok' : 'tag-off'">{{ u.status === 'active' ? '正常' : '已停用' }}</text></td>
            <td class="points">{{ u.points_available }}</td>
            <td class="frozen">{{ u.points_frozen }}</td>
            <td class="muted">{{ formatTime(u.created_at) }}</td>
            <td>
              <view class="ops" v-if="u.role !== 'admin' || u.id !== meId">
                <text class="op" @click="openPoints(u)">积分明细</text>
                <text class="op" @click="toggleStatus(u)">{{ u.status === 'active' ? '停用' : '启用' }}</text>
                <text class="op" @click="openEdit(u)">编辑/改密</text>
                <text class="op red" @click="remove(u)">删除</text>
              </view>
              <text v-else class="muted">当前登录账号</text>
            </td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无用户</view>
    </view>

    <AdminModal :show="showForm" :title="editingId ? '编辑用户' : '新增客户'" @close="showForm = false">
      <input v-if="!editingId" v-model="form.username" class="input" placeholder="账号（字母数字下划线）" />
      <input v-model="form.display_name" class="input" placeholder="姓名/称呼" />
      <input v-model="form.password" class="input" type="password" :placeholder="editingId ? '留空则不改密码' : '密码（至少6位）'" />
      <template #footer>
        <button class="btn-ghost" size="mini" @click="showForm = false">取消</button>
        <button class="btn-primary" size="mini" :loading="saving" @click="save">保存</button>
      </template>
    </AdminModal>

    <AdminModal :show="showPoints" :title="`积分明细 · ${pointsUser.display_name || pointsUser.username || ''}`" @close="showPoints = false">
      <view class="pts-summary">
        可用积分：<b>{{ pointsUser.points_available }}</b>　占用积分：<b>{{ pointsUser.points_frozen }}</b>
      </view>
      <table class="table">
        <thead><tr><th>时间</th><th>类型</th><th>积分</th><th>可用后</th><th>占用后</th><th>订单</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="e in pointItems" :key="e.id">
            <td class="muted">{{ formatTime(e.created_at) }}</td>
            <td>{{ typeLabel(e.change_type) }}</td>
            <td :class="e.change_type === 'earn' || e.change_type === 'unfreeze' ? 'income' : 'expense'">{{ e.points }}</td>
            <td>{{ e.available_after }}</td>
            <td>{{ e.frozen_after }}</td>
            <td class="mono">{{ e.order_no || '—' }}</td>
            <td class="muted">{{ e.remark || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!pointItems.length" class="empty">暂无积分流水</view>
    </AdminModal>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AdminShell from '../../../components/AdminShell.vue';
import AdminModal from '../../../components/AdminModal.vue';

const keyword = ref('');
const items = ref([]);
const showForm = ref(false);
const showPoints = ref(false);
const editingId = ref(null);
const saving = ref(false);
const pointsUser = ref({});
const pointItems = ref([]);
const form = reactive({ username: '', display_name: '', password: '' });
const meId = computed(() => {
  try { return JSON.parse(uni.getStorageSync('user') || '{}').id; } catch { return -1; }
});
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function typeLabel(t) { return ({ earn: '获得', freeze: '占用', unfreeze: '释放', redeem: '扣减' })[t] || t; }

async function load() {
  try {
    const res = await request(`/api/users?keyword=${encodeURIComponent(keyword.value)}`);
    items.value = res.items;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
function openCreate() {
  editingId.value = null;
  Object.assign(form, { username: '', display_name: '', password: '' });
  showForm.value = true;
}
function openEdit(u) {
  editingId.value = u.id;
  Object.assign(form, { username: u.username, display_name: u.display_name || '', password: '' });
  showForm.value = true;
}
async function save() {
  saving.value = true;
  try {
    if (editingId.value) {
      const payload = { display_name: form.display_name };
      if (form.password) payload.password = form.password;
      await request(`/api/users/${editingId.value}`, { method: 'PUT', data: payload });
    } else {
      await request('/api/auth/register', {
        method: 'POST', auth: false,
        data: { username: form.username, password: form.password, display_name: form.display_name }
      });
    }
    showForm.value = false;
    uni.showToast({ title: '已保存', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
async function toggleStatus(u) {
  try {
    await request(`/api/users/${u.id}/status`, {
      method: 'PUT', data: { status: u.status === 'active' ? 'disabled' : 'active' }
    });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
function remove(u) {
  uni.showModal({
    title: '删除用户', content: `确定删除「${u.display_name || u.username}」吗？其历史订单仍保留。`,
    success: async (r) => {
      if (!r.confirm) return;
      try { await request(`/api/users/${u.id}`, { method: 'DELETE' }); load(); }
      catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}
async function openPoints(u) {
  pointsUser.value = u;
  showPoints.value = true;
  try { const res = await request(`/api/users/${u.id}/points`); pointItems.value = res.items; pointsUser.value = res.user; }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

onMounted(load);
onShow(load);
</script>

<style scoped>
.toolbar { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; }
.search { flex: 1; height: 36px; background: #fff; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 12px; }
.toolbar > .btn-primary { margin-left: auto; }
.panel { background: #fff; border-radius: 10px; padding: 16px 20px; border: 1px solid #eef0f2; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 600; }
.points { font-weight: 700; color: #1677ff; }
.frozen { color: #d97706; }
.tag-ok { color: #16a34a; font-size: 12px; } .tag-off { color: #dc2626; font-size: 12px; }
.ops { display: flex; gap: 10px; flex-wrap: wrap; }
.op { color: #1677ff; font-size: 12px; cursor: pointer; } .op.red { color: #dc2626; }
.input { height: 38px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; margin-bottom: 10px; background: #fafbfc; font-size: 13px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 6px; }
.btn-ghost { background: #f3f4f6; color: #4b5563; border-radius: 6px; }
.pts-summary { margin-bottom: 12px; font-size: 13px; }
.income { color: #16a34a; font-weight: 600; } .expense { color: #dc2626; font-weight: 600; }
.muted { color: #8a8f99; } .mono { font-family: monospace; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
</style>
