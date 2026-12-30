<template>
  <AdminShell current="/pages/admin/categories/categories" title="分类管理">
    <view class="toolbar">
      <text class="tip">分类用于商品归类，商品表单从此处选择；已关联商品的分类不可直接删除</text>
      <button class="btn-primary" size="mini" @click="openCreate">+ 新增分类</button>
    </view>

    <view class="panel">
      <table class="table">
        <thead><tr><th style="width:80px">ID</th><th>分类名称</th><th>排序</th><th>商品数</th><th style="width:160px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in items" :key="c.id">
            <td class="muted">{{ c.id }}</td>
            <td class="bold">{{ c.name }}</td>
            <td>{{ c.sort_order }}</td>
            <td>{{ (counts[c.name] || 0) }}</td>
            <td>
              <view class="ops">
                <text class="op" @click="openEdit(c)">编辑</text>
                <text class="op red" @click="remove(c)">删除</text>
              </view>
            </td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无分类</view>
    </view>

    <AdminModal :show="showForm" :title="editingId ? '编辑分类' : '新增分类'" @close="showForm = false">
      <input v-model="form.name" class="input" placeholder="分类名称" />
      <view class="label">排序（数字越小越靠前）</view>
      <input v-model.number="form.sort_order" class="input" type="number" />
      <template #footer>
        <button class="btn-ghost" size="mini" @click="showForm = false">取消</button>
        <button class="btn-primary" size="mini" :loading="saving" @click="save">保存</button>
      </template>
    </AdminModal>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AdminShell from '../../../components/AdminShell.vue';
import AdminModal from '../../../components/AdminModal.vue';

const items = ref([]);
const products = ref([]);
const showForm = ref(false);
const editingId = ref(null);
const saving = ref(false);
const form = reactive({ name: '', sort_order: 0 });
const counts = computed(() => {
  const m = {};
  for (const p of products.value) if (p.category) m[p.category] = (m[p.category] || 0) + 1;
  return m;
});

async function load() {
  try {
    const [c, p] = await Promise.all([request('/api/categories'), request('/api/products?status=all')]);
    items.value = c.items;
    products.value = p.items;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
function openCreate() { editingId.value = null; Object.assign(form, { name: '', sort_order: items.value.length * 10 }); showForm.value = true; }
function openEdit(c) { editingId.value = c.id; Object.assign(form, { name: c.name, sort_order: c.sort_order }); showForm.value = true; }
async function save() {
  if (!form.name.trim()) return uni.showToast({ title: '请输入分类名称', icon: 'none' });
  saving.value = true;
  try {
    if (editingId.value) await request(`/api/categories/${editingId.value}`, { method: 'PUT', data: { ...form } });
    else await request('/api/categories', { method: 'POST', data: { ...form } });
    showForm.value = false;
    uni.showToast({ title: '已保存', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
function remove(c) {
  uni.showModal({
    title: '删除分类', content: `确定删除「${c.name}」吗？`,
    success: async (r) => {
      if (!r.confirm) return;
      try { await request(`/api/categories/${c.id}`, { method: 'DELETE' }); load(); }
      catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }
  });
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.tip { font-size: 12px; color: #8a8f99; }
.panel { background: #fff; border: 1px solid #eef0f2; border-radius: 10px; padding: 16px 20px; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 600; } .muted { color: #8a8f99; }
.ops { display: flex; gap: 12px; }
.op { color: #1677ff; font-size: 12px; cursor: pointer; } .op.red { color: #dc2626; }
.input { height: 38px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; margin-bottom: 10px; background: #fafbfc; font-size: 13px; }
.label { font-size: 12px; color: #6b7280; margin-bottom: 6px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 6px; }
.btn-ghost { background: #f3f4f6; color: #4b5563; border-radius: 6px; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
</style>
