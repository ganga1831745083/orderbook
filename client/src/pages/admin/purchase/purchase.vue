<template>
  <AdminShell current="/pages/admin/purchase/purchase" title="采购入库">
    <view class="panel">
      <view class="panel-title">新增采购入库（按本次采购单价建立批次，销售按先进先出核算成本）</view>
      <view class="form-grid">
        <view class="field">
          <view class="label">选择商品 *</view>
          <picker :range="productNames" :value="productIndex" @change="onPick">
            <view class="picker">{{ productIndex >= 0 ? productNames[productIndex] : '请选择商品' }}</view>
          </picker>
        </view>
        <view class="field">
          <view class="label">采购数量 *</view>
          <input v-model.number="form.quantity" class="input" type="number" placeholder="正整数入库" />
        </view>
        <view class="field">
          <view class="label">本次采购单价（成本）*</view>
          <input v-model.number="form.unit_cost" class="input" type="digit" placeholder="如 1.50" />
        </view>
        <view class="field">
          <view class="label">供应商（选填）</view>
          <input v-model="form.supplier" class="input" placeholder="如 XX 商贸" />
        </view>
        <view class="field">
          <view class="label">采购单号（选填）</view>
          <input v-model="form.purchase_no" class="input" placeholder="如 CG20261229-01" />
        </view>
        <view class="field">
          <view class="label">备注（选填）</view>
          <input v-model="form.remark" class="input" placeholder="选填" />
        </view>
      </view>
      <view class="info" v-if="selected">
        当前库存：{{ selected.stock }} {{ selected.unit }}　当前成本价：¥{{ Number(selected.cost_price || 0).toFixed(2) }}
        <text v-if="form.quantity > 0 && form.unit_cost >= 0">　本次采购金额：¥{{ (Number(form.quantity) * Number(form.unit_cost || 0)).toFixed(2) }}</text>
      </view>
      <button class="btn-primary" size="mini" :loading="saving" @click="submit">确认入库</button>
    </view>

    <view class="panel">
      <view class="panel-title">采购归档（按采购单号 / 供应商汇总）</view>
      <view class="filters">
        <input v-model="archiveFilter.supplier" class="input" placeholder="筛选供应商" @input="loadArchive" />
        <input v-model="archiveFilter.purchase_no" class="input" placeholder="筛选采购单号" @input="loadArchive" />
      </view>
      <table class="table">
        <thead><tr><th>采购单号</th><th>供应商</th><th>入库时间</th><th>批次数</th><th>入库总数</th><th>剩余数量</th><th>采购总额</th></tr></thead>
        <tbody>
          <tr v-for="a in archive" :key="a.purchase_no + a.supplier">
            <td class="bold">{{ a.purchase_no }}</td>
            <td>{{ a.supplier }}</td>
            <td class="muted">{{ formatTime(a.purchased_at) }}</td>
            <td>{{ a.batch_count }}</td>
            <td>{{ a.total_qty }}</td>
            <td>{{ a.remaining_qty }}</td>
            <td class="money">¥{{ Number(a.total_cost).toFixed(2) }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!archive.length" class="empty">暂无采购归档</view>
    </view>

    <view class="panel">
      <view class="panel-title">采购批次明细（先进先出顺序）</view>
      <table class="table">
        <thead><tr><th>入库时间</th><th>商品</th><th>采购单号</th><th>供应商</th><th>采购单价</th><th>入库数量</th><th>剩余数量</th><th>备注</th></tr></thead>
        <tbody>
          <tr v-for="b in batches" :key="b.id">
            <td class="muted">{{ formatTime(b.purchased_at) }}</td>
            <td class="bold">{{ b.product_name }}</td>
            <td>{{ b.purchase_no || '—' }}</td>
            <td>{{ b.supplier || '—' }}</td>
            <td class="money">¥{{ Number(b.unit_cost).toFixed(2) }}</td>
            <td>{{ b.quantity }}</td>
            <td :class="b.remaining > 0 ? 'bold' : 'muted'">{{ b.remaining }}</td>
            <td class="muted">{{ b.remark || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!batches.length" class="empty">暂无采购批次</view>
    </view>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { request } from '../../../utils/request.js';
import AdminShell from '../../../components/AdminShell.vue';

const products = ref([]);
const batches = ref([]);
const productIndex = ref(-1);
const saving = ref(false);
const form = reactive({ quantity: 0, unit_cost: 0, supplier: '', purchase_no: '', remark: '' });
const archive = ref([]);
const archiveFilter = reactive({ supplier: '', purchase_no: '' });
const productNames = computed(() => products.value.map((p) => `${p.name}（库存 ${p.stock} ${p.unit}）`));
const selected = computed(() => (productIndex.value >= 0 ? products.value[productIndex.value] : null));

function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function onPick(e) { productIndex.value = Number(e.detail.value); }

async function loadArchive() {
  try {
    const res = await request('/api/products/purchase-archive');
    const sup = archiveFilter.supplier.trim().toLowerCase();
    const pno = archiveFilter.purchase_no.trim().toLowerCase();
    archive.value = res.items.filter((a) =>
      (!sup || String(a.supplier || '').toLowerCase().includes(sup)) &&
      (!pno || String(a.purchase_no || '').toLowerCase().includes(pno)));
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function load() {
  try {
    const [p, b] = await Promise.all([
      request('/api/products?status=all'),
      request('/api/products/batches')
    ]);
    products.value = p.items;
    batches.value = b.items;
    if (productIndex.value < 0 && products.value.length) productIndex.value = 0;
    loadArchive();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function submit() {
  if (!selected.value) return uni.showToast({ title: '请选择商品', icon: 'none' });
  const qty = Number(form.quantity);
  const cost = Number(form.unit_cost);
  if (!Number.isInteger(qty) || qty <= 0) return uni.showToast({ title: '请输入正整数采购数量', icon: 'none' });
  if (!Number.isFinite(cost) || cost < 0) return uni.showToast({ title: '请输入正确的采购单价', icon: 'none' });
  saving.value = true;
  try {
    await request(`/api/products/${selected.value.id}/stock`, {
      method: 'POST', data: {
        quantity: qty, unit_cost: cost, supplier: form.supplier,
        purchase_no: form.purchase_no, remark: form.remark
      }
    });
    Object.assign(form, { quantity: 0, unit_cost: 0, supplier: '', purchase_no: '', remark: '' });
    uni.showToast({ title: '采购入库成功', icon: 'success' });
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
onMounted(load);
onShow(load);
</script>

<style scoped>
.panel { background: #fff; border: 1px solid #eef0f2; border-radius: 10px; padding: 18px 20px; margin-bottom: 16px; }
.panel-title { font-size: 15px; font-weight: 700; margin-bottom: 14px; }
.form-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
.filters { display: flex; gap: 10px; margin-bottom: 12px; }
.filters .input { flex: 1; }
.label { font-size: 12px; color: #6b7280; margin-bottom: 6px; }
.input, .picker { height: 36px; line-height: 36px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; background: #fafbfc; font-size: 13px; }
.info { font-size: 13px; color: #4b5563; margin-bottom: 14px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 7px; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.bold { font-weight: 600; } .money { font-weight: 600; color: #1677ff; } .muted { color: #8a8f99; }
.empty { text-align: center; color: #9ca3af; padding: 24px 0; }
@media (max-width: 900px) { .form-grid { grid-template-columns: 1fr 1fr; } }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
</style>
