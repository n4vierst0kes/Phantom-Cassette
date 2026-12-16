<script setup>
import { ref, computed } from 'vue';
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, DialogClose } from 'reka-ui';
import { X } from '@lucide/vue';

const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  description: { type: String, default: '' },
  width: { type: [String, Number], default: 520 },
  drawer: Boolean, // tampil sebagai laci dari kanan
});
const emit = defineEmits(['update:open', 'closed']);
const content = ref(null);
const style = computed(() => {
  const w = typeof props.width === 'number' ? `${props.width}px` : props.width;
  return props.drawer ? { '--drawer-w': w } : { '--modal-w': w };
});

function onOpenAutoFocus(e) {
  const el = content.value?.$el;
  if (!el?.querySelector) return;
  const target =
    el.querySelector('[data-autofocus]') ||
    (!props.drawer && el.querySelector('.sheet-body input:not([disabled]):not([type=hidden]), .sheet-body textarea'));
  if (target) {
    e.preventDefault();
    target.focus();
  } else {
    // Hindari fokus otomatis ke tombol tutup (tooltip & cincin fokus muncul tanpa alasan)
    e.preventDefault();
    el.focus?.();
  }
}
</script>

<template>
  <DialogRoot :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogPortal>
      <DialogOverlay class="overlay" />
      <DialogContent
        ref="content"
        :class="drawer ? 'drawer' : 'modal'"
        :style="style"
        tabindex="-1"
        @open-auto-focus="onOpenAutoFocus"
        @close-auto-focus="emit('closed')"
      >
        <header class="sheet-head">
          <div class="sheet-head__text">
            <slot name="header">
              <DialogTitle class="sheet-title">{{ title }}</DialogTitle>
              <DialogDescription :class="description ? 'sheet-desc' : 'sr-only'">{{ description || title }}</DialogDescription>
            </slot>
          </div>
          <slot name="header-actions" />
          <DialogClose class="sheet-close" aria-label="Tutup">
            <X :size="17" :stroke-width="1.8" />
          </DialogClose>
        </header>
        <div class="sheet-body"><slot /></div>
        <footer v-if="$slots.footer" class="sheet-foot"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
.sheet-head__text {
  flex: 1;
  min-width: 0;
}
.sheet-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin: -4px -6px 0 0;
  border-radius: var(--r-sm);
  color: var(--text-2);
  flex-shrink: 0;
}
.sheet-close:hover {
  background: var(--surface-hover);
  color: var(--text);
}
.modal:focus,
.drawer:focus {
  outline: none;
  box-shadow: var(--shadow-modal);
}
</style>
