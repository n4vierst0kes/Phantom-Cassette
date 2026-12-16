<script setup>
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Cpu, Route as RouteIcon, TriangleAlert } from '@lucide/vue';
import UiModal from '../ui/UiModal.vue';
import UiButton from '../ui/UiButton.vue';
import UiField from '../ui/UiField.vue';
import UiInput from '../ui/UiInput.vue';
import UiSelect from '../ui/UiSelect.vue';
import { useFleet, clock } from '../../stores/fleet.js';
import { useSettings } from '../../stores/settings.js';
import { useUi } from '../../stores/ui.js';
import { ROUTES, routeById, defaultSchedule } from '../../data/fleet.js';
import { ZONE_INFO } from '../../domain/constants.js';
import { STATUS_META } from '../../domain/uiMeta.js';
import { fmtTimeShort } from '../../lib/format.js';
import { vt, operatorLabel } from '../../lib/presentation.js';

const fleet = useFleet();
const settings = useSettings();
const ui = useUi();
const router = useRouter();

const open = computed({ get: () => ui.newTrip.open, set: (v) => (ui.newTrip.open = v) });
const form = ref({ deviceId: null, routeId: null, operator: '', toleranceMin: 5 });
const touched = ref(false);
const busy = ref(false);

const deviceOptions = computed(() =>
  fleet.deviceList.map((d) => {
    const busyTrip = fleet.activeTrip(d.id);
    return {
      value: d.id,
      label: `${d.name} (${d.id})`,
      hint: busyTrip ? 'trip berjalan' : STATUS_META[d.status]?.label,
      disabled: !!busyTrip,
    };
  }),
);
const device = computed(() => (form.value.deviceId ? fleet.devices[form.value.deviceId] : null));
const routeOptions = computed(() => {
  const preferred = device.value?.routes ?? [];
  const list = [...ROUTES].sort((a, b) => (preferred.includes(b.id) ? 1 : 0) - (preferred.includes(a.id) ? 1 : 0));
  return list.map((r) => ({ value: r.id, label: `${vt(r.from)} → ${vt(r.to)}`, hint: preferred.includes(r.id) ? 'rute probe' : `${r.transitMin} mnt` }));
});
const schedule = computed(() => {
  const r = routeById(form.value.routeId);
  return r ? defaultSchedule(r, clock.now()) : [];
});

watch(open, (o) => {
  if (!o) return;
  touched.value = false;
  const pre = ui.newTrip.deviceId;
  const firstFree = fleet.deviceList.find((d) => !fleet.activeTrip(d.id) && d.status !== 'offline');
  const id = pre && !fleet.activeTrip(pre) ? pre : firstFree?.id ?? null;
  form.value = {
    deviceId: id,
    routeId: id ? fleet.devices[id]?.routes?.[0] ?? 'R01' : 'R01',
    operator: operatorLabel(settings.prefs.operatorName),
    toleranceMin: settings.rules.checkpointToleranceMin,
  };
});
watch(
  () => form.value.deviceId,
  (id, prev) => {
    if (id && id !== prev && prev !== undefined) {
      const r = fleet.devices[id]?.routes?.[0];
      if (r) form.value.routeId = r;
    }
  },
);

const errors = computed(() => {
  const e = {};
  if (!form.value.deviceId) e.deviceId = 'Pilih probe';
  else if (fleet.activeTrip(form.value.deviceId)) e.deviceId = 'Probe ini masih punya trip berjalan';
  if (!form.value.routeId) e.routeId = 'Pilih rute';
  const op = (form.value.operator || '').trim();
  if (op.length < 2) e.operator = 'Isi nama operator (min. 2 karakter)';
  const tol = Number(form.value.toleranceMin);
  if (!Number.isFinite(tol) || tol < 1 || tol > 60) e.toleranceMin = 'Antara 1 dan 60 menit';
  return e;
});
const valid = computed(() => Object.keys(errors.value).length === 0);
const offlineWarn = computed(() => device.value && ['offline', 'unknown'].includes(device.value.status));

