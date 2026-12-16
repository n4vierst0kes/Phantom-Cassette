<script setup>
import { computed } from 'vue';
import {
  AlertDialogRoot,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from 'reka-ui';
import { useUi } from '../../stores/ui.js';

const ui = useUi();
// Tutup lewat Batal/Escape/klik luar = false. Tombol konfirmasi memanggil resolveConfirm(true)
// langsung (bukan AlertDialogAction), karena penutupan bawaan reka bisa jalan lebih dulu dan
// membuat janji selesai dengan false.
const open = computed({
  get: () => !!ui.confirm,
  set: (v) => {
    if (!v) queueMicrotask(() => ui.resolveConfirm(false));
  },
});
</script>

<template>
  <AlertDialogRoot v-model:open="open">
    <AlertDialogPortal>
      <AlertDialogOverlay class="overlay" />
      <AlertDialogContent class="modal" style="--modal-w: 440px">
        <div class="sheet-body confirm">
          <AlertDialogTitle class="sheet-title">{{ ui.confirm?.title }}</AlertDialogTitle>
          <AlertDialogDescription class="confirm__msg">{{ ui.confirm?.message || ui.confirm?.title }}</AlertDialogDescription>
        </div>
        <div class="sheet-foot">
          <AlertDialogCancel class="cbtn cbtn--secondary">{{ ui.confirm?.cancelLabel || 'Batal' }}</AlertDialogCancel>
          <button type="button" class="cbtn" :class="ui.confirm?.tone === 'danger' ? 'cbtn--danger' : 'cbtn--primary'" @click="ui.resolveConfirm(true)">
            {{ ui.confirm?.confirmLabel || 'Lanjutkan' }}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

<style scoped>
.confirm {
  padding-top: 22px;
}
.confirm__msg {
  margin-top: 8px;
  color: var(--text-2);
  font-size: var(--fs-base);
  line-height: 1.55;
  white-space: pre-line;
}
.cbtn {
  display: inline-flex;
  align-items: center;
  height: var(--control-h);
  padding: 0 14px;
  border-radius: var(--r);
  font-weight: 500;
  font-size: var(--fs-base);
  border: 1px solid transparent;
}
.cbtn--secondary {
  background: var(--surface);
  border-color: var(--border);
}
.cbtn--secondary:hover {
  background: var(--surface-2);
}
.cbtn--primary {
  background: var(--accent);
  color: #fff;
}
.cbtn--primary:hover {
  background: var(--accent-hover);
}
.cbtn--danger {
  background: var(--critical);
  color: #fff;
}
.cbtn--danger:hover {
  background: #c93334;
}
</style>
