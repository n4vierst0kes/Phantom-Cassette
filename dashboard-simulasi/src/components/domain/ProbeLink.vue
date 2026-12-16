<script setup>
import { computed } from 'vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';

const props = defineProps({
  id: { type: String, required: true },
  showName: { type: Boolean, default: true },
  dot: { type: Boolean, default: true },
  sub: { type: String, default: '' }, // pengganti baris ID (mis. tujuan trip)
});
const fleet = useFleet();
const ui = useUi();
const dev = computed(() => fleet.devices[props.id]);
</script>

<template>
  <button type="button" class="plink" :title="`Buka detail ${id}`" @click.stop="ui.deviceDrawer = id">
    <span v-if="dot" class="plink__dot" :class="`is-${dev?.status ?? 'unknown'}`" aria-hidden="true" />
    <span class="plink__text">
      <span v-if="showName && dev" class="plink__name">{{ dev.name }}</span>
      <span class="plink__id" :class="{ mono: !sub, 'plink__id--sub': sub }">{{ sub || id }}</span>
    </span>
  </button>
</template>

<style scoped>
.plink__id--sub {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plink {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  text-align: left;
  border-radius: var(--r-xs);
}
.plink:hover .plink__name,
.plink:hover .plink__id:only-child {
  text-decoration: underline;
  text-underline-offset: 2px;
}
.plink__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--border-strong);
}
.plink__dot.is-online {
  background: var(--good);
}
.plink__dot.is-sleeping {
  background: var(--sleep);
}
.plink__dot.is-offline {
  background: var(--critical);
}
.plink__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}
.plink__name {
  font-weight: 550;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.plink__id {
  font-size: 11.5px;
  color: var(--text-3);
}
.plink__id:only-child {
  font-size: var(--fs-sm);
  color: var(--text);
}
</style>
