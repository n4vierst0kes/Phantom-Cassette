<script setup>
import { computed } from 'vue';
import UiTooltip from './UiTooltip.vue';
import { useNow } from '../../composables/useNow.js';
import { fmtRelative, fmtDateTimeFull } from '../../lib/format.js';

const props = defineProps({
  t: { type: Number, default: null },
  prefix: { type: String, default: '' },
});
const now = useNow();
const text = computed(() => (props.t == null ? '–' : fmtRelative(props.t, Math.max(now.value, Date.now()))));
</script>

<template>
  <UiTooltip v-if="t != null" :text="fmtDateTimeFull(t)">
    <time class="reltime" :datetime="new Date(t).toISOString()" tabindex="0">{{ prefix }}{{ text }}</time>
  </UiTooltip>
  <span v-else class="reltime faint">–</span>
</template>

<style scoped>
.reltime {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
