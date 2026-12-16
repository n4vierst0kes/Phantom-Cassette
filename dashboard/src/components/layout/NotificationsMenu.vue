<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui';
import { Bell, BellRing, CircleCheck } from '@lucide/vue';
import UiTooltip from '../ui/UiTooltip.vue';
import UiRelTime from '../ui/UiRelTime.vue';
import CodeChip from '../domain/CodeChip.vue';
import { useFleet } from '../../stores/fleet.js';
import { useUi } from '../../stores/ui.js';

const fleet = useFleet();
const ui = useUi();
const router = useRouter();
const open = ref(false);
const alerts = computed(() => fleet.openAlerts.slice(0, 6));

function openTrip(a) {
  open.value = false;
  router.push(`/trip/${a.tripId}`);
}
function ackAll() {
  open.value = false;
  ui.openAck(fleet.openAlerts.map((a) => a.id));
}
function viewAll() {
  open.value = false;
  router.push({ path: '/kejadian', query: { tab: 'alert' } });
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <UiTooltip :text="fleet.openAlerts.length ? `${fleet.openAlerts.length} alert belum di-acknowledge` : 'Notifikasi'">
      <PopoverTrigger class="nb" :aria-label="`Alert terbuka: ${fleet.openAlerts.length}`">
        <component :is="fleet.openAlerts.length ? BellRing : Bell" :size="17" :stroke-width="1.8" />
        <span v-if="fleet.openAlerts.length" class="nb__badge">{{ fleet.openAlerts.length }}</span>
      </PopoverTrigger>
    </UiTooltip>
    <PopoverPortal>
      <PopoverContent class="popover np" align="end" :side-offset="6" :collision-padding="8">
        <header class="np__head">
          <p class="np__title">Alert terbuka <span class="np__count">{{ fleet.openAlerts.length }}</span></p>
          <button v-if="fleet.openAlerts.length" type="button" class="link-btn" @click="ackAll">Acknowledge…</button>
        </header>
        <ul v-if="alerts.length" class="np__list">
          <li v-for="a in alerts" :key="a.id">
            <button type="button" class="np__item" @click="openTrip(a)">
              <span class="np__dot" aria-hidden="true" />
              <span class="np__body">
                <span class="np__line"><strong>{{ fleet.devices[a.deviceId]?.name ?? a.deviceId }}</strong> · skor {{ a.score }}</span>
                <span class="np__codes">
                  <CodeChip v-for="c in a.codes" :key="c" :code="c" />
                </span>
                <span class="np__meta"><span class="mono">{{ a.tripId }}</span> · <UiRelTime :t="a.createdAt" /></span>
              </span>
            </button>
          </li>
        </ul>
        <div v-else class="np__empty">
          <CircleCheck :size="18" :stroke-width="1.8" />
          <p>Tidak ada alert terbuka</p>
          <span>Alert muncul saat skor trip mencapai tier Tinggi.</span>
        </div>
        <footer class="np__foot">
          <button type="button" class="link-btn" @click="viewAll">Lihat semua alert</button>
        </footer>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.nb {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-h);
  height: var(--control-h);
  border-radius: var(--r);
  color: var(--text-2);
}
.nb:hover,
.nb[data-state='open'] {
  background: var(--surface-hover);
  color: var(--text);
}
.nb__badge {
  position: absolute;
  top: 3px;
  right: 2px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--critical);
  color: #fff;
  font-size: 10px;
  font-weight: 650;
  line-height: 16px;
  text-align: center;
  box-shadow: 0 0 0 2px var(--bg);
}
.np {
  width: 340px;
  padding: 0;
  overflow: hidden;
}
.np__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--border);
}
.np__title {
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 7px;
}
.np__count {
  min-width: 20px;
  height: 18px;
  padding: 0 6px;
  border-radius: 9px;
  background: var(--critical-soft);
  color: var(--critical-ink);
  font-size: var(--fs-2xs);
  line-height: 18px;
  text-align: center;
}
.np__list {
  max-height: 360px;
  overflow-y: auto;
  padding: 4px;
}
.np__item {
  display: flex;
  gap: 10px;
  width: 100%;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  text-align: left;
}
.np__item:hover {
  background: var(--surface-hover);
}
.np__dot {
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
  background: var(--critical);
  flex-shrink: 0;
}
.np__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.np__line strong {
  font-weight: 600;
}
.np__codes {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.np__meta {
  font-size: var(--fs-sm);
  color: var(--text-3);
}
.np__meta .mono {
  font-size: 11.5px;
}
.np__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 26px 20px;
  text-align: center;
  color: var(--good-ink);
}
.np__empty p {
  color: var(--text);
  font-weight: 550;
}
.np__empty span {
  color: var(--text-3);
  font-size: var(--fs-sm);
}
.np__foot {
  padding: 9px 14px;
  border-top: 1px solid var(--border);
  font-size: var(--fs-sm);
}
</style>
