<script setup>
import { computed } from 'vue';
import UiBadge from '../ui/UiBadge.vue';
import { TIER_META } from '../../domain/uiMeta.js';

const props = defineProps({
  tier: { type: String, default: 'low' },
  size: { type: String, default: 'md' },
  solid: Boolean,
});
const meta = computed(() => TIER_META[props.tier] ?? TIER_META.low);
</script>

<template>
  <UiBadge :tone="meta.tone" :icon="meta.icon" :size="size" :solid="solid">{{ meta.label }}</UiBadge>
</template>
