<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { Copy, Check, ArrowUpRight, Server } from '@lucide/vue';
import UiModal from '../ui/UiModal.vue';
import UiButton from '../ui/UiButton.vue';
import UiBadge from '../ui/UiBadge.vue';
import CodeChip from './CodeChip.vue';
import ProbeLink from './ProbeLink.vue';
import { useFleet } from '../../stores/fleet.js';
import { TOPIC_ROOT } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { EVENT_META, eventTone } from '../../domain/uiMeta.js';
import { describeEvent, eventToJson } from '../../domain/payloads.js';
import { REASON_CODES, ZONE_INFO, EVENT_TYPES } from '../../domain/constants.js';
import { fmtDateTimeFull, fmtUptime, fmtNum } from '../../lib/format.js';
import { presentation } from '../../lib/presentation.js';

const fleet = useFleet();
const ui = useUi();
const router = useRouter();
const copied = ref(false);
const open = computed({ get: () => !!ui.eventDrawer, set: (v) => !v && (ui.eventDrawer = null) });
const e = computed(() => {
  const id = ui.eventDrawer;
  if (!id) return null;
  const ev = fleet.events;
  for (let i = ev.length - 1; i >= 0; i--) if (ev[i].id === id) return ev[i];
  return null;
});
const d = computed(() => (e.value ? describeEvent(e.value) : null));
const tone = computed(() => (e.value ? eventTone(e.value) : 'neutral'));
const json = computed(() => {
  if (!e.value || e.value.seq == null) return null;
  const raw = e.value.raw || eventToJson(e.value);
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
});
const topic = computed(() => (e.value ? e.value.topic || `${TOPIC_ROOT}/${e.value.deviceId}/event` : ''));
const trip = computed(() => (e.value?.tripId ? fleet.tripById(e.value.tripId) : null));

async function copy() {
  try {
    await navigator.clipboard.writeText(json.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1600);
  } catch {
    ui.toast({ tone: 'warning', title: 'Tidak bisa menyalin', detail: 'Browser menolak akses clipboard' });
  }
}
function goTrip() {
  const id = e.value.tripId;
  ui.eventDrawer = null;
  router.push(`/trip/${id}`);
}
</script>

<template>
  <UiModal v-model:open="open" drawer :width="460" :title="d ? d.title : 'Event'">
    <template #header>
      <template v-if="e">
        <div class="ed__head">
          <span class="ed__icon" :class="`tone-${tone}`"><component :is="EVENT_META[e.type]?.icon" :size="17" :stroke-width="1.9" /></span>
          <div class="ed__titles">
            <h2 class="sheet-title">{{ d.title }}</h2>
            <p class="sheet-desc num">{{ fmtDateTimeFull(e.at) }}</p>
          </div>
        </div>
      </template>
    </template>
    <template v-if="e">
      <section class="ed__verdict" :class="`tone-${tone}`">
        <div class="ed__verdict-top">
          <CodeChip v-if="e.code" :code="e.code" :counted="e.counted" />
          <span v-if="e.code" class="ed__w">{{ e.counted ? `+${e.weight} ke skor trip` : 'Tidak menambah skor' }}</span>
          <span v-else class="ed__w">Tidak dinilai</span>
        </div>
        <p class="ed__reason">{{ e.reason }}</p>
        <p v-if="e.note" class="ed__note">{{ e.note }}</p>
        <p v-if="e.code" class="ed__codeinfo">{{ e.code }} = {{ REASON_CODES[e.code]?.title }}<template v-if="REASON_CODES[e.code]?.proposed"> (bobot usulan di proposal)</template></p>
      </section>

      <dl class="dl ed__dl">
        <dt>Probe</dt>
        <dd><ProbeLink :id="e.deviceId" /></dd>
        <dt>Trip</dt>
        <dd>
          <button v-if="trip" type="button" class="link-btn mono" @click="goTrip">{{ trip.id }}</button>
          <span v-else class="faint">Di luar trip</span>
        </dd>
        <dt>Zona saat kejadian</dt>
        <dd>{{ e.zone ? ZONE_INFO[e.zone]?.label : '–' }}<span v-if="e.freeze" class="faint"> · jendela beku aktif</span></dd>
        <dt>Detail</dt>
        <dd>{{ d.detail || '–' }}</dd>
        <dt>Tipe</dt>
        <dd><span class="mono">{{ e.type }}</span> <span class="faint">· {{ EVENT_TYPES[e.type]?.label }}</span></dd>
        <template v-if="e.seq != null">
          <dt>Seq</dt>
          <dd class="num">{{ e.seq }}</dd>
          <dt>Uptime probe</dt>
          <dd class="num">{{ e.up != null ? fmtUptime(e.up) : '–' }}</dd>
        </template>
        <template v-if="e.delayS">
          <dt>Tertunda</dt>
          <dd>± {{ fmtNum(e.delayS) }} dtk (dari antrean RTC; dinilai dengan konteks saat kejadian)</dd>
        </template>
      </dl>

      <section class="ed__payload">
        <div class="ed__payload-head">
          <h3 class="section-title">Payload</h3>
          <UiBadge v-if="e.source === 'server'" :icon="Server" size="sm">Dibuat server</UiBadge>
          <UiButton v-else-if="json" size="sm" variant="ghost" :icon="copied ? Check : Copy" @click="copy">{{ copied ? 'Tersalin' : 'Salin JSON' }}</UiButton>
        </div>
        <template v-if="json">
          <p class="ed__topic mono">{{ topic }} · QoS 1</p>
          <pre class="code-block">{{ json }}</pre>
          <p v-if="fleet.source === 'sim' && !presentation.video" class="field__hint">Format sama persis dengan eventJson() di sketch.ino. Pada mode simulasi payload disusun ulang dari data event.</p>
        </template>
        <p v-else class="field__hint">Event ini dibuat oleh server aturan (dashboard), bukan dikirim probe: {{ e.type === 'OFFLINE' ? 'dari status Last Will / heartbeat' : 'dari jadwal checkpoint trip' }}.</p>
      </section>
    </template>
    <template #footer>
      <UiButton v-if="trip" :icon="ArrowUpRight" @click="goTrip">Buka trip</UiButton>
      <UiButton variant="primary" @click="open = false">Tutup</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.ed__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.ed__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: var(--surface-3);
  color: var(--text-2);
  flex-shrink: 0;
}
.ed__icon.tone-serious {
  background: var(--serious-soft);
  color: var(--serious-ink);
}
.ed__icon.tone-critical {
  background: var(--critical-soft);
  color: var(--critical-ink);
}
.ed__titles {
  min-width: 0;
}
.ed__verdict {
  padding: 13px 14px;
  border-radius: var(--r);
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.ed__verdict.tone-critical {
  background: var(--critical-soft);
  border-color: transparent;
}
.ed__verdict.tone-serious {
  background: var(--serious-soft);
  border-color: transparent;
}
.ed__verdict-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ed__w {
  font-weight: 600;
  font-size: var(--fs-sm);
}
.ed__reason {
  margin-top: 6px;
}
.ed__note,
.ed__codeinfo {
  margin-top: 4px;
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.ed__dl {
  margin-top: 18px;
}
.ed__payload {
  margin-top: 22px;
}
.ed__payload-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.ed__payload-head .section-title {
  margin: 0;
}
.ed__topic {
  font-size: 11.5px;
  color: var(--text-3);
  margin-bottom: 6px;
}
.ed__payload .field__hint {
  margin-top: 8px;
}
</style>