function submit() {
  touched.value = true;
  if (!valid.value) return;
  busy.value = true;
  try {
    const t = fleet.startTrip({
      deviceId: form.value.deviceId,
      routeId: form.value.routeId,
      operator: form.value.operator.trim(),
      toleranceMin: Number(form.value.toleranceMin),
    });
    open.value = false;
    ui.toast({
      tone: 'good',
      title: `Trip ${t.id} dimulai`,
      detail: `${t.deviceId} · zona Vault. Lanjutkan ke Preparasi lalu Seal.`,
      action: { label: 'Pantau', run: () => router.push(`/live/${t.deviceId}`) },
    });
    router.push(`/live/${t.deviceId}`);
  } catch (err) {
    ui.toast({ tone: 'warning', title: 'Trip tidak bisa dimulai', detail: err.message });
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <UiModal v-model:open="open" title="Mulai trip baru" description="Trip dimulai di zona Vault. Skor dihitung dari event probe selama trip berjalan." :width="540">
    <form id="new-trip-form" novalidate @submit.prevent="submit">
      <UiField label="Probe" for="nt-device" :error="touched ? errors.deviceId : ''">
        <UiSelect id="nt-device" v-model="form.deviceId" :options="deviceOptions" placeholder="Pilih probe" :icon="Cpu" block label="Probe" />
      </UiField>
      <div v-if="offlineWarn" class="callout callout--warning nt__warn">
        <TriangleAlert :size="15" :stroke-width="2" />
        <span>Probe ini sedang {{ STATUS_META[device.status].label.toLowerCase() }}. Trip tetap bisa dimulai, tetapi event baru diterima setelah probe tersambung. Offline di luar jendela transit akan dicatat sebagai C8.</span>
      </div>
      <UiField label="Rute" for="nt-route" :error="touched ? errors.routeId : ''">
        <UiSelect id="nt-route" v-model="form.routeId" :options="routeOptions" placeholder="Pilih rute" :icon="RouteIcon" block label="Rute" />
      </UiField>
      <div class="field-row">
        <UiField label="Operator" for="nt-op" :error="touched ? errors.operator : ''">
          <UiInput id="nt-op" v-model="form.operator" :invalid="touched && !!errors.operator" maxlength="40" autocomplete="name" />
        </UiField>
        <UiField label="Toleransi checkpoint" for="nt-tol" :error="touched ? errors.toleranceMin : ''" hint="Batas terlambat sebelum C3">
          <UiInput id="nt-tol" v-model="form.toleranceMin" type="number" min="1" max="60" suffix="menit" :invalid="touched && !!errors.toleranceMin" />
        </UiField>
      </div>
      <div v-if="schedule.length" class="nt__sched">
        <p class="section-title">Jadwal checkpoint (dihitung dari sekarang)</p>
        <ol>
          <li v-for="s in schedule" :key="s.zone">
            <span>{{ ZONE_INFO[s.zone].label }}</span>
            <span class="num">sebelum {{ fmtTimeShort(s.due) }}</span>
          </li>
        </ol>
        <p class="field__hint">Bila zona belum dicatat sampai batas + toleransi, server menambah C3 (+{{ settings.rules.weights.C3 }}).</p>
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">Batal</UiButton>
      <UiButton variant="primary" type="submit" form="new-trip-form" :loading="busy" :disabled="touched && !valid">Mulai trip</UiButton>
    </template>
  </UiModal>
</template>

<style scoped>
.nt__warn {
  margin-top: 10px;
}
.nt__sched {
  margin-top: 18px;
  padding: 12px 14px;
  border-radius: var(--r);
  background: var(--surface-2);
  border: 1px solid var(--border);
}
.nt__sched ol {
  display: grid;
  gap: 4px;
  margin-bottom: 8px;
}
.nt__sched li {
  display: flex;
  justify-content: space-between;
  font-size: var(--fs-base);
}
.nt__sched li .num {
  color: var(--text-2);
}
</style>
