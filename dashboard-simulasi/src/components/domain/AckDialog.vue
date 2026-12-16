<script setup>
import { ref, computed, watch } from 'vue';
import UiModal from '../ui/UiModal.vue';
import UiButton from '../ui/UiButton.vue';
import UiField from '../ui/UiField.vue';
import UiTextarea from '../ui/UiTextarea.vue';
import CodeChip from './CodeChip.vue';
import { useFleet } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { fmtDateTime } from '../../lib/format.js';
import { presentation, operatorLabel } from '../../lib/presentation.js';

const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const open = computed({ get: () => ui.ackDialog.open, set: (v) => (ui.ackDialog.open = v) });
const note = ref('');
const touched = ref(false);
const QUICK = computed(() => ['Sudah dicek di lokasi, aman.', 'Diteruskan ke supervisor.', presentation.video ? 'Uji coba, bukan kejadian nyata.' : 'Uji coba / demo, bukan kejadian nyata.']);

const items = computed(() => ui.ackDialog.ids.map((id) => fleet.alertById(id)).filter((a) => a && a.status === 'open'));
watch(open, (o) => {
  if (o) {
    note.value = '';
    touched.value = false;
  }
});
const error = computed(() => (note.value.trim().length < 5 ? 'Tulis catatan tindak lanjut (min. 5 karakter) untuk jejak audit' : ''));

function submit() {
  touched.value = true;
  if (error.value || !items.value.length) return;
  for (const a of items.value) fleet.ack(a.id, { note: note.value });
  const n = items.value.length;
  open.value = false;
  ui.toast({ tone: 'good', title: `${n} alert di-acknowledge`, detail: `oleh ${operatorLabel(settings.prefs.operatorName)}` });
}
</script>

<template>
  <UiModal v-model:open="open" :title="items.length > 1 ? `Acknowledge ${items.length} alert` : 'Acknowledge alert'" description="Alert tier Tinggi wajib ditinjau. Catatan disimpan di log trip." :width="540">
    <ul v-if="items.length" class="ack__list">
      <li v-for="a in items" :key="a.id">
        <span class="ack__id mono">{{ a.id }}</span>
        <span class="ack__main">
          <strong>{{ fleet.devices[a.deviceId]?.name ?? a.deviceId }}</strong>
          <span class="faint"> · {{ a.tripId }} · {{ fmtDateTime(a.createdAt) }}</span>
        </span>
        <span class="ack__codes"><CodeChip v-for="c in a.codes" :key="c" :code="c" /></span>
        <span class="ack__score">{{ a.score }}</span>
      </li>
    </ul>
    <p v-else class="muted">Semua alert yang dipilih sudah di-acknowledge.</p>
    <form id="ack-form" class="ack__form" novalidate @submit.prevent="submit">
      <UiField label="Catatan tindak lanjut" for="ack-note" :error="touched ? error : ''">
        <UiTextarea id="ack-note" v-model="note" :rows="3" maxlength="300" :invalid="touched && !!error" placeholder="Apa yang sudah dicek dan hasilnya" />
      </UiField>
      <div class="ack__quick">
        <button v-for="q in QUICK" :key="q" type="button" class="ack__chip" @click="note = q">{{ q }}</button>
      </div>
    </form>
    <template #footer>
      <span class="faint ack__by">sebagai {{ operatorLabel(settings.prefs.operatorName) }}</span>
      <span class="spacer" />
      <UiButton variant="ghost" @click="open = false">Batal</UiButton>
      <UiButton variant="primary" type="submit" form="ack-form" :disabled="!items.length">Acknowledge</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.ack__list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  border-radius: var(--r);
  max-height: 220px;
  overflow-y: auto;
}
.ack__list li {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--hairline);
  font-size: var(--fs-sm);
}
.ack__list li:last-child {
  border-bottom: 0;
}
.ack__id {
  font-size: 11.5px;
  color: var(--text-3);
}
.ack__main {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ack__codes {
  display: flex;
  gap: 3px;
}
.ack__score {
  font-weight: 650;
  color: var(--critical-ink);
  font-variant-numeric: tabular-nums;
}
.ack__form {
  margin-top: 16px;
}
.ack__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.ack__chip {
  height: 26px;
  padding: 0 10px;
  border-radius: var(--r-pill);
  border: 1px solid var(--border);
  font-size: var(--fs-sm);
  color: var(--text-2);
}
.ack__chip:hover {
  color: var(--text);
  border-color: var(--border-strong);
  background: var(--surface-hover);
}
.ack__by {
  font-size: var(--fs-sm);
}
@media (max-width: 639px) {
  .ack__list li {
    grid-template-columns: 1fr auto;
  }
  .ack__id,
  .ack__codes {
    display: none;
  }
}
</style>
