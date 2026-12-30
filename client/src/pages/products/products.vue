<template>
  <AdminShell current="/pages/products/products" title="商品管理">
    <view class="toolbar">
      <input v-model="keyword" class="search" placeholder="搜索商品名称或编号" @input="onSearch" />
      <picker :range="categoryFilterNames" :value="catFilterIndex" @change="onCatFilter">
        <view class="pick">{{ categoryFilterNames[catFilterIndex] || '全部分类' }}</view>
      </picker>
      <picker :range="sortLabels" :value="sortIndex" @change="onSortPick">
        <view class="pick">{{ sortLabels[sortIndex] }}</view>
      </picker>
      <view class="toolbar-actions">
        <button class="btn-plain" size="mini" @click="exportCsv">导出 CSV</button>
        <button class="btn-plain" size="mini" @click="openImport">导入 CSV</button>
        <button class="btn-primary" size="mini" @click="openCreate">+ 新增商品</button>
      </view>
    </view>

    <view class="panel">
      <table class="table">
        <thead>
          <tr><th style="width:64px">图片</th><th>商品名称</th><th>编号</th><th>分类</th><th>售价</th><th>成本价</th><th>库存</th><th>状态</th><th style="width:250px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in items" :key="p.id">
            <td><image v-if="p.image_url" :src="imgSrc(p.image_url)" class="thumb" mode="aspectFill" /><view v-else class="thumb ph">无图</view></td>
            <td class="bold">{{ p.name }}</td>
            <td>{{ p.sku || '—' }}</td>
            <td>{{ p.category || '—' }}</td>
            <td class="money">¥{{ Number(p.price).toFixed(2) }} / {{ p.unit }}</td>
            <td>¥{{ Number(p.cost_price || 0).toFixed(2) }}</td>
            <td :class="p.stock <= 10 ? 'low' : ''">{{ p.stock }}</td>
            <td><text :class="p.status === 'active' ? 'tag-ok' : 'tag-off'">{{ p.status === 'active' ? '在售' : '已下架' }}</text></td>
            <td>
              <view class="ops">
                <text class="op" @click="openEdit(p)">编辑</text>
                <text class="op" @click="openBatches(p)">采购批次</text>
                <text class="op" @click="openHistory(p)">库存记录</text>
                <text class="op" @click="toggleStatus(p)">{{ p.status === 'active' ? '下架' : '上架' }}</text>
              </view>
            </td>
          </tr>
        </tbody>
      </table>
      <view v-if="!items.length" class="empty">暂无商品</view>
      <Pagination :page="page" :pages="pages" :total="total" :shown="items.length" :page-size="pageSize" :loading="loadingMore" :finished="finished" @change="onPage" @size-change="onSizeChange" />
    </view>

    <AdminModal :show="showForm" :title="editingId ? '编辑商品' : '新增商品'" @close="showForm = false">
      <view class="form-grid">
        <view class="field full">
          <view class="label">商品图片（单图）</view>
          <view class="img-row">
            <image v-if="form.image_url" :src="imgSrc(form.image_url)" class="preview" mode="aspectFill" />
            <view v-else class="preview ph">未上传</view>
            <view>
              <button class="btn-plain" size="mini" @click="chooseImage">选择图片</button>
              <view class="hint">支持 jpg/png，≤10MB</view>
              <text v-if="form.image_url" class="op" @click="form.image_url = ''">移除图片</text>
            </view>
          </view>
        </view>
        <view class="field"><view class="label">商品名称 *</view><input v-model="form.name" class="input" placeholder="商品名称" /></view>
        <view class="field"><view class="label">商品编号</view><input v-model="form.sku" class="input" placeholder="SKU" /></view>
        <view class="field">
          <view class="label">分类</view>
          <picker :range="categoryNames" :value="categoryIndex" @change="onCategoryPick">
            <view class="input pick">{{ categoryIndex >= 0 ? categoryNames[categoryIndex] : '请选择分类' }}</view>
          </picker>
        </view>
        <view class="field"><view class="label">单位</view><input v-model="form.unit" class="input" placeholder="件/瓶/杯" /></view>
        <view class="field"><view class="label">单价</view><input v-model.number="form.price" class="input" type="digit" /></view>
        <view class="field"><view class="label">库存</view><input v-model.number="form.stock" class="input" type="number" /></view>
        <view class="field full"><view class="label">备注</view><input v-model="form.remark" class="input" placeholder="选填" /></view>
      </view>
      <template #footer>
        <button class="btn-ghost" size="mini" @click="showForm = false">取消</button>
        <button class="btn-primary" size="mini" :disabled="saving" :loading="saving" @click="save">保存</button>
      </template>
    </AdminModal>

    <AdminModal :show="showBatches" :title="`采购批次（先进先出）· ${stockTarget.name || ''}`" @close="showBatches = false">
      <table class="table">
        <thead><tr><th>入库时间</th><th>采购单价</th><th>入库数量</th><th>剩余数量</th><th>备注</th></tr></thead>
        <tbody>
          <tr v-for="b in batches" :key="b.id">
            <td class="muted">{{ formatTime(b.purchased_at) }}</td>
            <td class="money">¥{{ Number(b.unit_cost).toFixed(2) }}</td>
            <td>{{ b.quantity }}</td>
            <td :class="b.remaining > 0 ? 'bold' : 'muted'">{{ b.remaining }}</td>
            <td class="muted">{{ b.remark || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!batches.length" class="empty">暂无采购批次，请先做采购入库并填写单价</view>
    </AdminModal>

    <AdminModal :show="showHistory" :title="`库存记录 · ${stockTarget.name || ''}`" @close="showHistory = false">
      <table class="table">
        <thead><tr><th>时间</th><th>变动</th><th>原因</th><th>备注</th></tr></thead>
        <tbody>
          <tr v-for="m in histories" :key="m.id">
            <td class="muted">{{ formatTime(m.created_at) }}</td>
            <td :class="m.change_amount > 0 ? 'income' : 'expense'">{{ m.change_amount > 0 ? '+' : '' }}{{ m.change_amount }}</td>
            <td>{{ reasonLabel(m.reason) }}</td>
            <td class="muted">{{ m.remark || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <view v-if="!histories.length" class="empty">暂无库存变动记录</view>
    </AdminModal>

    <AdminModal :show="showImport" title="导入商品 CSV" @close="showImport = false">
      <view class="import-tip">
        <view>· 表头：商品名称,商品编号,分类,单位,售价,成本价,库存,状态,备注,图片地址（可先点「导出 CSV」下载模板）</view>
        <view>· 按「商品编号」匹配（编号为空时按名称匹配）：已存在则更新，不存在则新增；状态填「在售」或「已下架」。</view>
        <view>· 更新时留空的列保持原值；库存有变化会写入库存调整记录。</view>
      </view>
      <view class="import-actions">
        <button class="btn-plain" size="mini" @click="pickImportFile">选择 CSV 文件</button>
        <text v-if="importFile" class="import-file">{{ importFile }}</text>
      </view>
      <view v-if="importRows.length" class="import-preview">
        <view class="import-summary">已解析 {{ importRows.length }} 行，预览前 5 行：</view>
        <table class="table">
          <thead><tr><th>商品名称</th><th>编号</th><th>分类</th><th>售价</th><th>成本价</th><th>库存</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in importRows.slice(0, 5)" :key="i">
              <td>{{ r.name || '—' }}</td>
              <td>{{ r.sku || '—' }}</td>
              <td>{{ r.category || '—' }}</td>
              <td>{{ r.price !== undefined && r.price !== '' ? r.price : '—' }}</td>
              <td>{{ r.cost_price !== undefined && r.cost_price !== '' ? r.cost_price : '—' }}</td>
              <td>{{ r.stock !== undefined && r.stock !== '' ? r.stock : '—' }}</td>
              <td>{{ r.status || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </view>
      <view v-if="importResult" class="import-result">
        <view class="import-result-line">
          共 {{ importResult.total }} 行：新增 <text class="income">{{ importResult.created }}</text> 件，更新 <text class="income">{{ importResult.updated }}</text> 件，跳过 <text class="expense">{{ importResult.skipped }}</text> 行
        </view>
        <view v-for="(msg, i) in importResult.errors" :key="i" class="import-err">{{ msg }}</view>
      </view>
      <template #footer>
        <button class="btn-ghost" size="mini" @click="showImport = false">关闭</button>
        <button class="btn-primary" size="mini" :loading="importing" :disabled="!importRows.length || importing" @click="submitImport">确认导入</button>
      </template>
    </AdminModal>
  </AdminShell>
</template>

<script setup>
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { onShow, onReachBottom, onPullDownRefresh } from '@dcloudio/uni-app';
import { request, uploadFile, downloadCsv } from '../../utils/request.js';
import { getApiBase } from '../../utils/config.js';
import AdminShell from '../../components/AdminShell.vue';
import AdminModal from '../../components/AdminModal.vue';
import Pagination from '../../components/Pagination.vue';

const keyword = ref('');
const items = ref([]);
const page = ref(1);
const pages = ref(1);
const total = ref(0);
const pageSize = ref(10);
const loadingMore = ref(false);
const finished = ref(false);
const showForm = ref(false);
const showHistory = ref(false);
const showBatches = ref(false);
const showImport = ref(false);
const importing = ref(false);
const importFile = ref('');
const importRows = ref([]);
const importResult = ref(null);
const editingId = ref(null);
const saving = ref(false);
const stockTarget = ref({});
const histories = ref([]);
const batches = ref([]);
const categories = ref([]);
const categoryIndex = ref(-1);
const categoryNames = computed(() => categories.value.map((c) => c.name));
const catFilterIndex = ref(0);
const categoryFilterNames = computed(() => ['全部分类', ...categoryNames.value]);
const sortLabels = ['默认排序', '价格从低到高', '价格从高到低', '库存从少到多', '库存从多到少', '名称排序'];
const sortValues = ['default', 'price_asc', 'price_desc', 'stock_asc', 'stock_desc', 'name'];
const sortIndex = ref(0);
const form = reactive({ name: '', sku: '', category: '', unit: '件', price: 0, stock: 0, remark: '', image_url: '' });
function imgSrc(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return getApiBase() + (u.startsWith('/') ? u : '/' + u);
}

function formatTime(t) { return t ? String(t).replace('T', ' ').slice(0, 16) : ''; }
function reasonLabel(r) { return ({ order: '订单出库', cancel: '取消退回', purchase: '采购入库', adjust: '盘点调整' })[r] || r; }

let loadSeq = 0;
async function load(append = false) {
  const seq = ++loadSeq;
  try {
    const catName = catFilterIndex.value > 0 ? categoryFilterNames.value[catFilterIndex.value] : '';
    const [res, cat] = await Promise.all([
      request(`/api/products?status=all&keyword=${encodeURIComponent(keyword.value)}&category=${encodeURIComponent(catName)}&sort=${sortValues[sortIndex.value]}&page=${page.value}&page_size=${pageSize.value}`),
      request('/api/categories')
    ]);
    if (seq !== loadSeq) return;
    total.value = Number(res.total || 0);
    pages.value = Math.max(1, Number(res.pages || 1));
    items.value = append ? [...items.value, ...res.items] : res.items;
    finished.value = items.value.length >= total.value;
    categories.value = cat.items;
  } catch (e) {
    if (append && seq === loadSeq) page.value = Math.max(1, page.value - 1);
    uni.showToast({ title: e.message, icon: 'none' });
  } finally { loadingMore.value = false; }
}
function isMobileH5() {
  // #ifdef H5
  return window.innerWidth <= 820;
  // #endif
  // #ifndef H5
  return true;
  // #endif
}
async function loadMore() {
  if (!isMobileH5() || loadingMore.value || finished.value || page.value >= pages.value) return;
  loadingMore.value = true;
  page.value += 1;
  await load(true);
}
function onCatFilter(e) { catFilterIndex.value = Number(e.detail.value); page.value = 1; finished.value = false; load(); }
function onSortPick(e) { sortIndex.value = Number(e.detail.value); page.value = 1; finished.value = false; load(); }
function onPage(n) { page.value = n; finished.value = false; load(); }
function onSizeChange(size) {
  pageSize.value = size;
  page.value = 1;
  finished.value = false;
  load();
}
async function exportCsv() {
  const catName = catFilterIndex.value > 0 ? categoryFilterNames.value[catFilterIndex.value] : '';
  const q = `keyword=${encodeURIComponent(keyword.value)}&category=${encodeURIComponent(catName)}&status=all&sort=${sortValues[sortIndex.value]}`;
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}`;
  try {
    await downloadCsv(`/api/products/export.csv?${q}`, `商品列表_${stamp}.csv`);
  } catch (e) { uni.showToast({ title: e.message || '导出失败', icon: 'none' }); }
}
function openImport() {
  showImport.value = true;
  importFile.value = '';
  importRows.value = [];
  importResult.value = null;
}
function parseImportCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); cell = ''; records.push(row); row = []; }
    else if (ch === '\r') { /* skip */ }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); records.push(row); }
  const nonEmpty = records.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!nonEmpty.length) return [];
  const headers = nonEmpty[0].map((h) => String(h).trim());
  const findCol = (names) => {
    for (const n of names) {
      const i = headers.findIndex((h) => h.toLowerCase() === n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const cols = {
    name: findCol(['商品名称', '名称', 'name']),
    sku: findCol(['商品编号', '编号', 'sku']),
    category: findCol(['分类', 'category']),
    unit: findCol(['单位', 'unit']),
    price: findCol(['售价', '单价', 'price']),
    cost_price: findCol(['成本价', '成本', 'cost_price']),
    stock: findCol(['库存', 'stock']),
    status: findCol(['状态', 'status']),
    remark: findCol(['备注', 'remark']),
    image_url: findCol(['图片地址', '图片', 'image_url'])
  };
  if (cols.name < 0) throw new Error('CSV 缺少「商品名称」列');
  return nonEmpty.slice(1).map((r) => {
    const out = { name: String(r[cols.name] ?? '').trim() };
    for (const key of Object.keys(cols)) {
      if (key === 'name') continue;
      const idx = cols[key];
      if (idx < 0) continue;
      const val = String(r[idx] ?? '').trim();
      if (key === 'remark' && val === '') continue;
      out[key] = val;
    }
    return out;
  });
}
function pickImportFile() {
  // #ifdef H5
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.csv,text/csv';
  input.onchange = () => {
    importRows.value = [];
    importResult.value = null;
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return uni.showToast({ title: '文件不能超过 5MB', icon: 'none' });
    importFile.value = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rows = parseImportCsv(String(reader.result || ''));
        if (!rows.length) {
          return uni.showToast({ title: 'CSV 中没有数据行', icon: 'none' });
        }
        if (rows.length > 2000) {
          importRows.value = [];
          return uni.showToast({ title: '单次最多导入 2000 行，请拆分文件', icon: 'none' });
        }
        importRows.value = rows;
      } catch (e) {
        importRows.value = [];
        uni.showToast({ title: e.message || 'CSV 解析失败', icon: 'none' });
      }
    };
    reader.onerror = () => {
      importRows.value = [];
      importFile.value = '';
      uni.showToast({ title: '读取文件失败', icon: 'none' });
    };
    reader.readAsText(file, 'utf-8');
  };
  input.click();
  // #endif
  // #ifndef H5
  uni.showToast({ title: '请在 Web 端导入 CSV', icon: 'none' });
  // #endif
}
async function submitImport() {
  if (!importRows.value.length || importing.value) return;
  importing.value = true;
  importResult.value = null;
  try {
    const res = await request('/api/products/import', { method: 'POST', data: { rows: importRows.value } });
    importResult.value = res;
    importRows.value = [];
    if (res.created || res.updated) {
      uni.showToast({ title: '导入完成', icon: 'success' });
      page.value = 1;
      finished.value = false;
      load();
    }
  } catch (e) { uni.showToast({ title: e.message || '导入失败', icon: 'none' }); }
  finally { importing.value = false; }
}
let searchTimer = null;
function onSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { page.value = 1; finished.value = false; load(); }, 250);
}
function onCategoryPick(e) {
  categoryIndex.value = Number(e.detail.value);
  form.category = categoryNames.value[categoryIndex.value] || '';
}

function openCreate() {
  editingId.value = null;
  Object.assign(form, { name: '', sku: '', category: categoryNames.value[0] || '', unit: '件', price: 0, stock: 0, remark: '', image_url: '' });
  categoryIndex.value = categoryNames.value.length ? 0 : -1;
  showForm.value = true;
}
function openEdit(p) {
  editingId.value = p.id;
  Object.assign(form, {
    name: p.name, sku: p.sku || '', category: p.category || '', unit: p.unit,
    price: Number(p.price), stock: Number(p.stock), remark: p.remark || '', image_url: p.image_url || ''
  });
  categoryIndex.value = categoryNames.value.indexOf(form.category);
  showForm.value = true;
}
async function chooseImage() {
  try {
    uni.chooseImage({ count: 1, success: async (res) => {
      try {
        const att = await uploadFile(res.tempFilePaths[0]);
        form.image_url = att.url;
      } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
    }});
  } catch (e) { uni.showToast({ title: '选择图片失败', icon: 'none' }); }
}
async function save() {
  if (saving.value) return;
  if (!form.name.trim()) return uni.showToast({ title: '请填写商品名称', icon: 'none' });
  saving.value = true;
  try {
    const payload = { ...form };
    if (editingId.value) await request(`/api/products/${editingId.value}`, { method: 'PUT', data: payload });
    else await request('/api/products', { method: 'POST', data: payload });
    showForm.value = false;
    uni.showToast({ title: '已保存', icon: 'success' });
    page.value = 1;
    finished.value = false;
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { saving.value = false; }
}
let toggling = false;
async function toggleStatus(p) {
  if (toggling) return;
  toggling = true;
  try {
    await request(`/api/products/${p.id}`, { method: 'PUT', data: { status: p.status === 'active' ? 'disabled' : 'active' } });
    page.value = 1;
    finished.value = false;
    load();
  } catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
  finally { toggling = false; }
}
async function openBatches(p) {
  stockTarget.value = p;
  showBatches.value = true;
  try { const res = await request(`/api/products/${p.id}/batches`); batches.value = res.items; }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}
async function openHistory(p) {
  stockTarget.value = p;
  showHistory.value = true;
  try { const res = await request(`/api/products/${p.id}/stock`); histories.value = res.items; }
  catch (e) { uni.showToast({ title: e.message, icon: 'none' }); }
}

function onWindowScroll() {
  if (window.innerWidth > 820 || loadingMore.value || finished.value) return;
  if (window.innerHeight + window.scrollY >= Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) - 120) loadMore();
}
onMounted(() => {
  // #ifdef H5
  window.addEventListener('scroll', onWindowScroll, { passive: true });
  // #endif
});
onUnmounted(() => {
  // #ifdef H5
  window.removeEventListener('scroll', onWindowScroll);
  // #endif
});
onShow(() => {
  page.value = 1;
  finished.value = false;
  load();
});
onReachBottom(() => loadMore());
onPullDownRefresh(async () => {
  page.value = 1;
  finished.value = false;
  await load();
  uni.stopPullDownRefresh();
});
</script>

<style scoped>
.toolbar { display: flex; gap: 12px; align-items: center; margin-bottom: 16px; flex-wrap: wrap; }
.search { flex: 1; min-width: 180px; height: 36px; background: #fff; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 12px; }
.toolbar-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.pick { height: 36px; line-height: 36px; background: #fff; border: 1px solid #e8eaed; border-radius: 7px; padding: 0 12px; font-size: 13px; color: #4b5563; }
.panel { background: #fff; border-radius: 10px; padding: 16px 20px; border: 1px solid #eef0f2; }
.table { width: 100%; border-collapse: collapse; font-size: 13px; }
.table th { text-align: left; background: #f8fafc; color: #6b7280; font-weight: 600; padding: 10px 8px; }
.table td { padding: 10px 8px; border-bottom: 1px solid #f1f5f9; }
.thumb { width: 46px; height: 46px; border-radius: 6px; background: #f5f6f8; }
.thumb.ph, .preview.ph { display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 11px; }
.bold { font-weight: 600; }
.money { font-weight: 600; color: #1677ff; }
.low { color: #dc2626; font-weight: 700; }
.tag-ok { color: #16a34a; font-size: 12px; } .tag-off { color: #8a8f99; font-size: 12px; }
.ops { display: flex; gap: 12px; flex-wrap: wrap; }
.op { color: #1677ff; font-size: 12px; cursor: pointer; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.field.full { grid-column: 1 / -1; }
.label { font-size: 12px; color: #6b7280; margin-bottom: 6px; }
.input, .pick { height: 36px; line-height: 36px; border: 1px solid #e8eaed; border-radius: 6px; padding: 0 10px; background: #fafbfc; font-size: 13px; }
.img-row { display: flex; align-items: center; gap: 14px; }
.preview { width: 80px; height: 80px; border-radius: 8px; background: #f5f6f8; }
.hint { font-size: 11px; color: #9ca3af; margin-top: 4px; }
.btn-primary { background: #1677ff; color: #fff; border-radius: 7px; }
.btn-ghost { background: #f3f4f6; color: #4b5563; border-radius: 7px; }
.btn-plain { background: #f0f5ff; color: #1677ff; border-radius: 6px; font-size: 12px; }
.income { color: #16a34a; font-weight: 600; } .expense { color: #dc2626; font-weight: 600; }
.muted { color: #8a8f99; }
.empty { text-align: center; color: #9ca3af; padding: 28px 0; }
.import-tip { font-size: 12px; color: #6b7280; line-height: 1.9; background: #f8fafc; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
.import-actions { display: flex; align-items: center; gap: 10px; }
.import-file { font-size: 12px; color: #4b5563; }
.import-preview { margin-top: 12px; }
.import-summary { font-size: 12px; color: #6b7280; margin-bottom: 8px; }
.import-result { margin-top: 14px; font-size: 13px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 10px 12px; color: #166534; }
.import-result-line { font-weight: 600; }
.import-err { margin-top: 6px; font-size: 12px; color: #b91c1c; }
</style>
