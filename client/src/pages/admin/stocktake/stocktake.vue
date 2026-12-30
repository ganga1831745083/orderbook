<template>
  <AdminShell current="/pages/admin/stocktake/stocktake" title="库存盘点">
    <view class="panel">
      <view class="panel-title">新建盘点单（录入实盘数量，提交后自动生成差异表并调整库存）</view>
      <view class="toolbar">
        <picker :range="productNames" :value="pickIndex" @change="onPick">
          <view class="input pick">{{ pickIndex >= 0 ? productNames[pickIndex] : '选择要盘点的商品' }}</view>
        </picker>
        <button class="btn-primary" size="mini" @click="addLine">+ 加入盘点</button>
        <input v-model="remark" class="input remark" placeholder="盘点说明（选填）" />
      </view>
      <table class="table" v-if="lines.length">
        <thead><tr><th>商品</th><th>账面库存</th><th>实盘数量</th><th>差异</th><th>说明</th><th style="width:60px">操作</th></tr></thead>
        <tbody>
          <tr v-for="(l, idx) in lines" :key="l.product_id">
            <td class="bold">{{ l.product_name }}</td>
            <td>{{ l.system_stock }}</td>
            <td><input v-model.number="l.actual_stock" class="input small" type="number" /></td>
            <td :class="(l.actual_stock - l.system_stock) > 0 ? 'income' : (l.actual_stock - l.system_stock) < 0 ? 'expense' : 'muted'">
              {{ (l.actual_stock - l.system_stock) > 0 ? '+' : '' }}{{ (Number(l.actual_stock) || 0) - l.system_stock }}
            </td>
            <td><input v-model="l.remark" class="input small" placeholder="选填" /></td>
            <td><text class="op red" @click="lines.splice(idx, 1)">移除</text></td>
          </tr>
        </tbody>
      </table>
      <view v-else class="empty">请从上方选择商品加入盘点清单</view>
      <button v-if="lines.length" class="btn-primary submit" size="mini" :loading="saving" @click="submit">提交盘点单并调整库存</button>
    </view>

    <view class="panel">
      <view class="panel-title">历史盘点单与差异表</view>
      <view v-for="o in orders" :key="o.id" class="order-block">
        <view class="order-head" @click="toggle(o)">
          <view>
            <text class="bold">{{ o.order_no }}</text>
            <text class="muted">　{{ formatTime(o.created_at) }}　{{ o.creator_name || '—' }}　{{ o.item_count }} 项</text>
          </view>
          <view>
            <text class="muted">累计差异 {{ o.total_diff || 0 }} 件　</text>
            <text class="op">{{ detail[o.id] ? '收起' : '查看差异 ›' }}</text>
          </view>
        </view>
        <table class="table" v-if="detail[o.id]">
          <thead><tr><th>商品</th><th>账面库存</th><th>实盘数量</th><th>差异</th><th>成本价</th><th>差异金额</th><th>说明</th></tr></thead>
          <tbody>
            <tr v-for="it in detail[o.id].items" :key="it.id">
              <td>{{ it.product_name }}</td>
              <td>{{ it.system_stock }}</td>
              <td>{{ it.actual_stock }}</td>
              <td :class="it.diff > 0 ? 'income' : it.diff < 0 ? 'expense' : 'muted'">{{ it.diff > 0 ? '+' : '' }}{{ it.diff }}</td>
              <td>¥{{ Number(it.unit_cost).toFixed(2) }}</td>
              <td>¥{{ (Number(it.diff) * Number(it.unit_cost)).toFixed(2) }}</td>
              <td class="muted">{{ it.remark || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <view v-if="detail[o.id]?.order?.remark" class="muted note">盘点说明：{{ detail[o.id].order.remark }}</view>
      </view>
      <view v-if="!orders.length" class="empty">暂无盘点单</view>
    </view>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AdminShell from '../../../components/AdminShell.vue';

const products = ref([]);
const orders = ref([]);
const detail = reactive({});
const lines = ref([]);
const pickIndex = ref(-1);
const remark = ref('');
const saving = ref(false);
const productNames = computed(() => products.value.map((p) => `${p.name}（账面 ${p.stock}）`));

function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function onPick(e) { pickIndex.value = Number(e.detail.value); }
function addLine() {
  const p = products.value[pickIndex.value];
  if (!p) return uni.showToast({ title: '请选择商品', icon: 'none' });
  if (lines.value.some((l) => l.product_id === p.id)) return uni.showToast({ title: '该商品已在盘点清单中', icon: 'none' });
  lines.value.push({ product_id: p.id, product_name: p.name, system_stock: Number(p.stock), actual_stock: Number(p.stock), remark: '' });
}
async function load() {
  try {
    const [p, o] = await Promise.all([request('/api/products?status=all'), request('/api/stocktakes')]);
    products.value = p.items;
    orders.value = o.items;
    if (pickIndex.value < 0 && products.value.length) pickIndex.value = 0;
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function submit() {
  for (const l of lines.value) {
    if (!Number.isInteger(Number(l.actual_stock)) || Number(l.actual_stock) < 0) {
      return uni.showToast({ title: `${l.product_name} 实盘数量须为非负整数`, icon: 'none' });
    }
  }
  saving.value = true;
  try {
    await request('/api/stocktakes', {
      method: 'POST',
      data: {
        remark: remark.value,
        items: lines.value.map((l) => ({ product_id: l.product_id, actual_stock: Number(l.actual_stock), remark: l.remark }))
      }
    });
    lines.value = [];
    remark.value = '';
    for (const k of Object.keys(detail)) delete detail[k];
    uni.showToast({ title: '盘点完成', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
async function toggle(o) {
  if (detail[o.id]) { delete detail[o.id]; return; }
  try { detail[o.id] = await request(`/api/stocktakes/${o.id}`); }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.panel { background: #fff; border: 1px solid #eef0f2; border-radius: 10px; padding: 18px 20px; margin-bottom: 16px; }
.panel-title { font-size: 15px; font-weight: 700; margin-bottom: 14px; }
.toolbar { display: flex; gap: 10px; align-items: center; margin-bottom: 14px; }
.toolbar .input.pick { width: 320px; }
.toolbar .input.remark { flex: 1; }
.input { height: 36px; line-height: 36px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; background: #fafbfc; font-size: 13px; }
.input.small { width: 100px; height: 32px; line-height: 32px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 7px; }
.submit { margin-top: 14px; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 600; } .muted { color: #8a8f99; }
.income { color: #16a34a; font-weight: 600; } .expense { color: #dc2626; font-weight: 600; }
.op { color: #1677ff; font-size: 12px; cursor: pointer; } .op.red { color: #dc2626; }
.order-block { border-bottom: 1px solid #f1f5f9; padding: 10px 0; }
.order-head { display: flex; justify-content: space-between; align-items: center; cursor: pointer; font-size: 13px; }
.note { font-size: 12px; margin-top: 8px; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
</style>
