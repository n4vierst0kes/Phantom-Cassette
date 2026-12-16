<script setup>
import { computed } from 'vue';
import UiBadge from '../ui/UiBadge.vue';
import UiTooltip from '../ui/UiTooltip.vue';
import { STATUS_META } from '../../domain/uiMeta.js';

const props = defineProps({
  status: { type: String, default: 'unknown' },
  size: { type: String, default: 'md' },
  tooltip: { type: Boolean, default: true },
});
const meta = computed(() => STATUS_META[props.status] ?? STATUS_META.unknown);
</script>

<template>
  <UiTooltip :text="meta.hint" :disabled="!tooltip">
    <span class="pill-wrap" tabindex="-1">
      <UiBadge :tone="meta.tone" :size="size" :dot="!meta.icon" :pulse="status === 'online'" :icon="meta.icon">{{ meta.label }}</UiBadge>
    </span>
  </UiTooltip>
</template>

<style scoped>
.pill-wrap {
  display: inline-flex;
}
</style>
