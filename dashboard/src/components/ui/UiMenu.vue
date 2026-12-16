<script setup>
import {
  DropdownMenuRoot,
  DropdownMenuTrigger,
  DropdownMenuPortal,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from 'reka-ui';
import { Check } from '@lucide/vue';

defineProps({
  items: { type: Array, default: () => [] }, // { label, icon, onSelect, danger, disabled, hint, desc, checked, type: 'separator'|'label' }
  align: { type: String, default: 'end' },
  side: { type: String, default: 'bottom' },
  width: { type: Number, default: 0 },
});
const open = defineModel('open', { type: Boolean, default: false });

function onCloseAutoFocus(e) {
  // Bila item membuka dialog, jangan kembalikan fokus ke tombol menu
  if (document.querySelector('.modal, .drawer, [role="alertdialog"]')) e.preventDefault();
}
</script>

<template>
  <DropdownMenuRoot v-model:open="open" :modal="false">
    <DropdownMenuTrigger as-child>
      <slot />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="menu"
        :side="side"
        :side-offset="6"
        :align="align"
        :collision-padding="8"
        :style="width ? { width: width + 'px' } : null"
        @close-auto-focus="onCloseAutoFocus"
      >
        <slot name="before" />
        <template v-for="(it, i) in items" :key="i">
          <DropdownMenuSeparator v-if="it.type === 'separator'" class="menu-sep" />
          <DropdownMenuLabel v-else-if="it.type === 'label'" class="menu-label">{{ it.label }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-else
            class="menu-item"
            :class="{ 'menu-item--danger': it.danger }"
            :disabled="it.disabled"
            @select="it.onSelect && it.onSelect()"
          >
            <component :is="it.icon" v-if="it.icon" :size="15" :stroke-width="1.8" class="menu-item__icon" aria-hidden="true" />
            <span class="menu-item__body">
              <span>{{ it.label }}</span>
              <span v-if="it.desc" class="menu-item__desc">{{ it.desc }}</span>
            </span>
            <span v-if="it.checked" class="menu-item__check"><Check :size="14" :stroke-width="2.2" /></span>
            <span v-else-if="it.hint" class="menu-item__hint">{{ it.hint }}</span>
          </DropdownMenuItem>
        </template>
        <slot name="after" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
