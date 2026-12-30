<template>
  <view v-if="show" class="mask" @click="close">
    <view class="modal" @click.stop>
      <view class="modal-head">
        <text class="modal-title">{{ title }}</text>
        <text class="modal-close" @click="close">×</text>
      </view>
      <view class="modal-body"><slot /></view>
      <view v-if="$slots.footer" class="modal-foot"><slot name="footer" /></view>
    </view>
  </view>
</template>

<script setup>
const props = defineProps({ show: Boolean, title: { type: String, default: '' } });
const emit = defineEmits(['close']);
function close() { emit('close'); }
</script>

<style scoped>
.mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; z-index: 100; }
.modal { width: 560px; max-width: 92vw; max-height: 86vh; background: #fff; border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,.18); display: flex; flex-direction: column; overflow: hidden; }
.modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid #eef0f2; }
.modal-title { font-size: 16px; font-weight: 700; color: #1f2329; }
.modal-close { font-size: 22px; color: #8a8f99; cursor: pointer; line-height: 1; }
.modal-body { padding: 20px; overflow: auto; -webkit-overflow-scrolling: touch; }
.modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid #eef0f2; }
</style>
