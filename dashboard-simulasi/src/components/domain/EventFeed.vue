<script setup>
import { computed } from 'vue';
import CodeChip from './CodeChip.vue';
import UiRelTime from '../ui/UiRelTime.vue';
import { EVENT_META, eventTone } from '../../domain/uiMeta.js';
import { describeEvent } from '../../domain/payloads.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { useUi } from '../../stores/ui.js';
import { useNow } from '../../composables/useNow.js';

const props = defineProps({
  events: { type: Array, required: true },
  showProbe: { type: Boolean, default: true },
  dense: Boolean,
});
const ui = useUi();
const now = useNow();
const items = computed(() =>
  props.events.map((e) => ({ e, d: describeEvent(e), tone: eventTone(e), icon: EVENT_META[e.type]?.icon })),
);
</script>

<template>
  <ul class="feed" :class="{ 'feed--dense': dense }">
    <li v-for="it in items" :key="it.e.id" :class="{ 'is-new': now - it.e.at < 4000 }">
      <button type="button" class="feed__item" @click="ui.eventDrawer = it.e.id">
        <span class="feed__icon" :class="`tone-${it.tone}`"><component :is="it.icon" :size="15" :stroke-width="1.9" aria-hidden="true" /></span>
        <span class="feed__body">
          <span class="feed__title">
            <span class="feed__title-text">{{ it.d.title }}</span>
            <CodeChip v-if="it.e.code" :code="it.e.code" :counted="it.e.counted" />
          </span>
          <span class="feed__meta">
            <span v-if="showProbe" class="mono">{{ it.e.deviceId }}</span>
            <span v-if="showProbe" class="feed__sep" aria-hidden="true">·</span>
            <span v-if="it.e.zone">{{ ZONE_INFO[it.e.zone]?.label }}</span>
            <span v-else class="faint">di luar trip</span>
            <template v-if="it.e.source === 'server'"><span class="feed__sep" aria-hidden="true">·</span><span>server</span></template>
            <template v-if="it.e.delayS"><span class="feed__sep" aria-hidden="true">·</span><span>tertunda {{ it.e.delayS }} dtk</span></template>
          </span>
        </span>
        <span class="feed__time"><UiRelTime :t="it.e.at" /></span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.feed {
  display: flex;
  flex-direction: column;
}
.feed li {
  border-bottom: 1px solid var(--hairline);
}
.feed li:last-child {
  border-bottom: 0;
}
.feed li.is-new {
  animation: row-flash 2.4s var(--ease);
}
.feed__item {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  width: 100%;
  padding: 10px var(--pad-card);
  text-align: left;
  transition: background var(--t-fast) var(--ease);
}
.feed--dense .feed__item {
  padding-top: 8px;
  padding-bottom: 8px;
}
.feed__item:hover {
  background: var(--surface-hover);
}
.feed__item:focus-visible {
  box-shadow: inset 0 0 0 2px var(--accent);
  border-radius: 0;
}
.feed__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  flex-shrink: 0;
  background: var(--surface-3);
  color: var(--text-2);
}
.feed__icon.tone-serious {
  background: var(--serious-soft);
  color: var(--serious-ink);
}
.feed__icon.tone-critical {
  background: var(--critical-soft);
  color: var(--critical-ink);
}
.feed__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.feed__title {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  font-weight: 500;
  line-height: 1.35;
}
.feed__title-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.feed__meta {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.feed__meta .mono {
  font-size: 11.5px;
}
.feed__sep {
  color: var(--text-3);
}
.feed__time {
  font-size: var(--fs-sm);
  color: var(--text-3);
  padding-top: 1px;
}
</style>
