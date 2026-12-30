<template>
  <AdminShell current="/pages/admin/audit/audit" title="操作日志">
    <view class="panel">
      <table class="table">
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
        <tbody>
          <tr v-for="l in items" :key="l.id">
            <td class="muted">{{ formatTime(l.created_at) }}</td>
            <td>{{ l.username || '—' }}</td>
            <td class="bold">{{ l.action }}</td>
            <td class="mono">{{ l.target || '—' }}</td>
            <td class="muted">{{ l.detail || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无操作记录</view>
    </view>
  </AdminShell>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AdminShell from '../../../components/AdminShell.vue';

const items = ref([]);
function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 19) : ''; }
async function load() {
  try { const res = await request('/api/audit?page_size=100'); items.value = res.items; }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.panel { background: #fff; border-radius: 10px; padding: 16px 20px; border: 1px solid #eef0f2; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 600; }
.muted { color: #8a8f99; } .mono { font-family: monospace; }
.empty { text-align: center; color: #9ca3af; padding: 28px 0; }
</style>
