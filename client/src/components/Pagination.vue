<template>
  <view class="pager" v-if="total > 0">
    <view class="p-left">
      <view class="p-info">共 {{ total }} 件 · 已显示 {{ shown }} 件</view>
      <picker class="p-size" :range="sizeLabels" :value="sizeIndex" @change="onSize">
        <view class="p-size-pick">{{ pageSize }} 条/页 ▾</view>
      </picker>
    </view>
    <view class="p-btns">
      <text :class="['p-btn', page <= 1 ? 'disabled' : '']" @click="go(1)">« 首页</text>
      <text :class="['p-btn', page <= 1 ? 'disabled' : '']" @click="go(page - 1)">‹ 上一页</text>
      <text
        v-for="(n, i) in displayPages"
        :key="i"
        :class="n === '...' ? 'p-dots' : ['p-num', n === page ? 'active' : '']"
        @click="onPageItem(n)"
      >{{ n === '...' ? '…' : n }}</text>
      <text :class="['p-btn', page >= pages ? 'disabled' : '']" @click="go(page + 1)">下一页 ›</text>
      <text :class="['p-btn', page >= pages ? 'disabled' : '']" @click="go(pages)">末页 »</text>
      <view class="p-jump">
        <text class="p-jump-label">跳至</text>
        <input class="p-jump-input" type="number" v-model="jumpText" @confirm="doJump" />
        <text class="p-jump-label">页</text>
        <text class="p-jump-btn" @click="doJump">确定</text>
      </view>
    </view>
    <view class="p-scroll-tip">{{ finished ? '— 已加载全部 —' : (loading ? '正在加载…' : '上拉加载更多 ↑') }}</view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  page: { type: Number, default: 1 },
  pages: { type: Number, default: 1 },
  total: { type: Number, default: 0 },
  shown: { type: Number, default: 0 },
  pageSize: { type: Number, default: 10 },
  pageSizes: { type: Array, default: () => [10, 20, 50, 100] },
  loading: { type: Boolean, default: false },
  finished: { type: Boolean, default: false }
});
const emit = defineEmits(['change', 'size-change']);
const jumpText = ref('');
const sizeLabels = computed(() => props.pageSizes.map((n) => `${n} 条/页`));
const sizeIndex = computed(() => {
  const i = props.pageSizes.indexOf(props.pageSize);
  return i >= 0 ? i : 0;
});
const displayPages = computed(() => {
  const pages = Math.max(1, props.pages);
  const cur = Math.min(Math.max(1, props.page), pages);
  if (pages <= 7) {
    const all = [];
    for (let i = 1; i <= pages; i++) all.push(i);
    return all;
  }
  let start = Math.max(2, cur - 1);
  let end = Math.min(pages - 1, cur + 1);
  if (cur <= 3) { start = 2; end = Math.min(pages - 1, 4); }
  if (cur >= pages - 2) { start = Math.max(2, pages - 3); end = pages - 1; }
  const out = [1];
  if (start > 2) out.push('...');
  for (let i = start; i <= end; i++) out.push(i);
  if (end < pages - 1) out.push('...');
  out.push(pages);
  return out;
});
function go(n) {
  const target = Math.floor(Number(n));
  if (!Number.isFinite(target) || target < 1 || target > props.pages || target === props.page) return;
  emit('change', target);
}
function onPageItem(n) {
  if (n === '...') return;
  go(n);
}
function doJump() {
  const raw = String(jumpText.value ?? '').trim();
  if (!raw) return;
  const target = Math.floor(Number(raw));
  if (!Number.isFinite(target) || target < 1 || target > props.pages) {
    uni.showToast({ title: `请输入 1–${props.pages} 之间的页码`, icon: 'none' });
    return;
  }
  jumpText.value = '';
  go(target);
}
function onSize(e) {
  const idx = Number(e.detail.value);
  const size = props.pageSizes[idx];
  if (size && size !== props.pageSize) emit('size-change', size);
}
</script>

<style scoped>
.pager { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 14px 0 4px; }
.p-left { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.p-info { font-size: 12px; color: #8a8f99; }
.p-size-pick { font-size: 12px; color: #4b5563; background: #fff; border: 1px solid #e8eaed; border-radius: 6px; padding: 5px 10px; cursor: pointer; white-space: nowrap; }
.p-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.p-btn, .p-num { padding: 5px 10px; border: 1px solid #e8eaed; border-radius: 6px; background: #fff; font-size: 12px; color: #4b5563; cursor: pointer; white-space: nowrap; }
.p-num.active { background: #1677ff; color: #fff; border-color: #1677ff; font-weight: 600; }
.p-btn.disabled { opacity: .45; cursor: not-allowed; }
.p-dots { padding: 0 2px; font-size: 12px; color: #9ca3af; }
.p-jump { display: flex; align-items: center; gap: 4px; margin-left: 6px; font-size: 12px; color: #6b7280; white-space: nowrap; }
.p-jump-input { width: 46px; height: 26px; min-height: 26px; line-height: 26px; border: 1px solid #e8eaed; border-radius: 6px; background: #fff; text-align: center; font-size: 12px; padding: 0 4px; }
.p-jump-btn { color: #1677ff; background: #f0f5ff; border-radius: 6px; padding: 5px 9px; cursor: pointer; }
.p-scroll-tip { display: none; }
@media (max-width: 820px) {
  .pager { justify-content: center; flex-direction: column; gap: 8px; padding: 12px 0 20px; }
  .p-left { justify-content: center; }
  .p-size { display: none; }
  .p-btns { display: none; }
  .p-scroll-tip { display: block; font-size: 12px; color: #9ca3af; }
}
</style>
